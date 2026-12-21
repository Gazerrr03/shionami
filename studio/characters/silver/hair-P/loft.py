"""P: edit the O ring rails in model space. x = horizontal, d = forward, z = down.
Measurements are expressed in the 520 x 620 orthographic study frame.
Keep O's ring order, end caps, UVs and rig. Deform each key by the same field."""
from rings import *
from scipy.interpolate import CubicSpline
out={}
def step(x,a,b):
    u=np.clip((x-a)/(b-a),0.,1.)
    return u*u*(3.-2.*u)
def prof(x,table):
    rows=np.array(table,float)
    return CubicSpline(rows[:,0],rows[:,1:],bc_type='natural')(np.clip(x,rows[0,0],rows[-1,0]))
def deform(k,fn):
    p=data[k].copy();r=m[k]['rings'];n=m[k]['n']
    row=np.r_[np.repeat(np.arange(r),n),0,r-1]
    def apply(p):
        c=p[:-2].reshape(r,n,3).mean(axis=1)
        return fn(p.copy(),c[row],row)
    v=out[k]=apply(p)
    for key in m[k]['keys']:
        if key!='Basis':
            name=k+'.'+key
            out[name]=apply(p+data[name])-v
    print(k, np.abs(v-p).max(axis=0).round(2))
def bank(k,table):
    # Depth, width and height of a section are independent controls.
    def fn(p,c,r):
        dt,dx,dz,depth,breadth=prof(r,table).T
        p[:,1]+=dt+(p[:,1]-c[:,1])*(depth-1.)
        p[:,0]+=dx+(p[:,0]-c[:,0])*(breadth-1.)
        p[:,2]+=dz
        return p
    deform(k,fn)
def arc(k,table):
    def fn(p,c,r):
        p+=prof(r,table)
        return p
    deform(k,fn)
# Keep the leading rail in contact with 03. Take volume off the return rail.
bank('05',[(0,0,0,0,1,1),(10,0,0,0,1,1),(18,3,0,0,.94,1),(27,9,0,0,.83,1),
 (36,9,0,0,.79,.99),(41,6,0,0,.77,.98),(47,3,0,0,.68,.97),(54,1,0,0,.73,.98),
 (63,0,0,0,.97,1),(72,0,0,0,1,1)])
bank('18',[(0,0,0,0,1,1),(12,0,0,0,1,1),(22,0,0,0,.96,.98),(30,2,0,0,.92,.94),
 (36,7,0,0,.76,.88),(43,9,-1,-1,.68,.82),(49,4,-1,-2,.81,.89),(56,0,0,-1,1,1)])
arc('j00',[(0,0,0,0),(9,0,0,0),(20,0,-2,0),(30,0,-3,0),(38,0,-4,0),(50,0,-1,0),(56,0,0,0)])
arc('j04',[(0,0,0,0),(15,0,-2,0),(27,0,-3,0),(38,-1,1,0),(50,0,2,0),(56,0,0,0)])
# Narrow the opposite side behind the fine lock. Keep 20 over the undercap.
bank('20',[(0,0,0,0,1,1),(14,0,0,0,1,1),(21,0,0,0,.96,1),(28,0,0,0,.98,1),
 (36,0,0,0,.97,1),(44,-1,0,0,.96,1),(50,0,0,0,.95,1),(56,0,0,0,1,1)])
bank('06',[(0,0,0,0,1,1),(14,0,0,0,1,1),(23,3,0,0,.94,1),(32,4,0,0,.91,1),
 (40,1,0,0,.90,1),(49,0,0,0,.94,1),(58,0,0,0,1,1),(64,0,0,0,1,1)])
bank('10',[(0,0,0,0,1,1),(15,-4,0,0,1.04,1),(22,-6,0,0,1.01,1),(32,0,0,0,.94,1),(43,2,0,0,.91,1),(56,0,0,0,1,1)])

