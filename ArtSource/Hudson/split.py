"""由四栋已核对的装配拆出可反复调用的母件，分离墙芯、实体窗和挂接件。"""
import bpy,bmesh,sys,re,json,math,hashlib,uuid,os
import numpy as np
from pathlib import Path
from mathutils import Vector,Matrix
from collections import defaultdict
here=Path(__file__).resolve().parent
sys.path.insert(0,str(here))
from hudson import Part,OUT,TEMP
import meshwork,deliver,finish,storefronts,levels,connections
pub=here/'Publish'
root=here.parents[1]
kit=root/'library/kits/hudson'
args=sys.argv[sys.argv.index('--')+1:]
pilot='pilot' in args
if pilot:pub=TEMP/'pilot'
for path in (pub/'FBX',kit/'thumbs'):path.mkdir(parents=True,exist_ok=True)
log=lambda *x:print(*x,flush=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version=0
sc=bpy.context.scene
sc.name='Hudson · 纽约街景'
sc.unit_settings.system='METRIC'
def group(name,parent):
    c=bpy.data.collections.new(name)
    parent.children.link(c)
    return c
lib=group('10_Kit_Masters',sc.collection)
show=group('40_Assembly',sc.collection)
models=group('90_Export',sc.collection)
catalog=json.loads((OUT/'Buildings.json').read_text(encoding='utf8'))['buildings']
parts={};items=[];db={};unique={};protos={};mats={}
def register(m,slot):
    if slot not in mats:
        if bpy.data.materials.get(slot) and bpy.data.materials[slot]!=m:bpy.data.materials[slot].name='OLD_'+slot
        m.name=slot
        mats[slot]=m
    return mats[slot]
base=finish.all_mats()
for slot in ('MI_HD_Brick','MI_HD_Stone','MI_HD_Trim'):
    register(base[0].copy(),slot)
register(base[1],'M_HD_CylinderGlass');register(base[2],'M_HD_Opal')
for sh in mats.values():sh.use_fake_user=True
cats=['结构与铺地','门窗与墙体','柱列与线脚','屋面与收边','店面与内衬','楼梯与金属件','街具与装饰','铭文与店招','整楼']
def category(i):
    return str(uuid.uuid5(uuid.NAMESPACE_URL,'livelayout59/hudson/'+str(i)))
def family(k):
    if 'letter' in k or 'inscription' in k:return 7
    if k.startswith('escape') or 'rainpipe' in k or k.endswith('rwp') or k.endswith('fan') and k.startswith('cafe'):return 5
    if k.startswith('orn_') or any(x in k for x in ('herb','terrace','gooseneck','standard','plinth','eaglet','wreath')):return 6
    if any(x in k for x in ('roof','frieze','attic','chimney','crown','return','back_course','cornice','dentil','corner')):return 3
    if any(x in k for x in ('lining','shade','shop','atelier','buffet','brasserie','canopy','stacks','spring_window','spring_hall','retail','cafe_door')):return 4
    if any(x in k for x in ('drum','order','string','impost','apron','shaft')):return 2
    if any(x in k for x in ('court','pavement','sidewalk','floor','envelope','stylobate')):return 0
    return 1
def port(name,pt,n,role):
    return dict(id=name,xyz=list(pt),normal=list(n),type=role,up=([0,1,0] if n[2] else [0,0,1]))
def sockets(k,role,lo,hi):
    if k.startswith('escape') or k in ('retail_door_leaf','retail_door_inside'):
        from assemble import sockets as ps
        return ps(Part(k,k,'ex',400,'leaf' if k.startswith('retail') else 'mount'))
    if k in ('hd_order','spring_drum'):
        return [port('foot',(0,0,19),(0,0,-1),'hd_base'),port('head',(0,0,295),(0,0,1),'hd_cap')]
    if k=='orn_capital':
        return [port('foot',(0,0,0),(0,0,-1),'hd_cap'),port('head',(0,0,43),(0,0,1),'hd_slab')]
    if k=='hd_civic_shaft':
        return [port('foot',(0,0,0),(0,0,-1),'civic_base'),port('head',(0,0,601),(0,0,1),'civic_cap')]
    if k=='orn_civiccapital':return [port('foot',(0,0,0),(0,0,-1),'civic_cap')]
    if k in ('hd_string','hd_apron','hd_attic','stone_attic','cafe_frieze') or k.endswith('_core') or k in bays:
        span=400
        t=k if ('attic' in k or k in ('hd_string','hd_apron','cafe_frieze')) else 'wall_360'
        pp=[port('in',(0,0,0),(-1,0,0),t),port('out',(span,0,0),(1,0,0),t)]
        if t=='wall_360':pp.extend([port('foot',(200,0,0),(0,0,-1),'deck'),port('head',(200,0,360),(0,0,1),'deck')])
        if k.endswith('_core'):pp.append(port('opening',(200,0,0),(0,1,0),k[:-5]+'_window'))
        if k in ('hd_string','hd_apron'):pp.append(port('upper',(0,0,19),(0,0,1),'hd_base'))
        if k in ('hd_string','hd_attic','stone_attic'):pp.append(port('lower',(0,0,-22),(0,0,-1),'hd_slab'))
        return pp
    if k.endswith('_fit'):return [port('opening',(200,0,0),(0,-1,0),k[:-4]+'_window')]
    if k in ('orn_lampbase','hd_standard'):return [port('mast',(0,0,88 if k.startswith('orn') else 84),(0,0,1 if k.startswith('orn') else -1),'lamp')]
    if role in (3,4,5,7) or k in ['orn_keystone','orn_corbel','orn_eagle']:
        return [port('wall',(0,0,0),(0,-1,0),'wall_bracket')]
    return [port('base',(0,0,round(float(lo[2]),4)),(0,0,-1),'support')]
bays={'shop_books','shop_books_display1','shop_books_display2','shop_portal','spring_atelier','spring_hall','spring_window','cafe_door','cafe_brasserie','cafe_party'}
sections={'hud_segment','cafe_lift','spring_arch','spring_tall','spring_temple','spring_rear_base','spring_rear_upper','spring_flank_base','spring_flank_upper','hd_yard_ground','hd_yard_window'}
symbols={'Capital':'莨苕叶壁柱头','Keystone':'卷叶拱心石','Corbel':'铸铁檐托','LampBase':'铸铁路灯基座','Urn':'铸铜花钵','Hydrant':'双向消火栓','Eagle':'展翅鹰门楣浮雕','Lion':'阶前石狮','CivicCapital':'科林斯柱头'}
def box(lo,hi):
    x,y,z=lo;X,Y,Z=hi
    return [(x,y,z),(X,y,z),(X,Y,z),(x,Y,z),(x,y,Z),(X,y,Z),(X,Y,Z),(x,Y,Z)]
def collision(k,lo,hi):
    if k.startswith('escape') or k.startswith('retail_door') or k=='shop_portal':
        return deliver.colliders(Part(k,k,'retail',400,'leaf' if k.startswith('retail') else 'mount'))
    if k in ('spring_atelier','cafe_door'):
        return [box((0,0,0),(104,20,360)),box((296,0,0),(400,20,360)),box((104,0,263),(296,20,360))]
    if k in bays or k.endswith('_core'):return [box((0,0,0),(400,20,360))]
    if k in ('cafe_terrace','orn_lion','orn_lion_r','orn_lampbase','orn_urn','orn_hydrant','hd_civic_plinth','hd_civic_shaft','cafe_herb'):return [box(lo,hi)]
    if k in ('set_pavement','cafe_sidewalk','hd_lib_court') or k.startswith('cafe_floor'):
        return [box((lo[0],lo[1],lo[2]),(hi[0],hi[1],hi[2]))]
    if k=='hd_lib_portal':
        return [box((-274,0,80),(-184,50,798)),box((184,0,80),(274,50,798)),box((-184,0,586),(184,50,798))]
    return []
def export(o,k,hulls):
    bpy.ops.object.select_all(action='DESELECT')
    tmp=[]
    for j,v in enumerate(hulls):
        me=bpy.data.meshes.new('UCX')
        me.from_pydata([[float(a)*.01 for a in pt] for pt in v],[],[(3,2,1,0),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)])
        me.update()
        collider=bpy.data.objects.new(f'UCX_{o.name}_{j:02}',me)
        sc.collection.objects.link(collider)
        tmp.append(collider)
    bpy.context.view_layer.update()
    for q in tmp+[o]:q.select_set(True)
    bpy.context.view_layer.objects.active=o
    path=pub/'FBX'/(o.name+'.fbx')
    assert bpy.ops.export_scene.fbx(filepath=str(path),use_selection=True,object_types={'MESH'},mesh_smooth_type='FACE',
        apply_unit_scale=True,axis_forward='-Y',axis_up='Z',add_leaf_bones=False,use_triangles=True,colors_type='LINEAR',
        use_mesh_modifiers=True,bake_anim=False,path_mode='STRIP',embed_textures=False)=={'FINISHED'}
    for q in tmp:
        me=q.data;bpy.data.objects.remove(q,do_unlink=True);bpy.data.meshes.remove(me)
    o.select_set(False)
    return hashlib.sha256(path.read_bytes()).hexdigest()
