"""分层拆件，回折线脚保持原扫掠截面与 45 度斜接。输入输出位置以厘米计。"""
import bpy, bmesh, meshwork,stage
import numpy as np
from mathutils import Vector,Matrix
from hudson import Part

ends={'hd_return_l','hd_return_r','hd_back_course'}
def tiers(m,k,floors,portion):
    # 大面积材质每层为一周期。仅平移顶点，保留原先已烘好的条带 UV。
    left=k.endswith('_l')
    back=k.endswith('course')
    tail='背墙' if back else '左回折' if left else '右回折'
    suffix='_back' if back else '_l' if left else '_r'
    # 在 z=360 处铁梁顶盖和上层石材底面齐平。按整个连通壳归属，避免把盖面分到隔壁。
    low=np.empty(len(m.polygons));high=np.empty_like(low)
    bm=bmesh.new()
    bm.from_mesh(m)
    for first in bm.faces:
        if first.tag:continue
        queue=[first];ids=[];z=[]
        while queue:
            f=queue.pop()
            if f.tag:continue
            ids.append(f.index);f.tag=True
            z.extend(v.co.z*100 for v in f.verts)
            queue.extend(g for e in f.edges for g in e.link_faces if not g.tag)
        low[ids]=min(z);high[ids]=max(z)
    bm.free()
    masks=[]
    if not back:masks.append(('hd_jamb'+suffix,'店头隅石与铁梁 · '+tail,0,low<359.99))
    masks.append(('hd_drip'+suffix,'整石滴水线 · '+tail,360,(low>=359.99)&(high<500)))
    for j in range(2,floors):
        masks.append((k,'标准层腰线 · '+tail,j*360,(low>j*360-160)&(high<j*360+160)))
    masks.append(('stone_'+k[3:],'檐口压顶 · '+tail,floors*360,low>floors*360-160))
    assert np.all(np.sum([a[-1] for a in masks],axis=0)==1)
    for code,title,h,mask in masks:
        me=portion(m,mask)
        if h:me.transform(Matrix.Translation((0,0,-h*.01)));me.update()
        yield code,title,me,[0,0,h]

def envelope(build):
    # 山墙、上部收口、泄水管与楼板分别制作，保持旧总装的锚片和管卡坐标。
    p=stage.shell(joined=True)
    roof=Part('set_envelope','锌板咬合屋顶与压顶','stage',1660,'prop')
    walls={};drains={}
    for s in (-1,1):
        tail='l' if s<0 else 'r'
        for j in range(4):
            k='set_gable_'+('base_' if not j else '')+tail
            w=Part(k,('首层' if not j else '标准层')+' · 锚固砖山墙 · '+('左' if s<0 else '右'),'stage',800,'bay')
            x=-30 if s<0 else 0
            w.extrude('brick',[(x,0),(x+30,0),(x+30,800),(x,800)],0,360,.16,'Z')
            walls[s,j]=w
        for y in (94,714):
            drains[s,y]=Part('set_rainpipe_'+tail,'承插雨水管与铸铁管卡 · '+('左' if s<0 else '右'),'stage',50,'prop')
        x=-30 if s<0 else 1600
        roof.extrude('brick',[(x,0),(x+30,0),(x+30,800),(x,800)],0,109,.2,'Z')
    for mat,v,f,b,smooth in p.shells:
        q=np.asarray(v);lo=q.min(0);hi=q.max(0)
        x,y,z=(lo+hi)*.5
        if mat=='shadow' or hi[2]-lo[2]>1548:continue
        if lo[0]>=-30.01 and hi[0]<=1630.01 and lo[2]>1439:
            ob=roof;offset=(0,0,1440)
        else:
            side=-1 if x<800 else 1
            u=0 if side<0 else 1600
            if abs(y-94)<35 or abs(y-714)<35:
                t=94 if y<400 else 714
                ob=drains[side,t];offset=(u,t,0)
            else:
                j=int(z//360)
                assert min(abs(y-255),abs(y-554))<20
                ob=walls[side,j];offset=(u,0,360*j)
        ob.mesh(mat,(q-np.asarray(offset)).tolist(),f,b,smooth)
    yield roof.key,roof.title,build(roof),[0,0,1440]
    for (s,j),p in walls.items():
        assert len(p.shells)==5
        yield p.key,p.title,build(p),[0 if s<0 else 1600,0,360*j]
    for (s,y),p in drains.items():
        assert len(p.shells)>20
        yield p.key,p.title,build(p),[0 if s<0 else 1600,y,0]
    p=Part('set_floor','书店楼板 · 压缝与托肋','stage',1600,'prop')
    for x in range(0,1600,80):
        p.extrude('shadow',[(x,0),(x+80,0),(x+80,7.8),(x+79.8,8),(x+.2,8),(x,7.8)],120,770,.095)
    for y in range(130,770,108):
        p.extrude('iron',[(y,0),(y+10,0),(y+10,-1),(y+6,-1),(y+6,-4),(y+9,-4),(y+9,-5),(y+1,-5),(y+1,-4),(y+4,-4),(y+4,-1),(y,-1)],0,1600,.075,'X')
    for z in (351,711,1071):yield p.key,p.title,build(p),[0,0,z]

def ports(k,group,points,hulls,port,box):
    if k=='stone_attic':
        for p in points:
            if p['type']=='stone_attic':p['type']='hd_attic'
    if k=='set_envelope':return 3,[port('base',(800,-400,0),(0,0,-1),'book_roof')],[box((0,20,59),(1600,770,69))]
    if k=='set_floor':return 0,[port('top',(800,-400,8),(0,0,1),'deck')],[box((0,120,0),(1600,770,8))]
    if k.startswith('set_gable'):
        a=-30 if k.endswith('_l') else 0
        return 1,[port('lower',(0,-400,0),(0,0,-1),'gable'),port('upper',(0,-400,360),(0,0,1),'gable')],[box((a,0,0),(a+30,800,360))]
    if k.startswith('set_rainpipe'):return 5,[port('wall',(-30 if k.endswith('_l') else 30,0,0),(1 if k.endswith('_l') else -1,0,0),'pipe')],[]
    if k=='hd_lib_eaglet':return 6,[port('seat',(0,5.5,48.7),(0,1,0),'lib_eagle')],[]
    if k=='hd_lib_pediment':return 4,[port('wall',(0,0,0),(0,-1,0),'lib_pediment')],[]
    if k=='hd_yard_skirting':return 2,[port('in',(0,0,0),(-1,0,0),'skirting'),port('out',(400,0,0),(1,0,0),'skirting')],[]
    if k.startswith('hd_jamb_'):return 3,[port('head',(0,0,360),(0,0,1),'hd_corner')],[]
    if k in ends or k.startswith(('stone_return_','hd_drip_')) or k=='stone_back_course':
        which='hd_apron' if k.startswith('hd_drip') else 'hd_attic' if k.startswith('stone') else 'hd_string'
        rear=which+'_rear'
        if k.endswith(('course','back')):
            return 3,[port('in',(0,0,0),(-1,0,0),rear),port('out',(1600,0,0),(1,0,0),rear)],[]
        s=1 if k.endswith('_l') else -1
        ps=[port('front',(0,0,0),(s,0,0),which),port('back',(0,-800,0),(s,0,0),rear)]
        if which=='hd_apron':ps.append(port('base',(0,0,0),(0,0,-1),'hd_corner'))
        return 3,ps,[]
    return group,points,hulls
