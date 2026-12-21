"""Dress B. Build fitted ornaments in three dimensions and keep trim with its owning layer."""
from mathutils.bvhtree import BVHTree
for spec in [('Platinum','b2aacd',.42,.39),('Aubergine','504568',.53,.08),('Ink','655d88',.51,.12),
             ('Champagne','d1a472',.28,.56),('Mirror','ffdfae',.33,.52),('Beading','f6f0ff',.38,.18),
             ('Cameo','a59ac9',.36,.27),('Enamel','c3351b',.37,.11),('Carmine','eb633b',.54,.07),
             ('Shadow','b7b8e3',.71,0),('Hem','717dbc',.5,.15),('Facing','b2c4fa',.62,0),
             ('Frost','f0ecff',.57,0),('Thistle','9489b7',.48,.14)]:
    fabric(*spec)
def objectof(s):return sc.objects[s]
# Shoulder blades, cuffs and lapels have non-circular sections. Project trim onto the actual local surface.
def hit(*names):
    trees=[]
    for name in names:
        ob=objectof(name)
        trees.append(BVHTree.FromPolygons(plate(ob).tolist(),[tuple(f.vertices) for f in ob.data.polygons]))
    def front(x,t,off=.65,default=None,sign=1):
        ys=[]
        for tree in trees:
            v,normal,i,l=tree.ray_cast(Vector((x,-250*sign,t)),Vector((0,sign,0)),510)
            if v:ys.append(v.y*sign)
        if ys:return (min(ys)-off)*sign
        if default is not None:return default
        raise ValueError((names,x,t))
    return front
sheets=collections.defaultdict(g.Shell)
def wire(part,name,mat,path,width=.72,n=8,steps=3,closed=False):
    a=sheets[(name,part,mat)]
    points=list(g.herm(path,steps)) if steps>1 else path
    coords=[Vector(p[:3]) for p in points]
    rings=[];normal=None
    for j,(c,row) in enumerate(zip(coords,points)):
        before=coords[(j-1)%len(coords)] if j or closed else c
        after=coords[(j+1)%len(coords)] if j+1<len(coords) or closed else c
        tan=(after-before).normalized()
        if normal is None:normal=tan.orthogonal().normalized()
        v=tan.cross(normal).normalized()
        if v.length<.25:v=tan.orthogonal().normalized()
        normal=v.cross(tan).normalized()
        w=row[3] if len(row)>3 else width
        rings.append([tuple(c+w*(normal*cos(i*tau/n)+v*sin(i*tau/n))) for i in range(n)])
    first,last=a.surface(rings,(not closed,not closed))
    if closed:a.connect(last,first)
def flush():
    for (name,part,mat),sh in list(sheets.items()):
        try:g.obj(name+' | '+mat,sh,part,mat)
        except Exception:
            print('Error in',name,mat,flush=True);raise
    sheets.clear()
def placed(part,name,mat,front,points,width=.74,off=.65,steps=3,sign=1):
    coords=[]
    for row in g.herm(points,steps):
        x,t=row[:2];d=front(x,t,off,sign=sign)
        coords.append((x,d,t,row[2] if len(row)>2 else width))
    wire(part,name,mat,coords,n=8,steps=1)
def link(part,name,mat,origin,dir1,dir2,width=.48,n=14):
    main=Vector(dir1);cross=Vector(dir2);pos=Vector(origin)
    wire(part,name,mat,[tuple(pos+main*cos(tau*i/n)+cross*sin(tau*i/n)) for i in range(n)],width,6,1,True)
def bead(part,name,mat,x,y,t,w,h=None,depth=None,count=10):
    h=h or w;depth=depth or .73*w
    obj=sheets[(name,part,mat)]
    obj.surface([[(x+w*cos(a)*cos(i*tau/count),y+depth*cos(a)*sin(i*tau/count),t+h*sin(a)) for i in range(count)] for a in [-1.46,-.92,-.41,0,.41,.92,1.46]])
