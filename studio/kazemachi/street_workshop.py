"""Pack, re-open, exercise and inspect a native, portable street generator.

blender -b --factory-startup -P studio/kazemachi/street_workshop.py --
blender -b --factory-startup <result.blend> -P .../street_workshop.py -- --check
The --survey mode can also extract the instance transforms of edited streets.
"""
from argparse import ArgumentParser
from pathlib import Path
import sys
import json

sys.path.insert(0,str(Path(__file__).resolve().parent))
import bpy
import numpy as np
from mathutils import Vector

from master import Library, clean_start, make_camera, look_at, note, deliver, art
from kit import WORK, Mesh, PLANK, ROCK, LIME, json_dump
from blender_city import mesh_from_buffers
from kit_index import DATA, catalogue, rot
from street_nodes import street_group, SETTINGS

OUTPUT=WORK/'release'/'Kazemachi-Streets.blend'
STREET='中心线 ・ 小路一本'
TOWN='風待町 ・ 曲线街道'
PAINT = dict(road=('路面','534e51','877e78'), drain=('溝','413c3b','837a75'),
             kerb=('縁石','afa69c','d5ccc0'), foot=('歩道','ad7867','d1a58d'),
             tactile=('誘導','d69142','ffca52'),mark=('白線','e5e2cf','faf0d2'),
             lot=('路地','938472','b7a88d'))


def pigment(key):
    name,a,b=PAINT[key]
    mat=bpy.data.materials.new('放样 ・ '+name)
    mat.use_nodes=True
    g=art.Graph(mat)
    def rgb(s):return tuple((v/255.)**2.2 for v in bytes.fromhex(s))+(1.,)
    mat.diffuse_color=rgb(b)
    xyz=g.node('NewGeometry').outputs['Position']
    noise=g.node('TexNoise')
    g.apply(noise.inputs['Vector'],xyz)
    noise.inputs['Scale'].default_value=36. if key=='road' else 9.
    noise.inputs['Detail'].default_value=3.5
    noise.inputs['Roughness'].default_value=.62
    fac=noise.outputs[0]
    if key in ('foot','kerb','drain','tactile','lot'):
        brick=g.node('TexBrick')
        g.apply(brick.inputs['Vector'],xyz)
        brick.offset=.5 if key=='foot' else .0
        brick.offset_frequency=2
        for field,v in [('Color1',rgb(a)),('Color2',rgb(b)),('Mortar',tuple(t*.74 for t in rgb(a))),
                        ('Scale',1.),('Mortar Size',.004),('Mortar Smooth',.032),('Brick Width',.344),
                        ('Row Height',.173 if key=='foot' else .344)]:brick.inputs[field].default_value=v
        tint=g.vec('SCALE',brick.outputs[0],g.math('MULTIPLY_ADD',fac,.28,.86))
    else:tint=g.mix(fac,rgb(a),rgb(b))
    sky=g.vec('MULTIPLY',g.val('fill',True),tint)
    g.finish(g.combine(g.emit(sky,1.12),g.diffuse(tint)))
    return mat