def tex_slots(m,paint=False):
    m.update()
    matidx=meshwork.data(m.polygons,'material_index',dtype='i')
    ix=meshwork.data(m.polygons,'loop_start',dtype='i')
    slots=[]
    labels=np.full(len(matidx),'',dtype='<U40')
    for j,ma in enumerate(m.materials):
        n=ma.name.partition('.')[0]
        if n=='MI_HD_Facade':
            c=meshwork.data(m.color_attributes['Col'].data,'color',4)[ix]
            labels[matidx==j]=np.where(c[:,0]>.5,'MI_HD_Trim',np.where((c[:,1]>.5)|(c[:,3]<.3),'MI_HD_Stone','MI_HD_Brick'))[matidx==j]
        else:
            register(ma,n)
            labels[matidx==j]=n
    indices=np.empty(len(labels),'i')
    for s in sorted(set(labels.tolist()),key=lambda s:(s.startswith('M_HD'),s)):
        indices[labels==s]=len(slots);slots.append(s)
    m.materials.clear()
    for slot in slots:m.materials.append(mats[slot])
    m.polygons.foreach_set('material_index',indices)
    m.update()
    return slots
def signature(m):
    h=hashlib.sha256()
    for field,items,num,dtype in [('co',m.vertices,3,'f'),('vertex_index',m.loops,1,'i'),('material_index',m.polygons,1,'i'),('uv',m.uv_layers.active.data,2,'f')]:
        h.update(meshwork.data(items,field,num,dtype).tobytes())
    for ma in m.materials:h.update(ma.name.encode())
    if 'Col' in m.color_attributes:h.update(meshwork.data(m.color_attributes['Col'].data,'color',4).tobytes())
    return h.hexdigest()