def chain(part,name,path,count,scale=1):
    # Equal arc length sampling. Rotate each neighbouring oval about the local tangent.
    p=np.asarray(list(g.herm(path,10)));length=np.r_[0,np.cumsum(np.linalg.norm(np.diff(p,axis=0),axis=1))]
    pitch=length[-1]/count
    def at(t):return Vector([np.interp(t,length,q) for q in p.T])
    for i in range(count):
        t=pitch*(i+.5);axis=(at(t+.4)-at(t-.4)).normalized()
        up=axis.cross(Vector((.20,-1.,0))).normalized();cross=axis.cross(up).normalized()
        angle=.22 if i%2==0 else 1.10
        link(part,name,'Ink' if i%2 else 'Platinum',at(t),axis*(pitch*.70),(up*cos(angle)+cross*sin(angle))*(scale*1.36),.43*scale,14)
def gem(part,name,x,d,t,w,h):
    # Bezel, bright upper face and dark lower facet.
    wire(part,name,'Champagne',[(x,d,t-h),(x+w,d,t),(x,d,t+h),(x-w,d,t)],.78,8,1,True)
    g.loft(name+' | jewel',[(t-h+.35,x,.21,d-.2,d+.2),(t-.6,x,w*.86,d-3.4,d+1.7),(t+h-.42,x,.16,d-.2,d+.2)],part,'Aubergine',q=.78,n=6,steps=1)
    wire(part,name,'Beading',[(x-w*.58,d-1.4,t,.22),(x,d-1.15,t-h*.73,.46),(x+.56*w,d-1.6,t-1,.28)],n=6,steps=1)
    bead(part,name,'Mirror',x-.5,d-3.41,t-1.1,.62,1.52,.34)
# Refine folds in the broad surfaces without moving their seams.
for ob in meshes():
    n=ob.name
    if not n.startswith(('Sleeve | deltoid','Trousers','Cape | shoulder drape','Coattail | split','Jacket | side panel','Jabot | ruffle')):continue
    p=plate(ob);x,d,t=p.T;s=np.sign(x);a=abs(x)
    if n.startswith('Sleeve'):
        l=a-(77+.165*(t-186));v=np.arctan2(l,21-d)
        dr=(.98*np.cos(4*v+(t-221)*.055)+.93*np.sin(7*v-t*.032))*soften(t,272,57)
        dr+=2.25*soften(t-5*np.sin(v*2),314,5)-1.6*soften(t+7*np.sin(v*3),304,5)
        x+=s*dr*np.sin(v)*.68;d-=dr*np.cos(v)
    if n.startswith('Trousers'):
        u=(a-41)/30
        crease=1.0*soften(u,.14,.10)*soften(t,574,86)
        dr=sum(soften(t-phase*u,c,w)*weight for c,phase,w,weight in [(483,-16,3.4,2.3),(498,12,5,1.9),(648,8,7,-1.8),(665,12,6,2.7),(674,7,4,-2.1),(693,-8,6,2.1),(709,6,5,1.6)])
        d-=(1.58*dr+crease)*ease((-d-16)/23);d+=.48*dr*ease(d/14)
    if n.startswith('Cape'):
        # Along-surface folds radiate from the brooch. Use vertex order on the rolled grid to stay at the hems.
        u=np.arange(len(x))%106;u=np.minimum(u,105-u)/52
        v=np.arange(len(x))//106/64
        gain=np.sin(pi*u)*np.sin(pi*v)
        ridge=gain*(4.5*np.cos(6*pi*u+.4*v)+1.65*np.sin(13*pi*u+1.7*v))
        x+=ridge*np.sin(pi*u)*.68;d-=ridge*np.cos(pi*u)
        t+=gain*2.8*np.sin(t*.039+u*15.)
    if n.startswith('Coattail'):
        u=np.arange(len(x))%74;u=np.minimum(u,73-u)/36
        v=np.arange(len(x))//74/40
        d+=np.sin(pi*u)*np.sin(pi*v)*(2.7*np.sin(9.2*u+3*v)+1.8*np.cos(14.8*u+v))
    if n.startswith('Jacket'):
        d-=1.9*np.sin(.30*a-.03*t)*soften(t,343,82)*ease((a-28)/29)
    if n.startswith('Jabot'):
        d-=1.4*np.cos(.67*x+.03*t)*ease((t-164)/48)
    assignpts(ob,p)
# Replace placeholder rounds and cord-like chains, keeping existing structural seams.
for ob in meshes():
    if ob.name.startswith(('Buckle | heart','Cuff | relief','Belt | chain','Insignia |','Chain | drop','Clasp | crystal','Aiguillette | catch')):remove(ob)
