"""Small metric construction kit shared by the game and Cycles.

Z up, X east, Y inland. Fronts face local -Y. Points are metres, angles radians.
A faceted mesh stores a single copy of the corners of each face. A library entry is
independent of the world position, so Blender and Three can both share its geometry.
"""
from __future__ import annotations

from collections import defaultdict
from contextlib import contextmanager
from functools import lru_cache
from math import ceil, atan2, cos, floor, hypot, pi, sin, sqrt, tau
from pathlib import Path
from random import Random
import json
import struct
import zlib

import numpy as np

SRC = Path(__file__).resolve().parent
ROOT = SRC.parents[1]
WORK = ROOT / '.work/kaze'
DATA = WORK / 'engine'
ART = SRC / 'art'

# Tile indices coincide with the 4x4 material atlas. Higher indices select special shaders.
PLAIN, LIME, PLANK, ROAD, SLATE, STONE, BOARD, BRICK, TILE, DIRT, SAND, BRUSH, TATAMI, METAL, GRASS, ROCK = range(16)
PRINT, LIGHT, GLASS, WATER, LITPRINT, LEAF, GLINT, SCREEN, FOAM, MIRROR, CRYSTAL = range(16, 27)
REPEAT = (3, 4.8, 2.5, 6, 3.3, 3.8, 3.25, 2.4, 3.6, 6, 7, 6, 1.82, 3.6, 4, 4.6)
VERT = np.dtype([('p','<f4',3), ('uv','<f4',2), ('c','u1',4)])
EPS = .00001
TAU = tau


def seed(*fields):
    return zlib.crc32('|'.join(map(str, fields)).encode('utf8'))


def rng(*fields):
    return Random(seed(*fields))


def clamp(v, lo=0., hi=1.):
    return min(hi, max(lo, v))


def lerp(a, b, t):
    return a + (b-a)*t


def along(p, q, t):
    return tuple(lerp(a,b,t) for a,b in zip(p,q))


def vadd(p, q):
    return tuple(a+b for a,b in zip(p,q))


def vsub(p, q):
    return tuple(a-b for a,b in zip(p,q))


def cross(p,q):
    a,b,c = p
    x,y,z = q
    return (b*z-c*y,c*x-a*z,a*y-b*x)


def unit(t):
    l = max(1e-9,sqrt(sum(v*v for v in t)))
    return tuple(v/l for v in t)


def rotpt(p, angle, offset=(0,0,0), scale=(1,1,1)):
    x,y,z=p
    x,y,z=x*scale[0],y*scale[1],z*scale[2]
    c,s=cos(angle),sin(angle)
    return (offset[0]+x*c-y*s, offset[1]+x*s+y*c, offset[2]+z)


def frame(a, b):
    return atan2(b[1]-a[1], b[0]-a[0])


@lru_cache(maxsize=8192)
def pigment(color):
    if isinstance(color, tuple):
        if len(color)==2:
            return (*pigment(color[0])[:3],color[1])
        return color if len(color)==4 else (*color,0)
    if isinstance(color, str):
        return (*bytes.fromhex(color.lstrip('#')),0)
    raise ValueError(color)


def shade(color, value):
    x,y,z,kind=pigment(color)
    return (int(clamp(x*value,0,255)),int(clamp(y*value,0,255)),int(clamp(z*value,0,255)),kind)


def blend(a,b,t):
    ca=pigment(a)
    return (*[int(clamp(lerp(x,y,t),0,255)) for x,y in zip(ca[:3],pigment(b))],ca[3])


def ink(color, kind):
    return (*pigment(color)[:3],kind)


def steps(start,end,max_step):
    n=max(1,ceil(abs(end-start)/max_step))
    return [lerp(start,end,i/n) for i in range(n+1)]


def pairs(seq):
    return zip(seq,seq[1:])


def circle(n, offset=0.):
    return [(cos(tau*i/n+offset),sin(tau*i/n+offset)) for i in range(n)]


@lru_cache(maxsize=16)
def sphere_shape(level):
    t=(1+sqrt(5))/2
    verts=[unit(p) for p in ((-1,t,0),(1,t,0),(-1,-t,0),(1,-t,0),(0,-1,t),(0,1,t),(0,-1,-t),(0,1,-t),(t,0,-1),(t,0,1),(-t,0,-1),(-t,0,1))]
    faces=[(0,11,5),(0,5,1),(0,1,7),(0,7,10),(0,10,11),(1,5,9),(5,11,4),(11,10,2),(10,7,6),(7,1,8),(3,9,4),(3,4,2),(3,2,6),(3,6,8),(3,8,9),(4,9,5),(2,4,11),(6,2,10),(8,6,7),(9,8,1)]
    for _ in range(level):
        cache={}
        def mid(a,b):
            k=tuple(sorted([a,b]))
            if k not in cache:
                cache[k]=len(verts)
                verts.append(unit(vadd(verts[a],verts[b])))
            return cache[k]
        new=[]
        for a,b,c in faces:
            ab,bc,ca=mid(a,b),mid(b,c),mid(c,a)
            new.extend(((a,ab,ca),(ab,b,bc),(ca,bc,c),(ab,bc,ca)))
        faces=new
    return verts,faces