def portion(m,mask):
    me=m.copy()
    bm=bmesh.new();bm.from_mesh(me)
    bm.faces.ensure_lookup_table()
    bmesh.ops.delete(bm,geom=[f for f in bm.faces if not mask[f.index]],context='FACES')
    bm.to_mesh(me);bm.free();me.update()
    return me
def relief(m):
    # 贴墙铭文在旧场景只有一个涂层。背向建筑挤出 12 mm，保留原有正面与字间镂空。
    me=m.copy()
    bm=bmesh.new();bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm,verts=bm.verts[:],dist=.000002)
    bm.normal_update()
    face=max(bm.faces,key=lambda f:f.calc_area())
    n=face.normal.copy()
    if (n.x+n.y)>0:n.negate()
    res=bmesh.ops.extrude_face_region(bm,geom=bm.faces[:],use_keep_orig=True)
    vv=[v for v in res['geom'] if isinstance(v,bmesh.types.BMVert)]
    bmesh.ops.translate(bm,verts=vv,vec=-n*.012)
    bmesh.ops.recalc_face_normals(bm,faces=bm.faces[:])
    uv=bm.loops.layers.uv.active
    origin=face.verts[0].co.dot(n)
    band=np.median([l[uv].uv.y for f in bm.faces if abs(f.normal.dot(n))>.97 for l in f.loops])
    for f in bm.faces:
        if abs(f.normal.dot(n))>.97:continue
        tangent=f.normal.cross(n).normalized()
        for loop in f.loops:
            v=loop.vert.co
            loop[uv].uv=(v.dot(tangent)/4,band+(v.dot(n)-origin)/8)
    bm.to_mesh(me);bm.free();me.update()
    return me