# Belt, narrow strap, collar brooch and fluted cravat.
for ob in meshes():
    n=ob.name
    if n.startswith('Cravat | ribbon'):
        p=plate(ob);x,d,t=p.T
        d+=sin(.6)+2.6*np.sin(t*.053)*ease((t-247)/71)
        x+=np.sign(x)*(1.5*np.sin(t*.049)-3*soften(t,288,48))
        assignpts(ob,p)
    if n.startswith(('Jabot | ruffle 0','Jabot | rolled hem.00')):replace(ob,'Frost')
    if n.startswith('Jabot | rolled hem') and '00' not in n:replace(ob,'Carmine')
gem('wear','Clasp | cravat',0,-29.4,161,7.5,6.5)
for s in (-1,1):
    def lace(a,b):
        x=s*interp(8+9*b,31-6*b,a)
        return (x,-63.85-1.7*sin(a*pi)-4*b,229+3*sin(a*pi)+b*(24-9*a))
    g.plate('Jabot | lining'+side(s),lace,12,6,'wear','Carmine',1.)
    g.trim('Jabot | bright hem'+side(s),lambda u:lace(u,1),'wear','Mirror',.51,22)
    wire('wear','Jabot | double band','Platinum',[(s*12.2,-70,274,.6),(s*7,-72,275,.58),(s*.07,-72,275.3,.52)],n=6)
    wire('wear','Jabot | double band','Mirror',[(s*12.4,-69,278,.44),(s*6,-72.4,279,.53),(s*.05,-72,279,.42)],n=6)
    # Shoulder piping and ornamental braid use separately sewn edges.
    k=side(s)
    front=hit('Jacket | side panel'+k,'Jacket | fitted ribcage')
    placed('wear','Lapels | champagne fillet','Champagne',front,[(s*x,t,w) for x,t,w in [(34,177,.5),(52,201,.94),(56,216,.8),(49,238,.76),(33,274,.4)]],off=1.12,steps=8)
    placed('wear','Lapels | inner light','Mirror',front,[(s*x,t,w) for x,t,w in [(32,180,.27),(50,204,.45),(54,216,.47),(47,239,.46),(32,273,.21)]],off=1.15,steps=8)
    placed('wear','Lapels | vent','Shadow',front,[(s*x,t,w) for x,t,w in [(57,274,.3),(60,299,1.4),(51,335,1.7),(47,362,1.25),(55,399,.45)]],off=1.04,steps=8)
# Dress medals. Lay out a filigree cage with individually seated stones and metal beads.
chest=hit('Jacket | side panel.L','Jacket | side panel.R','Jacket | fitted ribcage')
def pin(x,t,r=3.6):
    d=chest(x,t,2.8);bead('wear','Insignia | bosses','Champagne',x,d,t,r,r*1.18,r*.79)
    bead('wear','Insignia | bosses','Mirror',x-.55,d-r*.64,t-1.25,r*.55,r*.63,r*.35)
for x,t in [(57,233),(64,248),(42,265),(65,271),(53,284),(61,300),(-41,267)]:pin(x,t,3.9 if t!=233 else 3)
for x,t,w,h in [(57,232,4.2,10.8),(65,252,5.8,12),(70,275,4.1,11),(54,251,5.3,13.2)]:
    gem('wear','Insignia | marquise',x,chest(x,t,4),t,w,h)
for j,(x,t,xx,tt) in enumerate([(43,264,57,231),(43,266,53,285),(53,285,61,300),(61,300,69,268),(54,249,65,271),(58,240,67,259),(53,284,68,269),(61,300,48,315)]):
    placed('wear','Insignia | filigree','Ink',chest,[(x,t),((x+xx)/2+(-1)**j*2,(t+tt)/2),(xx,tt)],width=.72,off=2.5,steps=8)
for i in range(3):
    start,end=70+i*4,56+i*8
    wire('wear','Insignia | lapel cords','Thistle',[(start,-23,179+i*3,1.1),(start-4,-35,200+i*3,1.13),(end,-48+i*3,215+i*6,1.03),(end+1,-46+i*3,218+i*6,.5)],steps=7)
    bead('wear','Insignia | lapel cords','Champagne',end,-48+i*3,217+i*6,1.5,3.0,1.5)
