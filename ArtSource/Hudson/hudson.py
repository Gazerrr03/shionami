"""Hudson。建模坐标用厘米，截面沿路径构造，统一离线编译成 UE 与 Blender 资产。"""
from math import pi, cos, sin, sqrt
from pathlib import Path
import re
HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
OUT = HERE / "Review"  # 未通过审核，隔离在美术开发目录
TEMP = ROOT / "Saved/Temp/Hudson"
TRIMS = ("limestone","carved","iron","bronze","wood","black","copper","fabric",
         "red","yellow","green","shadow","bark","leaf","leafgold","evergreen")
TILES = ("brick","stone")
MATS = TILES + TRIMS + ("glass","glow")


def unit(v):
    n=sqrt(sum(x*x for x in v))
    if n < 1e-8: raise ValueError("零长度轴")
    return tuple(x/n for x in v)


def cross(a,b):
    return (a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0])


def sides(n,count=2):
    return [tuple(range(n-1,-1,-1))]+[(j*n+i,j*n+(i+1)%n,(j+1)*n+(i+1)%n,(j+1)*n+i)
            for j in range(count-1) for i in range(n)]+[tuple(range(n*(count-1),n*count))]


class Part:
    """可复用的单件。一个几何壳保留一个表面角色与真实倒角半径。"""
    def __init__(self,key,title,pack,width,kind='bay',height=360,**meta):
        assert re.fullmatch(r"[a-z][a-z0-9_]+",key),key
        self.key,self.title,self.pack=key,title,pack
        self.width,self.kind,self.height=width,kind,height
        self.meta=meta
        self.shells=[]

    def mesh(self,mat,verts,faces,bevel=0,smooth=False):
        assert mat in MATS,(self.key,mat)
        v=[tuple(map(float,pt)) for pt in verts]
        f=[tuple(map(int,face)) for face in faces]
        if not v or not f: raise ValueError(self.key)
        self.shells.append((mat,v,f,float(bevel),bool(smooth)))
        return self

    def box(self,mat,lo,hi,bevel=0.25):
        x,y,z=lo
        X,Y,Z=hi
        return self.extrude(mat,[(x,y),(X,y),(X,Y),(x,Y)],z,Z,bevel,'Z')

    def extrude(self,mat,points,y0,y1,bevel=0.15,axis='Y'):
        pts=list(points)
        if pts[-1]==pts[0]: pts.pop()
        assert len(pts)>=3 and abs(y1-y0)>1e-6,(self.key,y0,y1)
        v=[]
        for d in (y0,y1):
            for a,b in pts:
                pt=[a,b]
                pt.insert('XYZ'.index(axis.upper()),d)
                v.append(pt)
        return self.mesh(mat,v,sides(len(pts)),bevel)

    def lathe(self,mat,x,y,rz,segments=24,bevel=0):
        profile=list(rz)
        verts=[]; rings=[]; faces=[]
        for r,z in profile:
            ring=[]
            for i in range(segments if r>1e-7 else 1):
                a=2*pi*i/segments
                ring.append(len(verts))
                verts.append((x+r*cos(a),y+r*sin(a),z))
            rings.append(ring)
        if len(rings[0])>1: faces.append(tuple(reversed(rings[0])))
        for a,b in zip(rings,rings[1:]):
            for i in range(segments):
                faces.append(tuple(dict.fromkeys([a[i%len(a)],a[(i+1)%len(a)],b[(i+1)%len(b)],b[i%len(b)]])))
        if len(rings[-1])>1: faces.append(tuple(rings[-1]))
        return self.mesh(mat,verts,faces,bevel,True)

    def rod(self,mat,a,b,r,n=12,bevel=0.1):
        t=unit([y-x for x,y in zip(a,b)])
        u=unit(cross(t,(0,0,1) if abs(t[2])<.94 else (1,0,0)))
        v=cross(t,u)
        vs=[]
        for p in (a,b):
            for i in range(n):
                az=2*pi*i/n
                vs.append(tuple(p[j]+r*(u[j]*cos(az)+v[j]*sin(az)) for j in range(3)))
        return self.mesh(mat,vs,sides(n),bevel,n>7)
