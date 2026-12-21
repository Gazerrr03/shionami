"""Lay the cut over the left shoulder. Each closed shell has a sewn return."""
def garment(name,mat,xyz,faces,UV=None):
    name=stage+' · '+name
    xyz=np.asarray(xyz)
    assert np.isfinite(xyz).all()
    m=bpy.data.meshes.new(name)
    m.from_pydata(((xyz-[0,0,985])/[971,971,-971]).tolist(),[],faces)
    m.update();assert not m.validate(verbose=False),name
    bm=bmesh.new();bm.from_mesh(m)
    bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces))
    assert all(e.is_manifold for e in bm.edges),name
    assert all(f.calc_area()>1.e-14 for f in bm.faces),name
    if UV is not None:
        half=len(xyz)//2
        for e in bm.edges:
            if any((f.verts[0].index<half)!=all(v.index<half for v in f.verts) for f in e.link_faces):e.smooth=False
            if len({v.index<half for v in e.verts})==1 and any(len({v.index<half for v in f.verts})==2 for f in e.link_faces):e.smooth=False
    bm.to_mesh(m);bm.free();m.update()
    m.polygons.foreach_set('use_smooth',[True]*len(m.polygons))
    m.materials.append(mat)
    if UV is not None:
        ly=m.uv_layers.new(name='Cut')
        ids=array(m.loops,'vertex_index',1,'i')
        uv=UV[ids].copy()
        if mat==drapeMat:
            # The two sides share the border vertices, never interpolate across atlas halves.
            for poly in m.polygons:
                if min(poly.vertices)<half<=max(poly.vertices):uv[poly.loop_start:poly.loop_start+poly.loop_total]=[.0006,.6]
        ly.uv.foreach_set('vector',np.ascontiguousarray(uv,dtype='f').ravel());m.update()
    o=bpy.data.objects.new(name,m);owned.objects.link(o)
    o['part']='cape';o['closedMantle']=True;o.parent=rig;o.modifiers.new('Silver | FK','ARMATURE').object=rig
    o.vertex_groups.new(name='Clavicle.L').add(list(range(len(xyz))),1.,'REPLACE')
    return o
def fabric(name,mat,A,B):
    j,k=A.shape[:2]
    top=np.arange(j*k).reshape(j,k)
    q=np.stack([top[:-1,:-1],top[:-1,1:],top[1:,1:],top[1:,:-1]],axis=2).reshape(-1,4)
    loop=np.r_[top[0,:-1],top[:-1,-1],top[-1,:0:-1],top[:0:-1,0]]
    nxt=np.roll(loop,-1)
    # Full ruled surface on both sides. The hem is the only loop.
    assert len(q)==(j-1)*(k-1)
    assert len(loop)==2*(j+k-2)
    faces=np.vstack([q,q[:,::-1]+j*k,np.column_stack([loop,loop+j*k,nxt+j*k,nxt])])
    v,u=np.mgrid[0:j,0:k]
    uv=(np.column_stack([u.ravel()/(k-1),v.ravel()/(j-1)])*[751,1519]+[8.5,8.5])/1536.
    return garment(name,mat,np.vstack([A.reshape(-1,3),B.reshape(-1,3)]),faces.tolist(),np.vstack([uv,uv+[.5,0]]))
def line(name,mat,arr,r=.34,loops=False,steps=8):
    pipe('cape',name,mat.name,arr,r,steps,loops)
def applyLines():
    for (_,k,mat),(p,f) in pending.items():garment(k,bpy.data.materials[mat],p,f)
    pending.clear()