def build_collections(city):
    # Doorway-relative transforms use the same measured assemblies as the
    # asset browser. Exclude wide/deep lots and all exception sites on slopes.
    revision=json.loads((DATA/'map.json').read_text())['revision']
    book=catalogue(city.world,revision)
    sources={r['source']:r for r in book['assets']}
    def frontage(kind):
        def fits(a):
            x,y,z,u,v,h=a['bounds']
            return a['category']==kind and max(abs(x),u)<=5.4 and y>=-3. and v<=11.4 and z>-.51
        return [a['source'] for a in book['assets'] if fits(a) and a['source']!='west-316']
    sources_by_group={
        '住宅':frontage('A')[:17],
        '店铺':frontage('B')[:17],
        '巷树':['tree/sakura','tree/pine','tree/maple','tree/somei'],
        '行道树种':['tree/lemon','tree/cypress','tree/aoba'],
        '灯具':['prop/lamp'],
        '小物':['prop/mail','prop/bike0','prop/bike2','prop/bench','prop/bike3','prop/bench']
    }
    for group in ['住宅','店铺']:
        count=len(sources_by_group[group])
        if count<9:raise ValueError('Need at least 9 measured shops or homes')
        if count%7==0:sources_by_group[group].pop()
    layout={}
    decks={}
    def put(col,id,tag,p,a,s,kind):
        ob=bpy.data.objects.new(id+' ・ '+tag,city.get(tag))
        ob.location=p
        ob.rotation_euler[2]=a
        ob.scale=s
        ob['part']=tag
        ob['layer']=kind
        col.objects.link(ob)
        return ob
    def plant(col,code,tag,x,y,a,scale):
        # Replace bare paving below the shrubs with a slatted planter.
        if tag.startswith(('bush/', 'tree/lemon/')):
            tag_box='工房 ・ 杉の植木鉢'
            if tag_box not in city.loaded:
                m=Mesh()
                m.post(0,0,.018,.352,.307,('744e35',PLANK),16,.347)
                m.post(0,0,.365,.032,.334,('534435',ROCK),16)
                for h,r in ((.055,.322),(.297,.348),(.364,.36)):
                    m.loop((0.,0.,h),r,.018,('49505a',LIME),16)
                city.loaded[tag_box]=mesh_from_buffers(tag_box,*m.arrays(),city.mats)
            put(col,code,tag_box,(x,y,0.),a,(scale,)*3,'garden')
            rise=.364*scale
        else:rise=0.
        put(col,code,tag,(x,y,rise),a,(scale,)*3,'garden')
    def beds(child,record,j,unit):
        # Reserve a straight passage from the kerb to the door and a second
        # passage along one side of each lot. Test projected plant crowns
        # against the actual display cases, bicycles and eaves of this unit.
        def box(tag,p,a,s):
            b,c=np.asarray(city.world['meshes'][tag][4]).reshape(2,3)
            M=rot(a)*np.asarray(s)
            mid=M@((b+c)*.5)+p
            half=np.abs(M)@((c-b)*.5)
            return mid-half,mid+half
        taken=[box(t,(x,y,z),a,(u,v,h)) for t,x,y,z,a,u,v,h,*_ in record['parts']
               if not t.endswith('/plinth')]
        smallest,largest=np.asarray(record['bounds']).reshape(2,3).copy()
        def try_plant(tag,x,y,a,s):
            nonlocal smallest,largest
            rise=0. if tag.startswith('pot/') else .364*s
            b,c=box(tag,(x,y,rise),a,(s,s,s))
            b[2]=0.
            if b[0]<-5.4 or c[0]>5.4 or b[1]<-3. or c[1]>11.4:return False
            for lo,hi in taken:
                if np.all(c+.032>lo) and np.all(b-.032<hi):return False
            plant(child,record['code'],tag,x,y,a,s)
            smallest,largest=np.minimum(smallest,b),np.maximum(largest,c)
            taken.append((b,c))
            return True
        sign=1 if j%2 else -1
        if j%3!=2 and 'tree/lemon/sapling' in city.world['meshes']:
            try_plant('tree/lemon/sapling',4.43*sign,-1.667,.032*sign,1.)
        for d in (sign,-sign):
            for n,(x,y) in enumerate([(4.59,-1.51),(4.64,-2.418),(3.75,-2.167),(3.41,-1.29)]):
                if d!=sign and n>(j%3):break
                k=5*j+7*n+d
                for name,scale in [('bush/'+str(k%16),.72 if n<2 else .59),('pot/'+str(k%16),.838)]:
                    if try_plant(name,x*d,y,.086*d,scale):break
        for n in range(9):
            if (j+n)%6==3:continue
            try_plant('bush/'+str((3*j+5*n)%16),4.996*sign,.447+n*1.211,-.067,.483)
        # The JSON survey and the Geometry Nodes set-back rule have the
        # same footprints, even after adding decorative pieces to each lot.
        child['bounds']=unit['bounds']=np.r_[smallest,largest].round(5).tolist()
    for shelf,items in sources_by_group.items():
        parent=bpy.data.collections.new('部品 ・ '+shelf)
        decks[shelf]=parent
        for j,src in enumerate(items,1):
            item=sources[src]
            # Use full-size Sapling stock appropriate to the planting strip.
            # Keep the species catalogue code on the editable collection.
            if shelf in ('巷树','行道树种'):
                form=src+('/court' if shelf=='巷树' else '/lane')
                if form in city.world['meshes']:
                    src=form
                    item=dict(item,parts=[[src,0,0,0,0,1,1,1,'trees','']],
                              bounds=city.world['meshes'][src][4])
            idx=item['code']
            name=item['title']
            child=bpy.data.collections.new(f'{shelf} {j:02} ・ {idx} {name}')
            child['source']=src
            child['code']=idx
            child['pivot']=book['pivots'][item['category']]
            child['bounds']=item['bounds']
            parent.children.link(child)
            for k,part in enumerate(item['parts']):
                tag,x,y,z,a,sx,sy,sz,layer,who=part
                # The stepped plinth is specific to the source street grade.
                if tag.endswith('/plinth'):continue
                ob=put(child,f'{idx} {k:03}',tag,(x,y,z),a,(sx,sy,sz),layer)
                if who:ob['motion']=who
                if k==0:
                    unit=ob
                    ob['index']=idx
                    ob['collection_title']=name
                    ob['use']=shelf
                    ob['source']=src
                    ob['bounds']=item['bounds']
                    ob['placement']=[x,y,z,a,sx,sy,sz]
            if shelf in ('住宅','店铺'):
                beds(child,item,j,unit)
            if shelf=='巷树':
                plant(child,idx,'prop/bench',.216,-2.175,.043,.97)
                for b,(x,y) in enumerate([(1.726,-2.12),(-1.487,-1.717),(-2.332,-.875),(1.459,1.48)]):
                    plant(child,idx,'bush/'+str((j+3*b)%16),x,y,b*.781,1.1+b*.163)
                plant(child,idx,'pot/'+str(j),-1.224,-2.518,-.078,1.)
            if shelf=='行道树种':
                for s in (-1,1):
                    plant(child,idx,'pot/'+str(j),s*.713,0.,s*.27,.81)
            layout.setdefault(shelf,[]).append(f'{idx}  {name}  {src}')
    city.sheets.clear()
    note('02 ・ 可换构件','\n\n'.join(k+'\n'+'\n'.join(v) for k,v in layout.items()))
    print('Kits',[(k,len(v)) for k,v in layout.items()],flush=True)
    return decks,revision