class Mesh:
    """A construction layer. Geometry and navigation primitives use the same frame."""
    def __init__(self):
        self.verts=[]
        self.tris=[]
        self.nav=[]
        self.origin=(0.,0.,0.)
        self.yaw=0.
        self.C=1.
        self.S=0.
        self.local=False

    @contextmanager
    def at(self, p=(0,0,0), yaw=0):
        old=(self.origin,self.yaw,self.C,self.S,self.local)
        self.origin=self.pt(p)
        self.yaw+=yaw
        self.C,self.S=cos(self.yaw),sin(self.yaw)
        self.local=True
        try:
            yield self
        finally:
            self.origin,self.yaw,self.C,self.S,self.local=old

    def pt(self,p):
        if not self.local:
            return p
        x,y,z=p
        ox,oy,oz=self.origin
        return (ox+x*self.C-y*self.S, oy+x*self.S+y*self.C,oz+z)

    def face(self, points, mat, uv=None, colors=None):
        points=list(points)
        n=len(points)
        if n<3:
            return
        c=pigment(mat)
        if uv is None:
            code=c[3]
            if 0 < code < 16:
                scale=REPEAT[code]
                normal=cross(vsub(points[1],points[0]),vsub(points[-1],points[0]))
                axis=max(range(3),key=lambda i:abs(normal[i]))
                a,b=((1,2),(0,2),(0,1))[axis]
                uv=[(p[a]/scale,p[b]/scale) for p in points]
            else:
                uv=[(0.,0.)]*n
        base=len(self.verts)
        if self.local:
            points=[self.pt(p) for p in points]
        if colors is not None:
            self.verts.extend((p,t,pigment(k)) for p,t,k in zip(points,uv,colors))
        else:
            self.verts.extend((p,t,c) for p,t in zip(points,uv))
        if len(self.verts)-base!=n:
            raise ValueError('inconsistent face corner attributes')
        self.tris.extend((base, base+i,base+i+1) for i in range(1,n-1))

    def surface(self, ring, bottom=None, kind=1):
        # A convex quad may be inclined. kind 1 walkable, 0 blocking volume.
        ps=[self.pt(p) for p in ring]
        self.nav.append([kind, float(bottom+self.origin[2]) if bottom is not None else min(p[2] for p in ps)-.09, *[v for p in ps for v in p]])

    def block(self,p,size,walk=False):
        x,y,z=p
        a,b,h=[v*.5 for v in size]
        self.surface([(x-a,y-b,z+h),(x+a,y-b,z+h),(x+a,y+b,z+h),(x-a,y+b,z+h)],z-h,int(walk))

    def box(self,p,size,mat,nav=None,top=None,*,sides=True,bottom=True):
        x,y,z=p
        a,b,h=[v*.5 for v in size]
        if min(a,b,h)<1e-6:
            return
        ring=[(x-a,y-b),(x+a,y-b),(x+a,y+b),(x-a,y+b)]
        low=[(*q,z-h) for q in ring]
        high=[(*q,z+h) for q in ring]
        if sides:
            for i in range(4):
                self.face((low[i-1],low[i],high[i],high[i-1]),mat)
        if top is not False:
            self.face(high,mat if top is None else top)
        if bottom:
            self.face(low[::-1],mat)
        if nav is not None:
            self.surface(high,z-h,int(nav))

    def slab(self, ring, thick, mat, side=None, nav=None, bottom=True):
        lower=[(x,y,z-thick) for x,y,z in ring]
        self.face(ring,mat)
        if bottom:
            self.face(lower[::-1],side or mat)
        for i,p in enumerate(ring):
            self.face((lower[i-1],lower[i],p,ring[i-1]),side or mat)
        if nav is not None:
            self.surface(ring,min(p[2] for p in lower),int(nav))

    def beam(self,a,b,w,h,mat):
        # Oriented rectangular timber, w in plan and h in the normal direction.
        if sum((i-j)**2 for i,j in zip(a,b))<1.e-12:
            return
        axis=unit(vsub(b,a))
        r=unit((axis[1],-axis[0],0)) if abs(axis[2])<.999999 else (1,0,0)
        s=cross(axis,r)
        def ring(p):
            return [tuple(q+f*w*x*.5+g*h*y*.5 for q,x,y in zip(p,r,s)) for f,g in ((-1,-1),(1,-1),(1,1),(-1,1))]
        lo,hi=ring(a),ring(b)
        self.face(lo[::-1],mat)
        self.face(hi,mat)
        for i in range(4):
            self.face([lo[i-1],lo[i],hi[i],hi[i-1]],mat)

    def rod(self,a,b,r,mat,n=7,r2=None,caps=True):
        if r2 is None:
            r2=r
        delta=vsub(b,a)
        if sum(x*x for x in delta)<1e-10:
            return
        axis=unit(delta)
        side=unit(cross(axis,(0,0,1) if abs(axis[2])<.98 else (0,1,0)))
        up=cross(axis,side)
        vec=[(x*side[0]+y*up[0],x*side[1]+y*up[1],x*side[2]+y*up[2]) for x,y in circle(n)]
        lo=[(a[0]+x*r,a[1]+y*r,a[2]+z*r) for x,y,z in vec]
        hi=[(b[0]+x*r2,b[1]+y*r2,b[2]+z*r2) for x,y,z in vec]
        if caps:
            self.face(lo[::-1],mat)
            if r2>0:
                self.face(hi,mat)
        for i in range(n):
            if r2==0:
                self.face((lo[i-1],lo[i],b),mat)
            else:
                self.face((lo[i-1],lo[i],hi[i],hi[i-1]),mat)

    def post(self,x,y,z,h,r,mat,n=8,r2=None):
        self.rod((x,y,z),(x,y,z+h),r,mat,n,r2)

    def line(self,points,r,mat,n=5):
        for a,b in zip(points,points[1:]):
            self.rod(a,b,r,mat,n,caps=False)

    def loop(self,p,r,t,mat,n=16,axis='z',sides=5):
        # Joined sections. Uncapped straight cylinders leave distracting black
        # wedges in a bicycle rim or in the glaze around a bowl.
        x,y,z=p
        def point(a,b,h):
            if axis=='x':return (x+h,y+a,z+b)
            if axis=='y':return (x+a,y-h,z+b)
            return (x+a,y+b,z+h)
        profiles=circle(sides)
        bands=[[point(a*(r+t*k),b*(r+t*k),t*h) for k,h in profiles] for a,b in circle(n)]
        for i,row in enumerate(bands):
            prev=bands[i-1]
            for j in range(sides):
                self.face([prev[j-1],row[j-1],row[j],prev[j]],mat)

    def ell(self,p,radii,mat,level=1,noise=0.,r=None,axis=None):
        shape,faces=sphere_shape(level)
        x,y,z=p
        a,b,c=radii
        if noise:
            r=r or rng(p)
            shape=[tuple(q*f for q in v) for v in shape for f in [r.uniform(1-noise,1+noise)]]
        if axis is None:
            vs=[(x+a*i,y+b*j,z+c*k) for i,j,k in shape]
        else:
            V=unit(axis)
            U=unit(cross((0,0,1) if abs(V[2])<.98 else (0,1,0),V))
            W=cross(V,U)
            vs=[tuple(t+a*i*u+b*j*w+c*k*v for t,u,w,v in zip(p,U,W,V)) for i,j,k in shape]
        for i,j,k in faces:
            self.face((vs[i],vs[j],vs[k]),mat)

    def embed(self,other,p=(0,0,0),yaw=0,s=(1,1,1)):
        n=len(self.verts)
        with self.at(p,yaw):
            self.verts.extend((self.pt((x*s[0],y*s[1],z*s[2])),uv,c) for (x,y,z),uv,c in other.verts)
            self.tris.extend((a+n,b+n,c+n) for a,b,c in other.tris)
            for kind,bottom,*pos in other.nav:
                ring=[(x*s[0],y*s[1],z*s[2]) for x,y,z in zip(pos[0::3],pos[1::3],pos[2::3])]
                self.surface(ring,bottom*s[2],kind)

    def arrays(self):
        return np.array(self.verts,dtype=VERT), np.asarray(self.tris,dtype='<u4').reshape(-1,3)