# Face and lining, with one continuous edge around the whole garment.
def cut():
    a=silhouette;n=N
    v=np.linspace(0,1,nv)
    t=a[:,:,2]
    thickness=(.40+.12*gauss(t,211,68))*(1-.85*gauss(t,176,7)*gauss(np.arange(nu)[None,:],0,5))
    body=fabric('Mantle | fold and underside',drapeMat,a+n*thickness[:,:,None],a-n*thickness[:,:,None])
    outline=np.vstack([a[:,0],a[-1,1:],a[-2::-1,-1],a[0,-2:0:-1]])
    line('Mantle | bound selvedge',selvedge,outline,.56,True,9)
    w=facingWidth(t[:,0])
    u=np.array([np.interp(l,s,np.linspace(0,1,nu)) for l,s in zip(w,widths)])
    begin=lead(t[:,0])
    u=np.array([np.interp(np.interp(q,np.linspace(0,1,nu),s)+l,s,np.linspace(0,1,nu)) for q,l,s in zip(begin,w,widths)])
    k=w>1.8
    # The raised piping is part of the cut. Separate the contrasting lower seam by a fine roll.
    xy=coord(u[k],v[k],.69)
    line('Mantle | folded bias',ombre,np.c_[xy,.14+.26*ease(w[k]/6)])
    line('Mantle | bright turn',gleam,coord((begin+(u-begin)*.87)[k],v[k],.56),.21)
    # Bind the yoke where the material passes over the shoulder.
    line('Mantle | upper welt',cool,a[0],.83)
    line('Mantle | top stitch',facing,a[1]+n[1]*.47,.33)
    return body
def swags():
    for band in range(2):
        x=np.linspace(.006,.986,113)
        yy,wd=braid(x,band)
        A=[];B=[]
        for h in np.linspace(-1,1,13):
            v=incline(x,yy+h*wd)
            arch=(.61+1.32*band)*np.sin(np.pi*x)**1.28 +.47*(1.-h*h)
            gap=1.54+arch
            A.append(coord(x,v,gap+.48+.16*(1.-h*h)))
            B.append(coord(x,v,gap-.36))
        A=np.array(A);B=np.array(B)
        fabric('Shoulder | suspended ribbon '+str(band),facing,A,B)
        for y in [0,-1]:
            line('Shoulder | chased edge',cool,A[y],.50+band*.09,False,9)
        line('Shoulder | silver thread',gleam,A[3]+(A[3]-B[3])*.08,.22,False,8)
        line('Shoulder | lilac turn',ombre,A[10]+(A[10]-B[10])*.065,.23+band*.06)
def lozenge(name,mat,c,U,V,normal,a,b,r0,r1,power=0):
    poly=np.array([[0,-1],[.76,-.22],[1,0],[.72,.25],[0,1],[-.72,.25],[-1,0],[-.76,-.22]])
    p=[];faces=[]
    for f,(r,z) in enumerate([(.85,r0-.9),(1,r0),(.94,r1-.5),(.72,r1),(.33,r1+power)]):
        p.extend(c+U*dx*a*r+V*dy*b*r+normal*z for dx,dy in poly)
        if f:
            for j in range(8):
                h=8*f+j;k=8*f+(j+1)%8
                faces.append([h-8,k-8,k,h])
    faces.extend([list(range(8))[::-1],list(range(32,40))])
    ob=garment(name,mat,p,faces);ob.data.polygons.foreach_set('use_smooth',[False]*len(faces))
def settings():
    for s in [0,1]:
        pos=np.array([71.,-32.5,182.] if not s else [61.,50.,186.5])
        n=np.array([.18,-1.,-.26] if not s else [.13,1.,-.32])
        n=unit(n);u=unit(np.cross([0.,0.,1.],n));v=np.cross(n,u)
        lozenge('Clasp | backing',selvedge,pos,u,v,n,5.85,9.21,-3.5,1.06)
        lozenge('Clasp | fine gold',filigree,pos,u,v,n,5.12,8.27,1.,2.2)
        lozenge('Clasp | inlay',cabochon,pos,u,v,n,3.64,6.26,2.,2.85,1.26)
        lozenge('Clasp | light',gleam,pos+u*(-.68)-v*1.45,u,v,n,.89,1.83,3.22,4.45)
mantle=cut()
swags()
settings()
applyLines()