def edit(host,**values):
    modifier=host.modifiers[0]
    ports=modifier.properties.inputs
    tree=modifier.node_group
    for item in tree.interface.items_tree:
        if item.in_out=='INPUT' and item.name in values:
            value=values.pop(item.name)
            if value is None: value=item.default_value
            ports[item.identifier]['value']=value
    if values:raise KeyError(values)
    host.update_tag()
    bpy.context.view_layer.update()


def station_settings(ob):
    mod=ob.modifiers[0]
    ports=mod.properties.inputs
    return {item.name:ports[item.identifier]['value'] for item in mod.node_group.interface.items_tree
            if item.in_out=='INPUT' and item.socket_type in ('NodeSocketFloat','NodeSocketBool','NodeSocketInt')}


def readback(ob):
    """Recover exact lot anchors from the evaluated dependencies.

    We sample one authored part per instance, not the bounds of the roofs.
    Several buildings may share a mesh. The original object's installation
    matrix cancels out and the result is the door's transform in Blender.
    """
    dg=bpy.context.evaluated_depsgraph_get()
    rows=[]
    for instance in dg.object_instances:
        if not instance.is_instance or instance.parent.original != ob:continue
        obj=instance.object.original
        if 'index' not in obj:continue
        pose=instance.matrix_world @ obj.matrix_local.inverted_safe()
        rows.append(dict(type=obj['use'],source=obj['source'],code=obj['index'],
                         label=obj['collection_title'],bounds=list(obj['bounds']),
                         matrix=[[round(v,6) for v in row] for row in pose]))
    return sorted(rows,key=lambda r:(r['type'],r['matrix'][0][3],r['matrix'][1][3],r['source']))


def footprints(rows):
    polys=[]
    for r in rows:
        if r['type'] not in ('住宅','店铺'):continue
        lo,l,_,hi,h,_=r['bounds']
        m=np.array(r['matrix'])
        p=np.array([[x,y,0,1] for x,y in ((lo,l),(hi,l),(hi,h),(lo,h))])
        polygon=(p @ m.T)[:,:2]
        for other,tag in polys:
            for e in [*np.diff(other,axis=0)[:2],*np.diff(polygon,axis=0)[:2]]:
                axis=np.array([e[1],-e[0]])
                a=polygon @ axis
                b=other @ axis
                if a.max()<=b.min() or b.max()<=a.min():break
            else:raise ValueError(f'Overlapping lots: {tag} and {r["source"]}')
        polys.append((polygon,r['source']))
    return len(polys)


