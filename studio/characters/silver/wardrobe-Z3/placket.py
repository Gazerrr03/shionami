"""Dress fabrics use separate fitted surfaces; the top and underside share a bound perimeter."""
def slab(key,mat,a,b,base=None):
    # A fine bevel along the sewn sides, joining the face and backing.
    mid=(a+b)*.5
    return sweep(key,mat,np.concatenate((a,mid[:,-1:],b[:,::-1],mid[:,:1]),axis=1),base=base)
def fair(q,n=2):
    p=q.copy()
    for j in range(n):p[1:-1]=.25*(p[:-2]+p[2:])+.5*p[1:-1]
    return p
# Hide the trouser waistband inside the coat and meet both at the diagonal seam.
def tuck(x,d,t):
    a=ease((t+.218*x-383)/29)
    d+=(1.-a)*ease((-d-20)/25)*6.9
    x*=1-.043*(1.-a)
    d+=5.87*gauss(x,-53,15)*gauss(t,431,22)*ease((-d-10)/30)
    t+=np.maximum(405.-.22*x-t,0)*.76
tailor(pants,tuck)
def fitcoat(x,d,t):
    f=ease((t+.215*x-408)/19)
    x*=1-f*.082
    d+=f*ease((-d-18)/31)*5.3
    # Taper the section that plunges into the sleeve.
    x*=1-gauss(t,211,54)*ease((abs(x)-47)/26)*.043