def upgraded(k):
    if k=='cafe_party':
        p=Part(k,'红砖侧后墙 · 勾缝与铸铁锚片','cafe',400)
        # 砌体转角与薄灰缝，锚板并入砖面，板面外挑避开旧漆字。
        p.extrude('brick',[(0,0),(400,0),(400,19.5),(399.5,20),(.5,20),(0,19.5)],0,360,.16,'Z')
        for x in (22,378):
            z=321
            pts=[(x+(8.3 if j%2==0 else 3.1)*math.sin(j*math.pi/5),z+(8.3 if j%2==0 else 3.1)*math.cos(j*math.pi/5)) for j in range(10)]
            p.extrude('iron',pts,-.87,.1,.13)
            p.rod('black',(x,-.81,z),(x,-1.74,z),2.14,16,.1)
            p.rod('iron',(x,-1.71,z),(x,-3.5,z),1.46,6,.085)
    else:
        top=k.endswith('oak')
        p=Part(k,'橡木门厅地板' if top else '槽口楼板与底部肋条','floor',1600,'mount',16)
        for j in range(16):
            x=j*100
            p.extrude('wood' if top else 'iron',[(x,-10),(x+100,-10),(x+100,-.36),(x+99.6,0),(x+.4,0),(x,-.36)],8,1192,.08)
        for y in range(12,1192,130):
            p.extrude('iron',[(y,-10),(y+14,-10),(y+14,-11),(y+8,-11),(y+8,-14.8),(y+14,-14.8),(y+14,-16),(y,-16),(y,-14.8),(y+6,-14.8),(y+6,-11),(y,-11)],0,1600,.08,'X')
    ob,_=meshwork.compile_part(p,models,base)
    m=ob.data
    bpy.data.objects.remove(ob,do_unlink=True)
    return m
def build_detail(p):
    obj,_=meshwork.compile_part(p,models,base)
    me=obj.data
    bpy.data.objects.remove(obj,do_unlink=True)
    return me

def slices(name,raw,ob,uid):
    m=ob.data
    k=raw['key'];title=raw['title']
    if k in levels.ends:
        yield from levels.tiers(m,k,5 if name=='Limestone' else 4,portion)
        return
    if k=='set_envelope':
        yield from levels.envelope(build_detail)
        return
    if k=='hd_lib_eaglet':
        z=meshwork.data(m.polygons,'center',3)[:,2]
        for code,label,h,mg in [('hd_lib_eaglet','鹰饰石座与卷草托板',602,z>5),('hd_lib_pediment','青铜门楣山花与齿饰',330,z<5)]:
            piece=portion(m,mg)
            piece.transform(Matrix.Translation((0,0,-h*.01)));piece.update()
            yield code,label,piece,[0,0,h]
        return
    if k.startswith('HD_'):
        part=k[3:].split('.')[0]
        right='.' in k
        yield 'orn_'+part.lower()+('_r' if right else ''),symbols[part]+(' · 右' if right else ' · 左' if part=='Lion' else ''),m.copy(),None
        return
    if 'Lettering' in k:
        label=re.sub(r'\.\d{3}$','',re.split(' · | [|] ',uid)[-1])
        suffix=k.partition('.')[2] or '000'
        yield name.lower()+'_letter_'+suffix,'立体字 · '+label,relief(m),'center'
        return
    if k=='cafe_envelope':
        for j in range(3):
            code='cafe_floor_'+('oak' if not j else 'rib')
            yield code,'咖啡馆木地板' if not j else '咖啡馆带肋楼板',upgraded(code),[0,0,360*j]
        return
    if k=='cafe_party':
        yield k,'铸铁锚片红砖墙',upgraded(k),None
        return
    if k in sections:
        mask=meshwork.data(m.polygons,'material_index',dtype='i')==next(j for j,a in enumerate(m.materials) if a.name.startswith('MI_HD_Facade'))
        c=meshwork.data(m.color_attributes['Col'].data,'color',4)[meshwork.data(m.polygons,'loop_start',dtype='i')]
        mask &= (c[:,0]<.5)
        if mask.any() and not mask.all():
            core=portion(m,mask)
            trim=np.zeros_like(mask)
            if k in ('hd_yard_ground','spring_flank_base','spring_rear_base'):
                trim=(meshwork.data(m.polygons,'center',3)[:,2]<.5)&(~mask)
                yield 'hd_yard_skirting','侧背墙勒脚与滴水槽',portion(m,trim),None
            insert=portion(m,~mask&~trim)
            yield k+'_core',title+' · 洞口墙芯',core,None
            yield k+'_fit',title+' · 窗套窗扇',insert,None
            return
    if name=='Limestone' and k=='hd_attic':
        k='stone_'+k[3:]
        title='五层 · '+title
    if k.endswith(('_l','_r')):title+=' · '+('左' if k.endswith('_l') else '右')
    if 'lining' in k or 'shade_' in k:title+=' · '+k[-1]
    if k.startswith('shop_books'):title+=' · '+('门牌' if k=='shop_books' else k[-1])
    if k.startswith('hd_lib_') and k[-1].isdigit():title+=' · '+k[-3:]
    yield k,title,m.copy(),None