def survey(path):
    if path.exists():raise FileExistsError(path)
    streets=[]
    for host in bpy.context.scene.objects:
        if not host.modifiers or host.modifiers[0].type!='NODES':continue
        if not host.modifiers[0].node_group.name.startswith(TOWN):continue
        rows=readback(host)
        data=host.evaluated_get(bpy.context.evaluated_depsgraph_get())
        surface=data.to_mesh()
        try:
            # World-space samples down the two road edges are included for
            # connecting new geometry to an independently authored ground.
            kerb=[]
            if surface:
                for a in surface.polygons:
                    mat=surface.materials[a.material_index]
                    if mat and mat.name.startswith('放样 ・ 路面') and a.normal.z>.99:
                        kerb.append([[round(v,5) for v in host.matrix_world @ surface.vertices[i].co] for i in a.vertices])
        finally:data.to_mesh_clear()
        streets.append(dict(name=host.name,settings=station_settings(host),instances=rows,road=kerb))
    assert streets
    for s in streets:
        print(s['name'],len(s['road']),'road faces',footprints(s['instances']),'buildings')
    json_dump(path,dict(version=1,unit='m',axis='Z-up',revision=bpy.context.scene.get('Map revision'),streets=streets))


def validate(packed=True):
    scene=bpy.context.scene
    host=scene.objects[STREET]
    tree=host.modifiers[0].node_group
    assert tree.asset_data and tree.is_modifier and tree.name==TOWN
    assert bpy.context.view_layer.objects.active==host and host.select_get()
    if packed and bpy.context.screen:
        views=[a.spaces.active for a in bpy.context.screen.areas if a.type=='VIEW_3D']
        assert not views or views[0].overlay.show_overlays
    assert not bpy.data.libraries
    if packed:assert all(im.packed_file for im in bpy.data.images if im.source=='FILE')
    assert not any(ob.animation_data and ob.animation_data.drivers for ob in bpy.data.objects)
    for group in bpy.data.node_groups:
        assert all(l.is_valid for l in group.links),group.name
    initial=station_settings(host)
    initial_rows=readback(host)
    assert footprints(initial_rows)>=9
    curve=host.data.splines[0]
    original=[v.co.copy() for v in curve.bezier_points]
    for i,p in enumerate(curve.bezier_points):p.co=(-60.+120.*i/(len(original)-1),0.,0.)
    edit(host,最小面宽=12.8,车行宽度=6.,单侧步道=5.,留巷间隔=0,店面比例=1.)
    assert len(host.modifiers[0].node_warnings)==0
    straight=readback(host)
    assert footprints(straight)==18
    assert not any(row['type']=='住宅' for row in straight)
    for row in straight:
        x,y,z=np.array(row['matrix'])[:3,3]
        if row['type']=='店铺':
            assert abs(abs(y)-8.)<.002 and abs(z-.123)<.001
            assert row['matrix'][0][0]*y>0.
    edit(host,店面比例=0.,右岸=False,最小面宽=16.,行道树=False)
    homes=readback(host)
    assert not any(r['type'] in ('店铺','行道树种') for r in homes)
    assert footprints(homes)==7 and all(r['matrix'][1][3]>0 for r in homes)
    edit(host,街区种子=537)
    assert homes!=readback(host)
    edit(host,街区种子=initial['街区种子'])
    assert homes==readback(host)
    edit(host,右岸=True,留巷间隔=3)
    assert footprints(readback(host))==9
    for p,co in zip(curve.bezier_points,original):p.co=co
    edit(host,**initial)
    assert initial_rows==readback(host)
    print('Street OK',len(initial_rows),'assemblies,',footprints(initial_rows),'lots,',
          len(bpy.data.node_groups),'node groups,',len(bpy.data.meshes),'shared meshes,',
          sum(len(g.nodes) for g in bpy.data.node_groups),'nodes',flush=True)