arc('34.R',[(0,0,0,0),(11,0,0,0),(16,4,0,0),(20,7,3,0),(24,5,5,0),(29,1,2,0),(34,0,0,0)])
# Extend the flyaway upwards in a shallow arc. Leave its tip and lower rail fixed.
p=out['10']
d=p[:,1]
z=p[:,2]
p[:,0]-=prof(z,[(40,0),(55,9),(71,20),(87,19),(106,14),(132,7),(158,3),(180,0),(212,0)])[:,0]*(.48+.67*step(d,-38,23))
p=out['20']
p[:,0]+=prof(p[:,2],[(35,0),(52,2),(76,5),(100,4),(132,3),(164,0),(196,0)])[:,0]*step(p[:,1],-58,23)
# The rear sections share one dome and nine slightly overlapping arc intervals.
# None of the strips changes the original height ordering of its rings.
def crown(k,left,right,offset,thickness):
    def patch(p,c,t):
        z=c[:,2]
        a=np.arange(len(p))%m[k]['n']*(np.pi*2/m[k]['n'])
        u=-np.cos(a);v=np.sin(a)
        u[-2:]=0;v[-2:]=0
        rx,rd=prof(z,[(32,21,34),(36,41,55),(44,71,92),(55,99,132),(72,123,163),
            (92,140,189),(116,158,211),(145,174,227),(175,185,234),(210,195,239),(266,196,235)]).T
        r0=step(t,-2,4)
        angle=(left+right)*.5+(right-left)*.5*r0*u
        angle+=3.8*step(z,131,38)-1.8*step(z,115,183)
        phi=np.deg2rad(angle)
        e=(offset+thickness*v*r0)*step(t,-4,7)
        x=259+(rx+e)*np.sin(phi)
        d=-(rd+e)*np.cos(phi)
        w=step(z,208,105)
        if k in ('i38','i39'):
            w*=step(z,108,49)*(.25 if k=='i38' else .24)
        if k in ('i15','i16'):
            w*=step(z,176,93)
        p[:,0]+=(x-p[:,0])*w
        p[:,1]+=(d-p[:,1])*w
        return p
    deform(k,patch)
for strand in [('i10',-14,9,2,12),('i11',4,28,1,10),('i12',-30,-10,1,9),
    ('i13',22,46,0,11),('i14',-49,-25,2,11),('i15',38,55,1,9),('i16',-56,-40,1,9),
    ('i38',53,76,0,11),('i39',-77,-55,0,10)]:
    crown(*strand)
for k in ('32.L','32.R'):
    arc(k,[(0,0,0,6),(3,0,4,11),(6,0,4,10),(9,0,3,8),(13,0,1,4),(18,0,0,0)])
bank('11',[(0,0,0,0,1,1),(5,1,0,0,.99,1),(10,0,0,0,.97,1),(16,2,0,0,.94,1),(21,3,0,0,.95,1),(27,2,0,0,.97,1),(32,0,0,0,1,1)])

# Put the inner return just below the fan at its base.
# Transport the final ring along its centreline so its narrow tip cannot turn inside out.
arc('33.L',[(0,0,0,7),(3,0,2,8),(6,0,4,7),(10,0,1,4),(15,0,0,0)])
q=get('33.L',out)
q[-1]=q[-1].mean(axis=0)+.26*(q[-2]-q[-2].mean(axis=0))
# O's under-sweep is locked. Keep the entire contact rail and adjacent arc
# on 05, while taking mass from its far wall. Use the same continuous falloff
# on the existing turn keys. Retain the reduction at the 90 degree profile.
k='05'
r=m[k]['rings'];n=m[k]['n']
u=np.r_[np.tile(.5+.5*np.cos(2*np.pi*np.arange(n)/n),r),.5,.5]
w=step(u,.27,.71)*.75
w=1.-(1.-w)*step(data[k][:,2],398,341)
delta=out[k]-data[k]
out[k]=data[k]+delta*w[:,None]
for suffix in ['YawPlus','YawMinus']:
    q=k+'.'+suffix
    out[q]=data[q]+(out[q]-data[q])*w[:,None]
q=k+'.Profile'
out[q]+=delta*(1.-w[:,None])

# Continue the hidden inner rail of the temple fold behind 05 for grazing views.
k='18'
r=m[k]['rings'];n=m[k]['n']
u=np.r_[np.tile(.5-.5*np.cos(2*np.pi*np.arange(n)/n),r),.5,.5]
v=out[k]
b=prof(v[:,2],[(48,0),(102,0),(138,4),(175,10),(207,14.5),(249,15.5),(280,13.5),(311,9),(350,3),(395,0),(426,0)])[:,0]
w=b*step(u,.17,.92)
v[:,1]+=w
v[:,0]-=.21*w

np.savez('work/P.npz',**out)