tailor(core,fitcoat)
clearcache()
unit='panel'
for s in [-1,1]:
    name="Jacket | side panel"+signames(s)
    o=cloth(name);a=points(name).reshape(35,40,3)
    x,d,t=a.transpose(2,0,1)
    # Roll the skirt in at the belt instead of leaving a rigid projecting tab.
    d+=gauss(t+.226*x,410,40)*2.55
    x*=1.-gauss(t+.226*x,411,35)*.012
    write(o,a)
    clearcache()
    mesh=a[:,39:19:-1] if s<0 else a[:,:20]
    def panel(v,u,off):
        j=np.clip(np.asarray(v),0,33.999);k=np.clip(np.asarray(u),0,18.99)
        r=j.astype(int);c=k.astype(int);y=(j-r)[...,None];f=(k-c)[...,None]
        p=(1.-y)*((1.-f)*mesh[r,c]+f*mesh[r,c+1])+y*((1.-f)*mesh[r+1,c]+f*mesh[r+1,c+1])
        p[...,1]-=off
        return p
    anchor=name
    v=np.linspace(.23,33.7,132)
    q=panel(v,.12,0)
    # Cream rolled inner edge, shaded seat and piping.
    line('Inner piping'+signames(s),lilac,q+[0,-.42,0],.58)
    line('Satin lip'+signames(s),bone,panel(v,.47,.64),.37)
    unit='lapel'
    flush()
    # Turned upper lapel, doubled gold braid. A deliberate opening stops before the pin.
    y=np.linspace(0.,1.,85)
    v=curve([.32,2.65,5.65,8.4,11.,13.6],y)
    edge=curve([1.2,5.75,9.15,7.2,4.2,.47],y)
    u=np.linspace(0,1,10)
    lift=1.32+np.sin(u*pi)*1.0+.26*u
    piece=panel(v[:,None],.24+u[None,:]*edge[:,None],lift)
    slab('Turned lapel'+signames(s),white,piece,piece+[0,.82,0])
    for off,dz,w,mat in [(.25,.82,.88,slate),(.04,1.94,.82,gold),(-.42,2.25,.315,gleam),(-.85,2.35,.26,lilac)]:
        p=panel(v,np.maximum(.18,.24+edge+off),dz)
        line('Lapel cord'+signames(s)+str(off),mat,fair(p),w)
    # Blue satin reveals in the cut-away section. Both ends taper at the seam.
    y=np.linspace(0,1,99);v=12.95+12.22*y
    edge=.48+6.5*np.sin(pi*y)**.73
    u=np.linspace(0,1,11)
    piece=panel(v[:,None],.18+u*edge[:,None],1.3+1.28*np.sin(pi*u))
    slab('Iris turn'+signames(s),sky,piece,piece+[0,.88,0])
    line('Iris fall'+signames(s),deep,piece[:,-1]+[0,-.12,0],.71)
    line('Iris welt'+signames(s),bone,piece[:,1]+[0,-.21,0],.67)
    line('Iris inside light'+signames(s),frost,piece[:,2]+[0,-.19,0],.28)
    # Narrow, spaced couching on the darts.
    u=curve([10.1,11.8,11.5,10,8.8,8.9],np.linspace(0,1,152))
    p=fair(panel(np.linspace(11.6,26.6,len(u)),u,.5))
    line('Dart shadow'+signames(s),lilac,p,.36)
    for i in range(4,len(p)-4,5):
        line('Backstitch'+signames(s),bone,p[i:i+3]+[s*.46,-.23,0],.165,6)
    flush()
    # Shoulder braid follows the top surface, including the change of direction at the sleeve.
    if s<0:
        unit='epaulet'
        ss=np.linspace(0,1,85)
        # An unbroken shoulder board follows the shoulder slope. Turn in
        # the tips beneath both bindings and hold them with embossed pins.
        X=curve([-35,-48,-61,-73,-83,-91,-94.8],ss)
        D=curve([-13.5,-11.4,-9.1,-6.6,-3.2,1.6,7.6],ss)
        T=curve([165.4,167.7,170.4,173.15,176.15,177.64,178.72],ss)
        tangent=np.column_stack((np.gradient(X),np.gradient(D)))
        tangent/=np.linalg.norm(tangent,axis=1,keepdims=True)
        width=3.46-.74*np.cos(tau*ss)
        def rail(u,down):
            q=width*u
            return np.stack((X-tangent[:,1]*q,D+tangent[:,0]*q,T+q*.21+down),axis=1)
        # Tapered soft underpad. The top board is suspended on this strip,
        # and the lower perimeter is projected down to the garment.
        def land(xx,dd):
            hits=[clothBvh(n).ray_cast(Vector([xx,dd,119]),Vector([0,0,1]),111)[0] for n in [name,core,'Sleeve | deltoid.R']]
            return min((v.z for v in hits if v is not None),default=190.)
        ribs=np.linspace(-.92,.92,8)
        pad=np.stack([rail(u,1.06)for u in ribs],axis=1)
        pad[:,:,0]+=.25
        under=pad.copy()
        for i,q in enumerate(under):
            for j,p in enumerate(q):
                floor=min(land(p[0]+x,p[1]+d)for x,d in ((0,0),(-.68,0),(.68,0),(0,.68),(0,-.68)))
                p[2]=max(p[2]+.18,min(floor-.37,p[2]+3.4-2.75*ease((i-58)/25)))
        for j in range(under.shape[1]):under[:,j,2]=np.minimum(under[:,j,2],fair(under[:,j,2],10))
        slab('Shoulder pad',lilac,pad,under)
        line('Epaulet footing',slate,(.2*pad[:,-1]+.8*under[:,-1]),.23)
        arrays=[rail(u,w)for u,w in [(-.99,1.22),(-1,.46),(-.8,.11),(0,-.28),(.88,.03),(1,.58),(.97,1.25),(0,1.37)]]
        sweep('Shoulder board',white,np.stack(arrays,axis=1))
        for z in [-1,1]:
            line('Shoulder seat',warm,rail(z,.68),.72,10)
            line('Shoulder gold',gold,rail(z,.17),.88,12)
            line('Shoulder glint',gleam,rail(z*.89,-.48),.23,7)
            line('Shoulder groove',slate,rail(z*.53,-.22),.2,8)
        line('Turned tip',gold,np.array([rail(r,.27)[-1]for r in np.linspace(-1,1,10)]),.98,10)
        for i in (4,67,79):
            point=rail(0,-.53)[i]
            bead('Shoulder stud',warm,point,[1.67,1.67,.95])
            bead('Shoulder dome',gold,point+[0,0,-.57],[1.48,1.48,.82])
        flush()
# The medal cage and pins all conform to the same outer fitted surface.
for o in meshes():
    if o.get('unit')!='badge':continue
    a=points(o.name);x,d,t=a.T
    s=1 if x.mean()>0 else -1
    local='Jacket | side panel'+signames(s)
    # Rigid settings remain flat across their facets.
    if 'pendant' in o.name or 'watch loop' in o.name:d-=4.1
    elif 'cords' in o.name:d-=17.4
    else:d-=8.4
    write(o,a)
# Raise ribbons cleanly over the waistcoat. Keep their narrow edge bindings together.
for o in meshes():
    if o.name.startswith('Cravat | ribbon') or '/ Cravat | ribbon' in o.name:
        def offset(x,d,t):d-=(4.3+ease((t-304)/58)*3.95+3.15*gauss(t,287,37))*ease((t-233)/21)
        tailor(o.name,offset)
    if 'Jacket | waist seam' in o.name:o["unit"]='panel'
clearcache()

