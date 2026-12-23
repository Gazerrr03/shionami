"""离线编译器。保留轮廓线、按实际圆角半径分组、统一切线空间和接口方向。"""
import bpy, bmesh, numpy as np, math, collections
from mathutils import Vector,Matrix
from hudson import *

def raw(p):
    v=[];polys=[];ids=[];rads=[];phases=[]
    for mat,vs,fs,bev,soft in p.shells:
        off=len(v)
        v.extend(vs)
        phases.extend([((off+1)*.6180339887)%1]*len(vs))
        polys.extend(tuple(off+i for i in f) for f in fs)
        ids.extend([MATS.index(mat)]*len(fs))
        rads.extend([bev]*len(vs))
    mesh=bpy.data.meshes.new('SM_HD_'+p.key)
    mesh.from_pydata(v,[],polys)
    mesh.polygons.foreach_set('material_index',np.array(ids,dtype=np.int32))
    mesh.update()
    bm=bmesh.new()
    bm.from_mesh(mesh)
    bm.normal_update()
    phase=bm.verts.layers.float.new('UVphase')
    bm.verts.index_update()
    for v in bm.verts:v[phase]=phases[v.index]
    bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces))
    bm.normal_update()
    edges=collections.defaultdict(list)
    for e in bm.edges:
        b=rads[e.verts[0].index]
        if b and e.is_manifold and e.calc_face_angle(0)>.64:
            edges[round(b,4)].append(e)
    for r,g in edges.items():
        if r>0:
            bmesh.ops.bevel(bm,geom=g,offset=r,segments=2 if r>=.16 else 1,profile=.5,
                            affect='EDGES',clamp_overlap=True,loop_slide=True,material=-1)
    bm.normal_update()
    # 装饰件和薄折边在很小的斜接角处有可能产生零长边。
    short=[e for e in bm.edges if e.calc_length()<.00045]
    if short:bmesh.ops.dissolve_degenerate(bm,edges=short,dist=.0005)
    bm.normal_update()
    for f in bm.faces:f.smooth=True
    for e in bm.edges:e.smooth=e.is_manifold and e.calc_face_angle(math.pi)<1.01
    bad=sum(not e.is_manifold for e in bm.edges)
    bm.to_mesh(mesh);bm.free();mesh.update()
    if bad:print('CHECK_SHELLS',p.key,bad,flush=True)
    return mesh,bad

def data(collection,key,num=1,dtype='f'):
    dst=np.empty((len(collection),num),dtype=dtype)
    collection.foreach_get(key,dst.ravel())
    return dst if num!=1 else dst[:,0]
def normalize(a):
    return a/np.maximum(np.linalg.norm(a,axis=1)[:,None],1e-18)
