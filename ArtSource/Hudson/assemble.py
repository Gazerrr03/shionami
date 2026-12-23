"""Hudson 未通过审核样段。仅生成艺术开发目录中的离线复审包。"""
import sys, os, json, math, argparse, hashlib, copy
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent))
import bpy, numpy as np
from mathutils import Vector,Matrix
from hudson import *
import meshwork,finish,photography,stage,storefronts,facades,ironworks,mouldings

def parts():
    door=storefronts.shop_portal(swing=None)
    leaf=storefronts.make_leaf()
    # 分拆铰链与门扇。开向不同的门扇在源网格内调整把手位置，不对实例做负缩放。
    tmp=Part('tmp','配件','retail',400)
    storefronts.fit_pair(tmp,108)
    half=len(tmp.shells)//2
    for i in (0,half):door.shells.extend(tmp.shells[i:i+half-len(leaf.shells)])
    yield door;yield leaf
    right=Part('retail_door_inside','店门内侧拉手扇','retail',leaf.width,'leaf',leaf.height)
    for mat,v,f,r,b in leaf.shells:right.mesh(mat,[(x,-y,z) for x,y,z in v],[tuple(reversed(k)) for k in f],r,b)
    yield right
    for i in range(3):
        books=storefronts.shop_books(i,i==0)
        if i:books.key+='_display'+str(i)
        books.meta['family']='shop_books'
        yield books
    yield facades.segment(None)
    for k in range(3):yield facades.lining(k)
    yield mouldings.pier();yield mouldings.course();yield mouldings.apron();yield mouldings.cornice()
    for p in ironworks.build():
        if p.key!='escape_landing_open_l':yield p

def port(name,xyz,normal,ty='wall_360'):
    return dict(id=name,xyz=list(xyz),normal=list(normal),type=ty,up=[0,0,1] if not normal[2] else [0,1,0])
def sockets(p):
    if p.kind=='bay':
        return [port('in',(0,0,0),(-1,0,0)),port('out',(400,0,0),(1,0,0)),
                port('foot',(200,0,0),(0,0,-1),'deck'),port('head',(200,0,360),(0,0,1),'deck')]
    if p.kind=='leaf':return [port('pivot',(0,0,0),(0,0,1),'hinge')]
    if p.key.startswith('escape_'):
        level=360 if p.key=='escape_rise' else 0
        anchor=port('attachment',(0,0,0),(0,-1,0),'wall_bracket')
        end=0 if 'open_l' in p.key or level else 400
        edge=port('side',(end,162.6,level+103),(-1 if not end else 1,0,0),'landing_rail')
        if level:return [anchor,edge,port('toe',(0,127.5,0),(0,0,-1),'stair'),port('return',(0,127.5,level),(0,0,1),'stair')]
        return [anchor,edge]
    if p.key in ('hd_apron','hd_string','hd_attic'):
        return [port('in',(0,0,0),(-1,0,0),p.key),port('out',(400,0,0),(1,0,0),p.key)]
    return [port('wall',(0,0,0),(0,-1,0),'ornament')]
def add_collection(parent,name):
    c=bpy.data.collections.new(name)
    parent.children.link(c)
    return c
def write(where,data):
    where.write_text(json.dumps(data,ensure_ascii=False,indent=2),encoding='utf8')