def occlude(verts, indices, radius=2.2, samples=10):
    """Bake soft contact tones in the kit, shared by both renderers."""
    from embreex.rtcore_scene import EmbreeScene
    from embreex.mesh_construction import TriangleMesh
    if not len(indices):
        return
    pos=verts['p'].copy()
    tri=pos[indices]
    norm=np.cross(tri[:,1]-tri[:,0],tri[:,2]-tri[:,0])
    norm/=np.maximum(1e-9,np.linalg.norm(norm,axis=1,keepdims=True))
    face=np.empty(len(pos), dtype='i')
    face[indices.ravel()]=np.repeat(np.arange(len(norm)),3)
    N=norm[face]
    scene=EmbreeScene()
    mesh=TriangleMesh(scene, pos, indices.astype('i'))
    a=np.cross(N, np.where(np.abs(N[:,2:])>.91,np.array([[0,1,0]],dtype='f'),np.array([[0,0,1]],dtype='f')))
    a/=np.maximum(1.e-8,np.linalg.norm(a,axis=1,keepdims=True))
    b=np.cross(N,a)
    origins=pos*.93+tri.mean(axis=1)[face]*.07+N*.015
    count=np.zeros(len(pos),dtype='f')
    for j in range(samples):
        z=sqrt((j+.5)/samples)
        w=sqrt(1-z*z)
        d=N*z+a*(w*cos(2.39996*j))+b*(w*sin(2.39996*j))
        hits=scene.run(origins,d,query='DISTANCE')
        count+=np.maximum(0, 1.-hits/radius)
    dark=1.-.49*count/samples
    # Let a small amount of reflected sky blue remain in the occluded areas.
    dark[verts['c'][:,3]==LIGHT]=1.
    verts['c'][:,:3]=np.clip(verts['c'][:,:3]*(1.-(1.-dark[:,None])*[1.07,.98,.83]),0,255)