def uvmesh(m,p,materials):
    """非矩形条带先投影到局部切平面，物理宽度超过可用区时等比缩小。"""
    m.update()
    role=data(m.polygons,'material_index',dtype='i')
    idx=data(m.loops,'vertex_index',dtype='i')
    x=data(m.vertices,'co',3).astype('d')
    n=data(m.polygons,'normal',3).astype('d')
    q=x[idx]; ii=data(m.polygons,'loop_start',dtype='i')
    nn=data(m.polygons,'loop_total',dtype='i')
    fi=np.repeat(np.arange(len(n)),nn)
    v0=np.roll(q,-1,axis=0)
    v0[ii+nn-1]=q[ii]
    e=v0-q
    length=np.linalg.norm(e,axis=1)
    span=np.maximum.reduceat(length,ii)
    pick=np.minimum.reduceat(np.where(length>=span[fi]-1e-5,np.arange(len(q)),len(q)),ii)
    d=normalize(e[pick])
    d[np.take_along_axis(d,np.abs(d).argmax(1)[:,None],axis=1)[:,0]<0]*=-1
    kind=role[fi]
    tile=role<2
    vert=np.abs(n[:,2])<.95
    d[tile&vert]=np.cross((0,0,1),n[tile&vert])
    d[tile&~vert]=(1,0,0)
    v=normalize(np.cross(n,d))
    u=normalize(np.cross(v,n))
    pu=(u[fi]*q).sum(1)
    pv=(v[fi]*q).sum(1)
    high,low=np.maximum.reduceat(pv,ii),np.minimum.reduceat(pv,ii)
    sf=np.minimum(1.,41.8/np.maximum(high-low,.005))
    sf[tile]=1.
    rows=np.clip(kind-2,0,15)
    uv=np.empty((len(q),2),dtype='f')
    # U 锚定在构件坐标原点，上下窗间墙的同标高 V 连续。
    ph=data(m.attributes['UVphase'].data,'value')
    uv[:,0]=(pu*sf[fi])/400+np.where(kind>=2,ph[idx],0.)
    m.attributes.remove(m.attributes['UVphase'])
    uv[:,1]=np.where(kind<2,pv/360,1-(rows+.5)/16+(pv-(high+low)[fi]*.5)*sf[fi]/800)
    X,Y,Z=q.T
    if p.key=='hd_order':
        # 槽身用同一条竖向连续木尺展开，避免相邻凹槽重复采到中线像素。
        body=(Z>47.999)&(Z<286.001)&(kind==2)&(n[fi,1]<-.08)&(np.abs(n[fi,2])<.08)
        uv[body,0]=Z[body]*.818/400+ph[idx[body]]
        uv[body,1]=1-.5/16-X[body]*.818/800
    if not np.all(np.isfinite(uv)):raise ValueError(p.key)
    tc=m.uv_layers.new(name='UVMap',do_init=False)
    tc.data.foreach_set('uv',uv.ravel())
    # R 为 B 层，G 为石墙，B 为挑檐及底部积垢，A 保留。
    col=np.ones((len(q),4),'f')
    col[:,0]=kind>=2
    col[:,1]=kind==1
    if p.kind=='bay':
        col[:,2]=np.where(kind<2,np.clip(.22*np.exp(-np.maximum(0,Z)/55)+.61*np.exp(-np.maximum(0,360-Z)/34),0,.62),np.clip(.37*np.exp(-np.maximum(Z,0)/32),0,.4))
    else:
        col[:,2]=np.clip((.12-.11*n[fi,2])*(1+np.cos(X*.19+Y*.32+Z*.05)*.48),0,.32)
    c=m.color_attributes.new(name='Col',type='BYTE_COLOR',domain='CORNER')
    c.data.foreach_set('color',col.ravel())
    groups=np.where(role==MATS.index('glass'),1,np.where(role==MATS.index('glow'),2,0))
    sg,indices=np.unique(groups,return_inverse=True)
    for i in sg:m.materials.append(materials[i])
    m.polygons.foreach_set('material_index',indices.astype('i').ravel())
    m.calc_loop_triangles()
    loop=data(m.loop_triangles,'loops',3,'i')
    tri=uv[loop].astype('d')
    A=tri[:,1]-tri[:,0];B=tri[:,2]-tri[:,0]
    bad=np.where(np.abs(A[:,0]*B[:,1]-A[:,1]*B[:,0])<1.e-15)[0]
    if len(bad):
        print('BADUV',p.key,len(bad),q[loop[bad[:1]]],flush=True)
    assert (np.abs((uv[:,1]-1+(rows+.5)/16)[kind>=2])<=.02614).all()
    m.transform(Matrix.Scale(.01,4))
    m.update()
    return dict(triangles=len(tri),degenerateUV=int(len(bad)),surfaceRoles=[MATS[i] for i in np.unique(role)],
                materials=[ma.name for ma in m.materials],
                size=np.ptp(x,axis=0).round(4).tolist(),center=((x.max(0)+x.min(0))/2).round(4).tolist())

def compile_part(p,collection,materials):
    m,bad=raw(p)
    report=uvmesh(m,p,materials)
    obj=bpy.data.objects.new('SM_HD_'+p.key,m)
    collection.objects.link(obj)
    obj['hudson_key']=p.key;obj['label']=p.title
    obj['review']='开发中 · 未通过'
    obj['role']=p.kind
    mod=obj.modifiers.new('按面角和面积加权','WEIGHTED_NORMAL')
    mod.keep_sharp=True;mod.weight=47;mod.mode='FACE_AREA_WITH_ANGLE'
    c=report.pop('center');c[1]*=-1
    report.update(master=obj.name,title=p.title,group=p.pack,nonmanifoldEdges=bad,widthCm=p.width,
                  heightCm=p.height,kind=p.kind,sourceSizeCm=report.pop('size'),sourceOriginCm=c,**p.meta)
    return obj,report