def model(sc,draft,fbx):
    lib=add_collection(sc.collection,'10_Kit_Masters')
    assy=add_collection(sc.collection,'40_Assembly')
    setc=add_collection(sc.collection,'70_Studio')
    groups={cl:add_collection(assy,cl) for cl in ['01_Retail','02_Masonry','03_Order','04_Fire_escape','05_Interior']}
    mats=finish.all_mats()
    lookup={};rows={};poses=[];examples=[]
    for p in parts():
        master,row=meshwork.compile_part(p,lib,mats)
        row.update(ports=sockets(p))
        print(p.key,row['triangles'],row['degenerateUV'],row['nonmanifoldEdges'],flush=True)
        assert row['nonmanifoldEdges']==row['degenerateUV']==0,p.key
        assert p.key not in rows
        rows[p.key]=row;lookup[p.key]=master
        if fbx:
            from deliver import export
            row.update(export(master,p,row))
        for s in row['ports']:
            empty=bpy.data.objects.new('HD.'+p.key+'.'+s['id'],None)
            lib.objects.link(empty)
            empty.empty_display_type='ARROWS';empty.empty_display_size=.12
            empty.parent=master
            empty.location=Vector((s['xyz'][0],-s['xyz'][1],s['xyz'][2]))*.01
            n=Vector((s['normal'][0],-s['normal'][1],s['normal'][2]))
            u=Vector((s['up'][0],-s['up'][1],s['up'][2]))
            empty.rotation_euler=Matrix([u.cross(n),u,n]).transposed().to_euler()
    lib.hide_render=True;lib.hide_viewport=True
    def place(key,x,z,group,y=0,rot=0):
        m=lookup[key];o=m.copy()
        o.data=m.data
        name=f'HD.{len(poses):03d}.{key}'
        o.name=name
        groups[list(groups)[group]].objects.link(o)
        o.location=(x/100,y/100,z/100)
        o.rotation_euler.z=math.radians(rot)
        poses.append(dict(key=key,uid=name,xyz=[x,-y,z],yaw=-rot))
        return o
    def course(name,keys,z,group):
        seq=[]
        for i,k in enumerate(keys):
            place(k,i*400,z,group)
            seq.append(dict(id=k,xyz=[i*400,0,z],yaw=0))
        examples.append(dict(id=name,sequence=keys,closed=False,placements=seq))
    course('storefront',['shop_books_display1','shop_portal','shop_books','shop_books_display2'],0,0)
    place('retail_door_leaf',506,0,0,22,108)
    place('retail_door_inside',694,0,0,22,72)
    course('pedestal',['hd_apron']*4,360,2)
    for j,ids in enumerate(photography.linings(),1):
        z=j*360
        course('upper_'+str(j),['hud_segment']*4,z,1)
        for i,mode in enumerate(ids):place('hud_lining_'+str(mode),i*400,z,4)
        for i in range(5):place('hd_order',i*400,z,2)
        if j>1:course('string_'+str(j),['hd_string']*4,z,2)
        place('escape_landing_open_r'+('_base' if j==1 else ''),800,z+45,3)
        if j==1:place('escape_landing_open_l_base',1200,z+45,3)
        if j<=2:place('escape_rise',1200,z+45,3)
    course('attic',['hd_attic']*4,1440,2)
    for p in stage.fixtures():
        o,checks=meshwork.compile_part(p,setc,mats)
        if p.key=='set_stacks':o.location.x=4
        print('studio',p.key,checks['triangles'],checks['degenerateUV'],checks['nonmanifoldEdges'],flush=True)
    data=dict(id='hudson_study',version='0.2.0-dev',unit='cm',status='rejected',approved=False,
              parts=rows,examples=examples+[dict(id='arc_quill',items=poses)])
    dst=TEMP if draft else OUT
    write(dst/'catalog.json',data)
    write(dst/'assembly.json',dict(unit='cm',instances=poses,frontNormal=[0,1,0],
                doorClearance=[180,250],tiers=4,approved=False,triangles=sum(rows[r['key']]['triangles'] for r in poses)))
    stage.ghost_sign(setc,mats[0])
    photography.rig(sc,setc)
    sc.render.resolution_x=1664;sc.render.resolution_y=1664
    bpy.context.view_layer.update()
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type=='VIEW_3D':
                space=area.spaces.active
                space.overlay.show_overlays=False
                space.region_3d.view_perspective='CAMERA'
                space.region_3d.view_camera_zoom=12
                space.shading.color_type='MATERIAL'
                space.shading.show_cavity=True
    return data
def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--draft',action='store_true')
    parser.add_argument('--load',action='store_true')
    parser.add_argument('--fbx',action='store_true')
    parser.add_argument('--shots',nargs='+',default=[])
    args=parser.parse_args(sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else [])
    path=OUT/'Hudson_Study.blend'
    if args.load:bpy.ops.wm.open_mainfile(filepath=str(path),load_ui=False)
    else:
        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.context.preferences.filepaths.save_version=0
        OUT.mkdir(exist_ok=True)
        model(bpy.context.scene,args.draft,args.fbx)
        if not args.draft:
            bpy.ops.file.pack_all()
            bpy.ops.wm.save_as_mainfile(filepath=str(path),compress=True)
    if args.shots:photography.render(bpy.context.scene,args.shots,args.draft)
if __name__=='__main__':main()
