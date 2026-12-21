"""A hollow cinch lofted around the dressed silhouette of waist, flaps and tails.
All clasps and keepers use this same inclined belt coordinate system."""
from mathutils.geometry import convex_hull_2d
anchor=pants
slant=.222
def hullProfile(y,outer=True):
    names=[core,pants]
    if outer:names+=['Jacket | side panel.R','Jacket | side panel.L','Coattail | split panel.L','Coattail | split panel.R']
    cloud=[]
    for n in names:
        a=points(n);xx,d,t=a.T;z=t+slant*xx
        edges=array(cloth(n).data.edges,'vertices',2,'i');i,j=edges.T
        k=(z[i]>y)!=(z[j]>y);i=i[k];j=j[k]
        p=a[i]+(a[j]-a[i])*((y-z[i])/(z[j]-z[i]))[:,None]
        cloud.extend(p[:,:2])
    origin=[0.,-19.]
    q=np.array(cloud)-origin
    h=q[convex_hull_2d([Vector(x)for x in q])]
    v=np.roll(h,-1,axis=0)-h
    normals=np.c_[v[:,1],-v[:,0]]
    normals/=np.sum(normals*h,axis=1)[:,None]
    return normals
def profile(levels,safety,outer):
    theta=np.linspace(-pi,pi,256,endpoint=False);r=np.stack((np.sin(theta),-np.cos(theta)),axis=1)
    mag=np.array([1./(r@hullProfile(y,outer).T).max(axis=1)for y in levels])
    for k in range(13):mag=(np.roll(mag,1,axis=1)+np.roll(mag,-1,axis=1)+mag*2)*.25
    return mag+safety
wide=profile([398,404,410,416,423,427],3.1,True)
thin=profile([377,383,389],2.2,False)
def trace(a,h,off=0,narrow=False):
    a,h,off=np.broadcast_arrays(a,h,off)
    width=thin if narrow else wide
    value=383 if narrow else 411.
    u=np.clip((h+6)/6 if narrow else (h+13)/6.,.001,len(width)-1.001)
    j=u.astype(int);u=u-j
    t=(a/pi+1)*128%256;k=t.astype(int)%256;v=t-np.floor(t);l=(k+1)%256
    radii=(1-u)*(width[j,k]*(1-v)+width[j,l]*v)+u*(width[j+1,k]*(1-v)+width[j+1,l]*v)
    # A quiet, slightly fuller front plane beneath the keeper feet.
    R=radii+off+(.0 if narrow else 2.62*gauss(a,-1.819,.293))
    x=np.sin(a)*R;d=-19-np.cos(a)*R
    return np.stack([x,d,value+h-slant*x],axis=-1)
def fr(x,h,off=0,narrow=False):
    x,h,off=np.broadcast_arrays(x,h,off);lo=x*0-1.29;hi=lo+2.58
    for i in range(15):
        a=(lo+hi)*.5;p=trace(a,h,off,narrow)[...,0];lo=np.where(p<x,a,lo);hi=np.where(p>=x,a,hi)
    return trace((lo+hi)/2,h,off,narrow)
def belt(narrow):
    global unit
    unit='harness' if narrow else 'belt'
    tag='Shoulder strap' if narrow else 'Waist belt'
    w=3.1 if narrow else 10.9
    a=np.linspace(-1.006,1.006,95) if narrow else np.linspace(-pi,pi,224,endpoint=False)
    cross=np.array([[-w,.22],[-w+.12,.01],[-w+.58,-.22],[-w*.52,-.26],[0,-.26],[w*.52,-.26],[w-.58,-.22],[w-.12,.01],[w,.22],[w,.98],[w-.22,1.36],[w-.7,1.56],[w*.65,1.59],[0,1.75],[-w*.65,1.59],[-w+.7,1.56],[-w+.22,1.36],[-w,.98]])
    sweep(tag,white,trace(a[:,None],cross[:,0],cross[:,1],narrow),not narrow)
    for sign in (-1,1):
        edge=sign*(w-.26)
        line(tag+' binding',slate,trace(a,edge,1.31,narrow),.31 if narrow else .4,9,not narrow)
        line(tag+' rim',bone,trace(a,sign*(w-.76),1.67,narrow),.18 if narrow else .24,9,not narrow)
        if narrow:continue
        line(tag+' punch',lilac,trace(a,sign*(w-1.61),1.62),.21,7,True)
        for aa in np.linspace(-pi,pi,131,endpoint=False):
            line(tag+' stitches',bone,trace(np.linspace(aa,aa+.025,3),sign*(w-1.61),1.84),.19,6)
    flush()