def make(k,title,m,source,shift):
    slots=tex_slots(m)
    bm=bmesh.new();bm.from_mesh(m)
    assert all(e.is_manifold and e.is_contiguous for e in bm.edges) and bm.calc_volume(signed=True)>0,('未闭合',k)
    bm.free()
    v=meshwork.data(m.vertices,'co',3).astype('d')*100
    lo=v.min(0);hi=v.max(0)
    if shift=='center':
        center=(lo+hi)*.5;center[2]=lo[2];shift=center.tolist()
        m.transform(Matrix.Translation(-Vector(shift)*.01));m.update()
        v-=center;lo-=center;hi-=center
    if shift is None:shift=[0.,0.,0.]
    keyhash=signature(m)
    if keyhash in unique:
        bpy.data.meshes.remove(m)
        return unique[keyhash],shift
    if k in parts:
        # 独立建模文件的倒角顶点和面顺序可能不同，校对点集、包围盒、槽位和拓扑数量。
        old=protos[k].data
        u=meshwork.data(old.vertices,'co',3).astype('d')*100
        m.calc_loop_triangles()
        equal=(slots==parts[k]['slots'] and len(v)==len(u) and len(m.loop_triangles)==parts[k]['triangles'])
        if equal:
            err=np.max(np.abs(np.sort(u,axis=0)-np.sort(v,axis=0)))
            delta=np.max(np.abs(u-v))
            log('REUSE',k,err,delta)
            equal=err<.003 and all(np.max(np.abs(np.sort(v@a)-np.sort(u@a)))<.005 for a in [[.2,.47,.77],[-.56,.23,.48]])
        if not equal:raise ValueError('形体冲突 '+k)
        bpy.data.meshes.remove(m)
        return k,shift
    name='SM_HD_'+k
    ob=bpy.data.objects.new(name,m);lib.objects.link(ob)
    assert ob.name==name,(name,ob.name)
    if m.name!=name and bpy.data.meshes.get(name):bpy.data.meshes[name].name='raw_'+name
    m.name=name
    if source.modifiers:
        mod=ob.modifiers.new('按面角和面积加权','WEIGHTED_NORMAL')
        mod.keep_sharp=True;mod.weight=47;mod.mode='FACE_AREA_WITH_ANGLE'
    center=(lo+hi)*.5;center[1]*=-1
    groupid=family(k)
    hulls=collision(k,lo,hi)
    ports=sockets(k,groupid,lo,hi)
    title,groupid,ports,hulls=connections.adjust(k,title,groupid,ports,hulls,lo,hi,port,box)
    groupid,ports,hulls=levels.ports(k,groupid,ports,hulls,port,box)
    if k=='hd_civic_fan':ports.append(port('pediment',(0,0,330),(0,1,0),'lib_pediment'))
    if k in ('hd_yard_ground_core','spring_flank_base_core'):ports.append(port('trim',(200,0,0),(0,1,0),'yard_base'))
    if k=='hd_yard_skirting':ports.append(port('trim',(200,0,0),(0,-1,0),'yard_base'))
    b=meshwork.data(m.uv_layers.active.data,'uv',2)
    assert np.isfinite(b).all() and np.isfinite(v).all()
    m.calc_loop_triangles()
    row=dict(master=name,title=title,sourceSizeCm=np.round(hi-lo,5).tolist(),
         sourceOriginCm=np.round(center,5).tolist(),slots=slots,triangles=len(m.loop_triangles),ucx=len(hulls),
         assetPath='/Game/AI_layout/Hudson/Meshes/'+name,
         group=cats[groupid],ports=ports,model='FBX/'+name+'.fbx',geometry=keyhash)
    log('PART',k,row['triangles'],row['sourceSizeCm'],slots)
    if min(row['sourceSizeCm'])<1:log('SMALL',k)
    row['sha256']=export(ob,k,hulls)
    ob['kit_id']='hudson';ob['part_key']=k;ob['label']=title;ob['owner']='hudson'
    ob.asset_mark()
    ob.asset_data.description=title+' · 纽约街景'
    ob.asset_data.catalog_id=category(groupid)
    for t in ('纽约街景',cats[groupid],title.split(' · ')[0]):ob.asset_data.tags.new(t)
    for so in row['ports']:
        pt=bpy.data.objects.new(name+'.'+so['id'],None)
        pt.parent=ob;pt.empty_display_type='ARROWS';pt.empty_display_size=.14
        lib.objects.link(pt)
        pt.location=Vector(so['xyz'])*Vector((.01,-.01,.01))
        n=Vector(so['normal'])*Vector((1,-1,1));u=Vector(so['up'])*Vector((1,-1,1))
        pt.rotation_euler=Matrix([u.cross(n),u,n]).transposed().to_euler()
        pt['role']=so['type']
    unique[keyhash]=k;parts[k]=row;protos[k]=ob
    return k,shift