# Right lapel pendant and thin gold thread.
d=chest(-41,267,3)
wire('wear','Insignia | watch loop','Champagne',[(-41,d,268),(-40,-68,277),(-39,-71,285)],.87)
for j in range(5):
    x=-39+(j-2)*1.45
    wire('wear','Insignia | pendant','Platinum' if j%2 else 'Ink',[(x,-70,277,1.1),(x,-73,290,1.0),(x-1,-71,311-abs(j-2),.69)],steps=5)
bead('wear','Insignia | pendant','Mirror',-39,-71,282,3.7,2.35,1.5)
# Heart-shaped belt seal on a small beveled plaque.
belt=hit('Belt | cross strap.001')
heart=[(-13+5.8*sin(a)**3,417-.37*(13*cos(a)-5*cos(2*a)-2*cos(3*a)-cos(4*a))) for a in np.linspace(0,tau,42,endpoint=False)]
def heartseal():
    o=g.Shell()
    o.surface([[(x,-76.6,t) for x,t in heart],[(x,-78.1,t) for x,t in heart], [(-13+(x+13)*.86,-79.4,417+(t-417)*.86) for x,t in heart]])
    g.obj('Buckle | vermilion heart',o,'wear','Enamel')
heartseal()
wire('wear','Buckle | seal frame','Champagne',[(x,-78,t) for x,t in heart],.54,n=6,steps=1,closed=True)
wire('wear','Buckle | seal gleam','Mirror',[(-16,-79.55,414,.33),(-15.4,-79.72,413,.53),(-14,-79.55,413,.26)],n=6)
for i in (-1,1):
    c=-13+i*18;z=411-i*4
    for s in (-1,1):bead('wear','Belt | keeper finials','Champagne',c+s*3,-78,z+11*s,3.2,2.1,1.8)
for k in [0,1]:
    paths=[[(69,-36,433),(71,-44,461),(63,-57,489),(43,-73,506),(23,-75,514),(8,-72,514)],
           [(74,-35,439),(72,-46,476),(68,-56,505),(60,-63,518),(49,-71,516),(40,-75,503)]]
    chain('wear','Belt | articulated chain',paths[k],28 if k==0 else 23,1.05)
for x,d,t,w,h in [(41,-74,470,7,13),(41.7,-74,496,5.4,10.2),(31,-73,521,6,12)]:gem('wear','Belt | setting',x,d,t,w,h)
wire('wear','Belt | drop','Ink',[(41,-75,478),(41.6,-76,501),(31,-76,521),(23,-74,535)],.83)
wire('wear','Belt | toggle','Champagne',[(-76,-36,419,2.73),(-68,-49,428,3.6),(-59,-58,430,2.2),(-44,-67,426,3.8)],steps=6)
for j in range(4):
    x=-68+4.3*j
    wire('wear','Belt | sash edge','Enamel' if j%2==0 else 'Carmine',[(x,-66,434,1.05),(x-2,-72,458,1.35),(x-3,-75,487,1.12),(x-3,-74,505-3*j,.9)],steps=4)
flush()

# Follow the physical cuff radius with fitted volutes and a pointed embroidered rim.
def scroll(front,part,name,cx,cy,sx,sy,scale=1.,sign=1):
    shape=[(0,7,.46),(4,1,1.02),(9,-4,1.3),(14,-4.9,1.24),(18,-2,1.15),(18,2,1.04),(15,4.5,.96),(12,3.8,.85),(11,1,.75),(13,-.4,.49),(14,1,.23)]
    pts=[(cx+sx*x,cy+sy*y,.9*r*scale) for x,y,r in shape]
    placed(part,name,'Ink' if part=='wear' else 'Platinum',front,pts,off=1.05,steps=4,sign=sign)
    placed(part,name,'Beading' if part=='wear' else 'Thistle',front,[(x,t+.98,w*.7) for x,t,w in pts],off=1.12,steps=4,sign=sign)