belt(False);belt(True)
# Narrow oblique hanger rising out of the waistcoat and buckled to the top belt.
unit='harness'
y=np.linspace(348,400.1,62);x=-6.+.383*(y-383)+2.8*ease((376-y)/27)
q=fr(x,y-383,0,True)
q[:,1]=np.interp(y,[331,346,359,370,377,384,395,401],[-54,-57,-59.5,-61.8,-64,-65.3,-67,-68.4])
q[:,2]=y-slant*x
p=np.array([q+[u,d,-.04*u]for u,d in [(-2.7,0),(-2.55,-.7),(0,-.92),(2.55,-.7),(2.7,0),(2.54,.5),(-2.54,.5)]]).transpose(1,0,2)
sweep('Suspension band',white,p)
for s in [-1,1]:
    line('Suspension roll',slate,q+[s*2.63,-.49,0],.35)
for sx in [-1,1]:
    cap=trace(np.linspace(sx*.97,sx*1.015,6)[:,None],[ -3.85,-3.65,-3,.0,3,3.65,3.85,3.85,-3.85],[.2,1.9,2.35,2.4,2.35,1.9,.2,-.45,-.45],True)
    sweep('Tab ferrule',gold,cap)
def sqLoop(cx,h,rx,ry,dz,narrow=False):
    pts=np.linspace(0,tau,64,endpoint=False);c=np.cos(pts);s=np.sin(pts)
    x=cx+rx*np.sign(c)*abs(c)**.38+.21*ry*np.sign(s)*abs(s)**.38
    z=h+ry*np.sign(s)*abs(s)**.38
    return fr(x,z,dz,narrow)
line('Cross buckle',warm,sqLoop(-6,0,5.22,4.35,4.5,True),1.09,12,True)
line('Cross buckle bevel',gold,sqLoop(-6,0,5.22,4.35,4.96,True),.89,12,True)
line('Cross buckle gleam',gleam,sqLoop(-6,0,4.74,3.94,5.72,True),.28,9,True)
line('Tine',gold,fr(np.linspace(-10.1,-5.1,12),-.4,5.35,True),.49)
flush()
# The two gold keeper bars curve over the belt face. Each has a flared
# foot, stepped crown, dark edge and a narrow specular strip on the bevel.
unit='metal'
for num,center in enumerate([-31.7,4.15]):
    y=np.linspace(-12.15,12.15,45);c=center+.249*y
    r=1.96+1.26*gauss(abs(y),10.57,1.3)+.78*(y/12)**2
    z=np.linspace(0,tau,18,endpoint=False)[None,:]
    x=c[:,None]+r[:,None]*np.sin(z)
    a=fr(x,y[:,None],3.05+1.22*np.cos(z)+.5*np.cos(y[:,None]*pi/23))
    sweep('Keeper '+str(num+1),gold,a)
    line('Keeper shadow',warm,fr(c+r*.94,y,3.3),.29)
    line('Keeper light',gleam,fr(c-r*.56,y,4.45+.5*np.cos(y*pi/23)),.225)
    for h in [-1,1]:
        cy=h*10.26;cx=center+cy*.25
        co=fr(cx,cy,3.24)
        bead('Keeper crown',gold,co,[3.64,1.97,1.65],18)
        bead('Keeper rivet',warm,co+[0,-1.99,.02],[.93,.39,.95],12)
        bead('Keeper pin',gleam,co+[-.11,-2.21,-.12],[.58,.26,.56],12)
flush()
# Enamel in a raised heart-shaped bezel. A separate back plate supports it.
angle=np.linspace(0,tau,80,endpoint=False)
xx=6.44*np.sin(angle)**3
yy=-.389*(13*np.cos(angle)-5*np.cos(2*angle)-2*np.cos(3*angle)-np.cos(4*angle))-.84
def heart(scale,lift):
    return fr(-13+scale*(xx-.218*yy),scale*yy,lift)
sweep('Heart bezel',gold,[heart(k,h)for k,h in [(.88,1.87),(1.045,1.98),(1.07,2.37),(1.055,2.86),(.97,3.16),(.89,3.13)]])
sweep('Vermilion inlay',enamel,[heart(k,h)for k,h in [(.88,3.11),(.91,3.34),(.82,3.68),(.51,4.02),(.22,4.13),(.1,4.16)]])
line('Heart wire',gleam,heart(1.00,3.12),.17,8,True)
line('Reflected light',orange,heart(.73,3.94)[62:74],.24)
bead('Pearl glint',bone,heart(.68,4.05)[66],[.48,.22,.72],10)
flush()
# Sculpted horizontal sword catch over the tassel foot. The shank
# follows the belt curvature all the way to the outer side of the hip.
u=np.linspace(0,1,60)
x=-71.4+26.5*u
radius=curve([1.3,5.4,3.7,2.28,2.0,2.,2.24,2.4,2.0,4.26,1.03],u)
th=np.linspace(0,tau,16,endpoint=False)[None,:]
pos=fr(x[:,None],1.8+np.sin(th)*radius[:,None],4.7+np.cos(th)*radius[:,None]*.55)
sweep('Tassel clasp',gold,pos)
line('Clasp light',gleam,fr(x,1.8-radius*.51,4.7+radius*.52),.31)
for c in [-65.,-62.,-50.]:
    p=fr(c,1.8+np.sin(th.ravel())*3.,4.72+np.cos(th.ravel())*1.86)
    line('Clasp milled ring',warm,p,.38,9,True)
    line('Clasp bevel',gleam,p+[.42,-.18,0],.35,8,True)