def json_dump(path, obj):
    with open(path,'w',encoding='utf8') as out:
        json.dump(obj,out,ensure_ascii=False,separators=(',',':'),allow_nan=False)


def rnd(seq,digits=4):
    return [round(float(n),digits) for n in seq]


class World:
    def __init__(self,out=DATA):
        out.mkdir(parents=True, exist_ok=True)
        self.dir=out
        self.meshes={}
        self.records=[]
        self.colliders={}
        self.houses=[]
        self.views=[]
        self.lights=[]
        self.interiors=[]
        self.rides=[]
        self.neighbours=[]
        self.actors=[]
        self.routes={}
        self.people=[]
        self.precincts=[]
        self.files={}
        self.stats=defaultdict(int)

    def has(self,key):
        return key in self.meshes

    def add(self,key,mesh,collection='town',ao=False):
        if key in self.meshes:
            raise KeyError(key)
        if not mesh.tris:
            return
        v,t=mesh.arrays()
        if not np.isfinite(v['p']).all() or not np.isfinite(v['uv']).all() or t.max()>=len(v):
            raise ValueError(key)
        if ao:
            occlude(v,t, samples=12 if ao is True else int(ao))
        if collection not in self.files:
            self.files[collection]=(self.dir/(collection+'.kz')).open('wb')
        stream=self.files[collection]
        loc=stream.tell()
        stream.write(v.tobytes())
        stream.write(t.tobytes())
        bounds=rnd([*v['p'].min(axis=0),*v['p'].max(axis=0)],3)
        self.meshes[key]=[collection,loc,len(v),len(t),bounds]
        if mesh.nav:
            self.colliders[key]=[rnd(n) for n in mesh.nav]
        self.stats['parts']+=1
        self.stats['unique_triangles']+=len(t)

    def place(self,key,p=(0,0,0),yaw=0,s=1.,layer='shell',zone='',actor=''):
        if key not in self.meshes:
            raise KeyError(key)
        if isinstance(s,(int,float)):
            s=(s,)*3
        self.records.append([key,*rnd(p),round(yaw,6),*rnd(s),layer,zone,actor])
        self.stats['instances']+=1
        self.stats['triangles']+=self.meshes[key][3]

    def put(self,key,mesh,layer='shell',zone='',bundle='town',ao=False,p=(0,0,0),yaw=0,s=1,actor=''):
        if not mesh.tris:
            return
        self.add(key,mesh,bundle,ao)
        self.place(key,p,yaw,s,layer,zone,actor)

    def view(self,tag,name,pos,target):
        self.views.append(dict(id=tag,label=name,position=rnd([pos[0],pos[2],-pos[1]]),target=rnd([target[0],target[2],-target[1]])))

    def light(self,pos,color='ff9644',power=78,size=.55):
        self.lights.append([*rnd(pos),color,power,size])

    def finish(self):
        for f in self.files.values():
            f.close()
        json_dump(self.dir/'navigation.json',self.colliders)
        json_dump(self.dir/'world.json',dict(version=1,meshes=self.meshes,instances=self.records,houses=self.houses,
            precincts=self.precincts,lights=self.lights,interiors=self.interiors,views=self.views,routes=self.routes,actors=self.actors,rides=self.rides,neighbours=self.neighbours,stats=self.stats))
        print('KAZEMACHI',dict(self.stats),len(self.houses),'sites',len(self.lights),'lights',flush=True)