for s in (1,-1):
    k=side(s)
    front=hit('Cuff | rolled silk'+k)
    for j in (-1,1):
        x=s*105+j*1.7
        scroll(front,'wear','Cuff | damask',x,344,1.025*j,.95)
        placed('wear','Cuff | fleur','Thistle',front,[(x,337,.38),(x+3*j,342,.94),(x+j,347,.77),(x,355,.34)],steps=4)
        placed('wear','Cuff | leaf','Platinum',front,[(x+4*j,350,.25),(x+10*j,353,1.25),(x+15*j,353,.3)],steps=6)
    bead('wear','Cuff | button','Champagne',s*105,front(s*105,351,1.25),351,1.35,2.2)
    # Flared bracer crest. Inscribe a V in the metal, respecting each side's oblique arm.
    armface=hit('Gauntlet | forearm'+k,'Gauntlet | rim'+k)
    for m0 in (-1,1):
        placed('wear','Bracer | crest','Champagne',armface,[(s*x,t,w) for x,t,w in [(117,389,.33),(119+m0*6,398,1.38),(121+m0*12,395,.55)]],off=1.3,steps=6)
        placed('wear','Bracer | flute','Mirror',armface,[(s*x,t,w) for x,t,w in [(119+m0*5,398,.52),(124+m0*5,408,1.1),(130+m0*4,436,.63),(135+m0*3,458,.26)]],off=1.01,steps=5)
    # Boot cuffs have a facing on both sides, held to the shin rather than to the toe.
    boot=hit('Boot | folded cuff'+k)
    for m0 in [-1,1]:
        x=s*48+m0*3.5
        scroll(boot,'foot','Boot | acanthus',x,752,m0,1.84,1.46)
        scroll(boot,'foot','Boot | reverse',x,749,m0,1.5,1.2,-1)
        for sign in (1,-1):
            placed('foot','Boot | silver crest','Platinum',boot,[(s*48+m0*w,t,r) for w,t,r in [(0,749,.34),(9,740,1.15),(18,734,1.1),(23,731,.55)]],off=1.07,sign=sign)
    stem=hit('Boot | fitted last'+k)
    for y0,x0,rad in [(780,49,5.7),(804,50,7.1),(834,51,6.5),(906,53,3.7)]:
        for m0 in (-1,1):
            h=11 if y0<800 or y0>880 else 15
            path=[(s*x0,y0-h,.48),(s*x0+m0*rad*.73,y0,1.03),(s*(x0+.5),y0+h,.52)]
            placed('foot','Boot | inset','Champagne',stem,path,off=1.6,steps=5)
    for y0,x0 in [(781,49),(906,53)]:gem('foot','Boot | accent',s*x0,stem(s*x0,y0,2.6),y0,3.4,7.3)
    for ms in (-1,1):
        placed('foot','Boot | welt','Platinum',stem,[(s*(x+ms*w),t,r0) for x,t,w,r0 in [(50,820,13,.35),(51,852,11,.53),(52,896,10,.55),(52,927,11,.3)]],off=.4,steps=7,sign=-1)
flush()
# Cape and tails are rolled meshes. Follow the exact sampled edge, including the tucked underside.
def trimline(ob,nu,nv,col,along,side,offset):
    p=plate(ob).reshape((nv+1,2*nu+2,3))
    a=p[:,:nu+1,:];b=p[:,-1:-nu-2:-1,:]
    norm=(a-b)/np.maximum(1.e-7,np.linalg.norm(a-b,axis=-1)[:,:,None])
    full=(a+b)/2+norm*side*offset
    return full[:,col,:] if along else full[col,:,:]
cap=objectof('Cape | shoulder drape')
for sign in [1,-1]:
    for i in [1,50]:
        wire('cape','Mantle | corded edge','Platinum',trimline(cap,52,64,i,True,sign,1.23),.65,7,1)
    wire('cape','Mantle | lining','Shadow',trimline(cap,52,64,63,False,sign,1.4),.89,7,1)
    wire('cape','Mantle | seam','Beading',trimline(cap,52,64,61,False,sign,1.31),.53,7,1)
# Raised shoulder pin and a double row of links around the existing cap.
gem('cape','Aiguillette | crest',69,-20,180,7.5,10.8)
for j in (0,1):
    chain('cape','Mantle | braided links',[(70,-20,178),(86,-23,190+j*10),(107,-9,196+j*11),(113+j*3,15,200+j*11),(106+j*5,46,202+j*12),(85,57,199+j*11),(65,55,191+j*12)],37,.82)