flush()
# The red streamers have rolled hems and a fluted transverse section.
unit='tassels'
for k,(cx,width,dx,end) in enumerate([(-63,4.0,-3.9,495.),(-55.1,3.41,1.1,505.)]):
    h=np.linspace(0,1,60)[:,None];u=np.linspace(-1,1,19)
    point=fr(cx,4.,4.5)
    X=cx+dx*ease(h)+np.sin(h*2.4*pi)*1.0+u*width*(.73+.27*ease(h*5))
    T=point[2]-.75+(end-point[2])*h-2*u+.68*np.sin(4*u)
    D=point[1]*(1-ease(h*3.4))+(-80.2-1.4*k-1.38*np.sin(h*pi*1.3))*ease(h*3.4)
    D=D+.83*np.cos((u+.26*h+k*.4)*pi*2)+.71*u*u
    face=np.stack([X,D,T],axis=-1)
    slab('Silk streamer '+str(k),red,face,face+[0,1.42,0])
    line('Tassel narrow roll',garnet,face[:,0],.32,7)
    line('Coral selvedge',orange,face[:,-2]+[0,-.18,0],.28,7)
    line('Silk gleam',orange,face[:,6]+[0,-.11,0],.18,6)
    for j in range(4):
        segment=face[-1,2+j*4];endp=segment+[.12*j,.16,1.22+1.29*sin(j*2.8+k)]
        line('Thread ends',red,[segment,endp],.245,7)
flush()
unit='chain'
# Link the two hips with a belted side mount and articulated chain.
# End rings are centred on their rivets; the strands are sampled by arc length.
for o in list(meshes()):
    if o.name.startswith('Belt | articulated chain'):discard(o)
    elif o.get('unit')=='chain':
        a=points(o.name);a[:,1]-=6.9;write(o,a)
def chain(tag,waypoints):
    p=curve(waypoints,np.linspace(0,1,240))
    arc=np.r_[0.,np.cumsum(np.linalg.norm(np.diff(p,axis=0),axis=1))]
    length=arc[-1];n=int(np.round(length/4.42))
    station=np.linspace(0,length,n+1)
    center=np.stack([np.interp(station,arc,col) for col in p.T],axis=1)
    tangents=np.gradient(center,axis=0)
    tangents/=np.linalg.norm(tangents,axis=1,keepdims=True)
    ang=np.linspace(0,tau,20,endpoint=False)
    for i,(origin,j) in enumerate(zip(center,tangents)):
        normal=np.cross(j,[0,-1,0]);normal/=np.linalg.norm(normal)
        k=normal*cos(.62*(-1)**i)+np.cross(j,normal)*sin(.62*(-1)**i)
        xyz=origin+np.cos(ang[:,None])*j*(length/n*.69)+np.sin(ang[:,None])*k*1.67
        line(tag+' links',slate if i%2 else ink,xyz,.49,7,True)
        line(tag+' glint',frost,xyz[2:9]+[0,-.42,0],.15,6)
def knot(cx):
    center=fr(cx,7.4,3.1)
    bead('Side anchor',gold,center,[2.32,1.61,2.58])
    bead('Anchor cap',warm,center+[0,-1.31,0],[1.07,.65,1.28])
    a=np.linspace(0,tau,28,endpoint=False)
    p=center+[.2,-1.,3.32]
    line('Suspension ring',gold,p+np.c_[2.74*np.cos(a),-.9*np.cos(a),3.25*np.sin(a)],.72,9,True)
    return (p+[0,0,3.21]).tolist()
def medallion(cx,z):
    bead('Drop clasp',gold,[cx,-81.,z],[2.06,1.37,2.28])
    bead('Violet stud',amethyst,[cx,-82.,z],[1.08,.76,1.23])
u=knot(54.);v=knot(62.);medallion(41,458)
chain('Watch chain',[u,[53,-76,429],[51,-79,444],[41,-82,458]])
chain('Hip chain',[v,[68,-69,429],[71,-70,453],[67,-72,476],[55,-78,492],[41,-81,497]])
medallion(42.,496)
flush()