def build(dest):
    if dest.exists():raise FileExistsError(dest)
    scene=clean_start()
    scene.name='風待町 ・ 街並み工房'
    art.DATA=DATA
    city=Library(DATA)
    pools,revision=build_collections(city)
    scene['Map revision']=revision
    tree=street_group({k:pigment(k) for k in PAINT},pools)
    curve=bpy.data.curves.new('通り芯','CURVE')
    curve.dimensions='3D'
    curve.resolution_u=48
    spline=curve.splines.new('BEZIER')
    path=[(-78.,-6.),(-52.,-6.4),(-24.,-3.35),(9.,4.2),(44.,6.),(79.,3.06)]
    spline.bezier_points.add(len(path)-1)
    for p,(x,y) in zip(spline.bezier_points,path):
        p.co=x,y,0.
        p.handle_left_type=p.handle_right_type='AUTO'
    host=bpy.data.objects.new(STREET,curve)
    scene.collection.objects.link(host)
    bpy.context.view_layer.objects.active=host
    host.select_set(True)
    modifier=host.modifiers.new('市街地 ・ 道路与地块','NODES')
    modifier.node_group=tree
    scene.frame_start=1
    shots=[
        ('敷地全景',(-41.,-115.,102.),(0.,0.,4.8),181.),
        ('目抜き通り',(-65.4,-7.82,1.694),(-39.4,-5.45,4.29),0.),
        ('軒下',(-28.175,-2.686,1.72),(-38.229,1.432,2.121),0.),
        ('角地',(27.,-17.,19.),(18.,6.644,3.12),0.),
        ('平面',(0,0,150.),(0,0,0.),177.)]
    for i,(label,eye,aim,span) in enumerate(shots,1):
        camera=make_camera(scene)
        camera.name=label
        look_at(camera,eye,aim,26.)
        if span:
            camera.data.type='ORTHO'
            camera.data.ortho_scale=span
        marker=scene.timeline_markers.new(label,frame=i)
        marker.camera=camera
        if i==1:scene.camera=camera
    scene.frame_end=len(shots)
    scene.frame_set(1)
    art.set_weather('azur',.476)
    scene.cycles.samples=24
    scene.render.film_transparent=True
    scene.render.image_settings.file_format='PNG'
    scene.render.image_settings.color_mode='RGBA'
    scene.render.filepath='//prints/Street-'
    for camera in scene.objects:
        if camera.type=='CAMERA':camera.select_set(False)
    bpy.context.view_layer.objects.active=host
    host.select_set(True)
    note('01 ・ 先读我','''
風待町　街並み工房　/　KAZEMACHI   STREET WORKSHOP

中心线是选中的贝塞尔曲线。时间轴第 1 至 5 帧分别看全景、街口、檐下、转角和平面。
用小键盘 0 退出相机。选中中心线，按 Tab 编辑，G 拖动控制点，E 从末端延长。Alt + Z 透视选择，Tab 退出。
右侧扳手页调整街区。每个滑块都可以改。还可以复制整条中心线，让几条街共用一份组和素材。

最小面宽控制地块数量，曲线长度有余量时平均分给沿街各户。
单侧步道一直铺到门槛。左、右沿绘制方向确定。要单侧开店，可以关闭对岸。
店面比例按地块抽签，0 只出住宅，1 只出店铺。保留街区种子便能复现原先的排列。
留巷间隔为 0 时取消定期留空。开启弯道退让时，屋檐可能越界的地块用巷口小园替代。

模板适用于单条开放、缓弯的平街。1 单位为 1 米。曲线控制点投影到本地 XY 平面。
要改海拔，整体移动对象。交叉口、急弯、回头和高差请拆成几段，另做转角或台阶，检查地块交叠。
住宅和店铺以门槛为原点，面向本地负 Y。可替换集合中的子集合，单户最大宽 10.8 米，
门槛前最多 3 米，后方 11.4 米。请保留树、门口陈设和行人间的余量。
曲线工具用于搭建和取景。引擎增加街区时还需接入地形、步道、地块编号和居民服务。

几何节点组已标作本地资产，图片和网格已打包。无需启用脚本。
    ''')
    bpy.context.view_layer.update()
    print('Warnings',[(w.type,w.message) for w in modifier.node_warnings])
    rows=readback(host)
    print('Lots',[(r['code'],r['label']) for r in rows if r['type'] in ('住宅','店铺')],flush=True)
    validate(packed=False)
    deliver(scene,dest,edit_curve=True)


if __name__=='__main__':
    cli=ArgumentParser()
    cli.add_argument('--out',type=Path,default=OUTPUT)
    cli.add_argument('--survey',type=Path)
    cli.add_argument('--check',action='store_true')
    args=cli.parse_args(sys.argv[sys.argv.index('--')+1:])
    if args.check:validate()
    elif args.survey is None:build(args.out.resolve())
    if args.survey:survey(args.survey)