for s in [-1,1]:
    tail=objectof('Coattail | split panel'+side(s))
    for sign in [1,-1]:
        wire('tails','Coattail | inner turn','Hem',trimline(tail,36,40,1,True,sign,1.31),.79,7,1)
        wire('tails','Coattail | satin piping','Beading',trimline(tail,36,40,35,True,sign,1.38),.56,7,1)
        wire('tails','Coattail | turned seam','Platinum',trimline(tail,36,40,40,False,sign,1.24),.66,7,1)
flush()

# Seat details in profile. The heart mount and keeper tips share the belt's actual depth.
for ob in meshes():
    n=ob.name
    if n.startswith(('Buckle |','Belt | keeper finials','Brooch |','Clasp | cravat','Jabot | double band')):
        p=plate(ob);x,d,t=p.T
        if n.startswith('Buckle'):d+=3.05
        elif n.startswith('Brooch'):d+=3.35
        elif n.startswith('Clasp'):d+=2.35
        elif n.startswith('Jabot'):d+=4.3
        else:
            d+=np.where(x> -12,3.2,1.52)
        assignpts(ob,p)
for s in [-1,1]:
    x=-13+s*18;t=411-4*s
    for j in [-1,1]:
        y=-74 if s<0 else -71.8
        wire('wear','Belt | post','Champagne',[(x+3*j,y-3,t+j*11),(x+j*2,y+2,t+j*8),(x,y+8,t+j*5)],1.7,n=8)
wire('wear','Brooch | post','Champagne',[(0,-41,185),(0,-37,184),(0,-34,183)],1.24,n=8)
wire('wear','Clasp | mount','Champagne',[(0,-27,163),(0,-21,162)],2.52,n=9)
flush()

# Cut satin creases follow the actual trouser mesh. Their vertex weights come from the same leg as the pants.
tr=hit('Trousers | shared saddle and knees')
for s in (-1,1):
    for sign in (-1,1):
        placed('core','Trousers | press','Platinum',tr,[(s*x,y,w) for x,y,w in [(34,501,.14),(37.4,535,.36),(40,590,.39),(43,640,.29),(43,651,.13)]],steps=15,off=.29,sign=sign)
    for path in [[(4,485,.12),(20,482,1.1),(36,476,.53),(57,464,.19)],[(5,481,.21),(20,472,.94),(33,469,.38)],[(3,491,.21),(19,498,.88),(24,508,.12)],[(29,650,.17),(42,663,.96),(59,663,.21)],[(30,675,.14),(42,681,.86),(52,679,.13)],[(26,697,.13),(43,692,.97),(55,683,.22)]]:
        placed('core','Trousers | fold edge','Shadow',tr,[(s*x,t,w) for x,t,w in path],steps=7,off=.4)
    # Front lace points and wrist ornament are attached to the arm, distinct from the hands.
    armSurface=hit('Gauntlet | rim'+side(s),'Sleeve | gathered elbow'+side(s),'Sleeve | deltoid'+side(s))
    for j in [-1,0,1]:
        x=s*(114+j*9)
        placed('wear','Bracer | lace','Beading',armSurface,[(x-4,385,.78),(x,376+j*1.7,1.56),(x+4,385,.86)],steps=7,off=1.05)
        placed('wear','Bracer | eyelet','Ink',armSurface,[(x-1,385,.17),(x,381+j*1.1,.74),(x+1,385,.3)],steps=5,off=1.42)
flush()

# Tone-on-tone relief in the lapels and the small central clasp at the belt crossing.
for s in [-1,1]:
    core=hit('Jacket | fitted ribcage')
    placed('wear','Jacket | waist seam','Thistle',core,[(s*1.9,301,.49),(s*2.2,334,.78),(s*2.2,378,.91),(s*1.5,402,.4)],off=.91,steps=8)
    placed('wear','Lapels | dress border','Ink',chest,[(s*x,t,w)for x,t,w in [(34,184,.42),(48,203,.67),(56,222,.57),(39,257,.64),(32,272,.4)]],off=1.29,steps=7)
for i in [-1,1]:
    wire('wear','Buckle | cross mount','Champagne',[(-6+2*i,-71,377,1.01),(-4+2*i,-72,386,1.34),(-1+2*i,-73,395,.81)],n=8)
wire('wear','Buckle | cross rim','Mirror',[(-10,-71,381),(-1,-72.5,379),(1,-72,387),(-8,-71,389)],1,n=8,steps=1,closed=True)
flush()

