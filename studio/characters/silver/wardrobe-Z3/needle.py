"""Tailor's coordinates. Right-handed drawing frame X, depth, distance from crown.
Keep the small pieces independently skinned, with closed edges and explicit carriers."""
def write(o,a):
    o.data.vertices.foreach_set('co',np.ascontiguousarray((a.reshape(-1,3)-[0,0,985])/[S,S,-S],dtype='f').ravel())
    o.data.update()
def discard(o):bpy.data.objects.remove(o,do_unlink=True)
def clearcache():
    view.update();clothBvh.cache_clear();carrier.cache_clear()
def tone(k,c,gloss=.5,metal=.0,fabric='silk'):
    name=swatch(k,c,gloss,metal)
    ma=bpy.data.materials[name];ma['tailor']=fabric
    return name
gold=tone('Pale gold',[216,177,124],.235,.69,'gold')
warm=tone('Rose bronze',[142,97,73],.34,.6,'gold')
gleam=tone('Polished chamfer',[255,234,198],.2,.46,'gold')
enamel=tone('Heart enamel',[205,52,50],.19,.22,'enamel')
red=tone('Vermilion silk',[206,56,43],.5,.08)
orange=tone('Coral selvedge',[247,111,78],.5,.09)
garnet=tone('Oxblood seam',[138,46,51])
white=tone('Pearl leather',[248,243,255],.54,.02,'leather')
bone=tone('Bone welt',[255,250,253],.41,.15)
lilac=tone('Lilac knife edge',[184,172,209],.64)
ink=tone('Indigo recess',[79,72,112],.64)
slate=tone('Plum seam',[116,104,156],.48)
sky=tone('Periwinkle satin',[166,187,234],.37,.07)
frost=tone('Moonlit braid',[216,226,251],.4,.12)
deep=tone('Shadowed fold',[101,115,168],.47)
amethyst=tone('Violet glass',[80,74,137],.21,.23,'enamel')
anchor='Jacket | fitted ribcage'
unit='coat'
def make(key,mat,pos,faces,base=None,area=None):
    base=base or anchor;o0=cloth(base)
    name=stage+' · '+key
    m=bpy.data.meshes.new(name);xyz=np.asarray(pos).reshape(-1,3)
    assert np.isfinite(xyz).all(),key
    m.from_pydata(((xyz-[0,0,985])/[S,S,-S]).tolist(),[],faces);m.update()
    assert not m.validate(verbose=False),key
    bm=bmesh.new();bm.from_mesh(m)
    assert all(e.is_manifold for e in bm.edges),key
    bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces))
    bm.to_mesh(m);bm.free();m.update()
    m.polygons.foreach_set('use_smooth',[True]*len(m.polygons));m.materials.append(bpy.data.materials[mat])
    o=bpy.data.objects.new(name,m);collection.objects.link(o)
    o['part']='wear';o['unit']=area or unit;o['carrier']=base;o.parent=rig
    o.modifiers.new('Silver | FK','ARMATURE').object=rig
    if base.startswith('Trousers'):
        o.vertex_groups.new(name='Pelvis').add(list(range(len(xyz))),1,'REPLACE')
    else:
        kd=carrier(base);gr={}
        for i,p in enumerate(xyz):
            k=kd.find(p)[1]
            for w in o0.data.vertices[k].groups:
                if w.group not in gr:gr[w.group]=o.vertex_groups.new(name=o0.vertex_groups[w.group].name)
                gr[w.group].add([i],w.weight,'REPLACE')
    return o
def sweep(key,mat,ps,loop=False,base=None):
    ps=np.array(ps);r,c,_=ps.shape
    F=[]
    for i in range(r if loop else r-1):
        for j in range(c):
            a=i*c;b=(i+1)%r*c;k=(j+1)%c
            F.append((a+j,a+k,b+k,b+j))
    if not loop:F.extend([tuple(range(c))[::-1],tuple(range((r-1)*c,r*c))])
    return make(key,mat,ps,F,base)
def line(tag,mat,p,w=.42,n=9,loop=False):
    pipe(anchor,tag,mat,p,w,n,loop)
def flush():
    for (name,tag,mat),(ps,fs) in pending.items():make(tag,mat,ps,fs,name)
    pending.clear()
def curve(a,u,x=None):
    a=np.asarray(a,dtype=float);x=np.linspace(0,1,len(a)) if x is None else np.asarray(x)
    t=np.clip(u,x[0],x[-1]);j=np.clip(np.searchsorted(x,t)-1,0,len(x)-2)
    span=x[j+1]-x[j];p=(t-x[j])/span;g=np.gradient(a,x,axis=0)
    for k in range(a.ndim-1):p=p[...,None];span=span[...,None]
    return (1.-p)**2*((1.+2*p)*a[j]+p*span*g[j])+p**2*((3.-2*p)*a[j+1]-(1.-p)*span*g[j+1])
def bead(key,mat,c,sides,segments=14,lat=9):
    row=np.linspace(0,tau,segments,endpoint=False)
    a=np.linspace(-1.54,1.54,lat)
    ps=np.array([np.c_[np.sin(row)*cos(t),np.cos(row)*cos(t),np.full_like(row,sin(t))] for t in a])
    sweep(key,mat,ps*sides+c)
def deepAt(names,x,t,default=-48):
    if isinstance(names,str):names=[names]
    pts=[at(n,x,t,0) for n in names]
    return min((p[1] for p in pts if p is not None),default=default)
def signames(s):return '.L' if s==1 else '.R'
core='Jacket | fitted ribcage';pants='Trousers | shared saddle and knees'
collection=cloth('Belt | cross strap').users_collection[0]
for o in meshes():
    name=o.name
    if name.startswith(('Buckle |','Belt |','Jacket | dart','Lapels |','Shoulder | braid','V · Shoulder piping')) or '/ Belt |' in name:
        if name.startswith(('Belt | articulated chain','Belt | setting','Belt | drop')):
            o["unit"]='chain'
        else:discard(o)
    elif name.startswith('Insignia'):o['unit']='badge'
    elif name.startswith(('Cravat |','Jabot |','V · Turned edge / Cravat','V · Pearly turn','V · Underfold','V · Radial pintuck','Brooch |','V · Brooch bevel')):o['unit']='cravat'
    elif name.startswith('Jacket | side'):o['unit']='panel'
    elif name.startswith(('Shoulder','V · Shoulder')):o['unit']='epaulet'
    elif name.startswith(('Cuff |','V · Glove edging','V · Inset piping','V · Sprig')):o['unit']='cuffs'
clearcache()