titles={'Bookshop':'街角书店','Limestone':'石灰岩老楼','Cafe':'红砖咖啡馆','Library':'公共图书馆'}
for name in ('Bookshop','Cafe','Limestone','Library'):
    v=catalog[name];select={}
    for it in v['parts']:
        key=v['meshes'][it['mesh']]['key']
        if pilot and key not in {'HD_Capital','hd_order','hud_segment','hd_string','hd_return_l'}:continue
        select.setdefault(it['mesh'],it['id'])
    if not select:continue
    with bpy.data.libraries.load(str(OUT/v['source'])) as (a,b):b.objects=list(select.values())
    cache={}
    for o in b.objects:o.name='SRC_'+o.name
    for mesh,ob in zip(select,b.objects):
        cache[mesh]=[make(k,t,m,ob,delta) for k,t,m,delta in slices(name,v['meshes'][mesh],ob,select[mesh])]
    ex=dict(key=name.lower(),title=titles[name],items=[])
    instcol=group('HUDSON · '+titles[name],show)
    for it in v['parts']:
        if it['mesh'] not in cache:continue
        world=Matrix(it['world'])
        angle=round(math.degrees(math.atan2(world[1][0],world[0][0])),5)
        for j,(k,offset) in enumerate(cache[it['mesh']]):
            p=world@(Vector(offset)*.01)
            pos=[round(float(a)*100,5) for a in p]
            uid=name.lower()+'_'+hashlib.sha1((it['id']+'|'+str(j)).encode()).hexdigest()[:12]
            ex['items'].append(dict(key=k,uid=uid,p=pos,angle=angle,source=it['id']))
            clone=protos[k].copy();clone.asset_clear();instcol.objects.link(clone)
            clone.name=uid;clone.rotation_euler.z=math.radians(angle)
            clone.location=p+Vector(v['offset'])
    items.append(ex)
    if pilot:break
log('TOTAL',len(parts),[len(it['items']) for it in items])
(pub/('pilot.json' if pilot else 'parts.json')).write_text(json.dumps(dict(parts=parts,examples=items),ensure_ascii=False,indent=2),encoding='utf8')
if not pilot:
    lib.hide_render=True;lib.hide_viewport=True
    ids=[category(j)+':纽约街景/'+str(j+1).zfill(2)+' '+nm+':'+nm for j,nm in enumerate(cats)]
    (pub/'categories.txt').write_text('\n'.join(ids)+'\n',encoding='utf8')
    bpy.context.view_layer.update()
    for screen in bpy.data.screens:
        for a in screen.areas:
            if a.type=='VIEW_3D':
                sp=a.spaces.active;sp.overlay.show_overlays=False
                sp.region_3d.view_distance=77;sp.region_3d.view_location=(0,0,7.1)
                sp.region_3d.view_rotation=Vector((.21,1,-.13)).to_track_quat('-Z','Y')
                sp.shading.show_cavity=True
    bpy.data.orphans_purge(do_recursive=True)
    bpy.ops.file.pack_all()
    bpy.ops.wm.save_as_mainfile(filepath=str(pub/'source.blend'),compress=True)
