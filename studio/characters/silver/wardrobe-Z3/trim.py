"""Dress ornaments constructed in 971-unit tailoring coordinates. Match groups of nearest cloth."""
from mathutils.kdtree import KDTree
from mathutils.bvhtree import BVHTree
from functools import lru_cache
def cloth(n):
    return sc.objects[n]
def points(n):
    return array(cloth(n).data.vertices,'co').astype(float)*[S,S,-S]+[0,0,985]
def tailor(n,fn):
    o=cloth(n);a=points(n);fn(*a.T)
    o.data.vertices.foreach_set('co',np.ascontiguousarray((a-[0,0,985])/[S,S,-S],dtype='f').ravel())
    o.data.update()
def swatch(tag,rgb,rough,metal):
    name=stage+' · '+tag
    m=bpy.data.materials.new(name);m.use_nodes=True
    b=m.node_tree.nodes.get('Principled BSDF');b.inputs['Base Color'].default_value=(*lin(rgb),1)
    b.inputs['Roughness'].default_value=rough;b.inputs['Metallic'].default_value=metal
    m.diffuse_color=(*lin(rgb),1);return name
@lru_cache(None)
def clothBvh(n):
    return BVHTree.FromPolygons(points(n).tolist(),[tuple(f.vertices) for f in cloth(n).data.polygons])
def at(n,x,t,dz=.38):
    hit=clothBvh(n).ray_cast(Vector((x,-160,t)),Vector((0,1,0)),350)[0]
    return None if hit is None else [x,hit.y-dz,t]
@lru_cache(None)
def carrier(n):
    a=points(n);kd=KDTree(len(a))
    for i,v in enumerate(a):kd.insert(v,i)
    kd.balance();return kd
pending={}
def pipe(n,tag,mat,path,width=.44,nside=7,loop=False):
    # Rotation minimizing frames on a swept contour.
    path=np.array(path,float)
    if len(path)<2:return
    if loop and np.linalg.norm(path[0]-path[-1])<.005:path=path[:-1]
    keep=np.r_[True,np.linalg.norm(np.diff(path[:,:3],axis=0),axis=1)>.001]
    path=path[keep]
    if len(path)<2:return
    xyz,faces=pending.setdefault((n,tag,mat),([],[]))
    pp=[Vector(v[:3]) for v in path];start=len(xyz);prev=None
    for j,p in enumerate(pp):
        a=(pp[(j+1)%len(pp)] if loop or j+1<len(pp) else p)-(pp[j-1] if j or loop else p)
        if a.length<1.e-5: a=pp[j]-pp[j-1]
        a.normalize()
        v=a.orthogonal().normalized() if prev is None else a.cross(prev).normalized()
        if v.length<.5:v=a.orthogonal().normalized()
        u=v.cross(a).normalized();prev=u
        r=max(float(path[j,3] if path.shape[1]==4 else width),.035)
        xyz.extend([tuple(p+(u*cos(i*tau/nside)+v*sin(i*tau/nside))*r) for i in range(nside)])
    m=len(pp)
    for j in range(m if loop else m-1):
        a=start+j*nside;b=start+((j+1)%m)*nside
        for k in range(nside):
            h=(k+1)%nside;faces.append((a+k,a+h,b+h,b+k))
    if not loop:faces.extend([tuple(range(start,start+nside))[::-1],tuple(range(len(xyz)-nside,len(xyz)))])
def couch(n,tag,mat,xys,width=.4,off=.31):
    stroke=[]
    for xy in xys:
        p=at(n,*xy[:2],off)
        if p is None or (stroke and abs(stroke[-1][1]-p[1])>6.5):
            if len(stroke)>3:pipe(n,tag,mat,stroke,width)
            stroke=[]
        if p is not None:stroke.append(p+[xy[2] if len(xy)>2 else width])
    if len(stroke)>3:pipe(n,tag,mat,stroke,width)
def workroom():
    for (n,tag,mat),(xyz,faces) in list(pending.items()):
        anchor=cloth(n);name=stage+' · '+tag+' / '+n
        m=bpy.data.meshes.new(name)
        p=np.array(xyz);m.from_pydata(((p-[0,0,985])/[S,S,-S]).tolist(),[],faces)
        m.update();assert not m.validate(verbose=False),name
        bm=bmesh.new();bm.from_mesh(m)
        assert all(e.is_manifold for e in bm.edges),name
        bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces))
        bm.to_mesh(m);bm.free();m.update()
        m.polygons.foreach_set('use_smooth',[True]*len(m.polygons))
        m.materials.append(bpy.data.materials[mat])
        o=bpy.data.objects.new(name,m);anchor.users_collection[0].objects.link(o)
        o['part']=anchor['part'];o['carrier']=n;o.parent=rig
        o.modifiers.new('Silver | FK','ARMATURE').object=rig
        kd=carrier(n);lookup={}
        for i,v in enumerate(xyz):
            _,idx,_=kd.find(v)
            gs=anchor.data.vertices[idx].groups
            assert len(gs)
            for g in gs:
                if g.group not in lookup:lookup[g.group]=o.vertex_groups.new(name=anchor.vertex_groups[g.group].name)
                lookup[g.group].add([i],g.weight,'REPLACE')
    pending.clear()
    view.update()

