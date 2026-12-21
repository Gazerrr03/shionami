"""Portrait F. All distances in the two original head sheet coordinates, not screen UVs."""
import bpy,bmesh,sys,os,math,numpy as np,json,hashlib,collections,struct
from mathutils import Matrix,Vector
from pathlib import Path
from math import pi,cos,sin,tau,sqrt
root=Path(__file__).resolve().parent.parent;os.chdir(root)
sc=bpy.context.scene;S=971.;F=120/524;D=120/509
args=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
stage=args[0] if args else 'F'
assert bpy.app.background and Path(bpy.data.filepath).resolve()==root/'review/Silver-Portrait-F.blend'

def run(name):exec(compile(Path(name+'.py').read_text(),name+'.py','exec'),globals())
def meshes():return [o for o in sc.objects if o.type=='MESH']
run('frozen');meta=json.load(open('source/build.json'))
assert meta['head']==fingerprint()
view=next(v for v in sc.view_layers if v.name.startswith('DRESS'));bpy.context.window.view_layer=view
for v in sc.view_layers:v.use=v==view
rig=sc.objects['Silver | FK'];master=sc.objects['Eye | almond.L']
protected={'foot','hands','base','tails','cut','head','wear','cape','core'}
fixed=fingerprint(protected)
def ease(x):
    a=np.clip(x,0.,1.);return a*a*(3.-2.*a)
def gauss(x,c,r):return np.exp(-((x-c)/r)**2)
def mid(t):return 1+4.35*ease((t-389)/114)+.68*gauss(t,492,19)-.44*gauss(t,531,12)
def read(a):
    p=np.zeros((len(a),3),'f');a.foreach_get('co',p.ravel())
    return p*np.array([S/F,S/D,-S/F])+np.array([0,250,25+(985-14)/F])
hairParts={'coif','flow','bangs'}
hair=[o for o in meshes() if o['part'] in hairParts]
def layout(ob):
    me=ob.data;uv=me.uv_layers.active
    if not uv:return None
    count=len(me.vertices)
    i=np.empty(len(me.loops),np.int32)
    me.loops.foreach_get('vertex_index',i)
    a=np.empty((len(i),2),'f');uv.uv.foreach_get('vector',a.ravel())
    tex=np.zeros((count,2),'f');tex[i]=a
    n=int(np.nonzero(tex[:-2,1]>tex[0,1]+.00003)[0][0])
    assert (count-2)%n==0 and n%2==0,(ob.name,n)
    return n,tex

for o in hair:
 if o.name.startswith(('08 · 03','08 · 05','08 · 18','08 · 09')):
    n=layout(o)[0]
    b=o.data.shape_keys
    arr=read(b.key_blocks['YawPlus'].data if b else o.data.vertices)
    x,d,y=arr.T
    d=(d-250)*524/509
    u=.866*x+.5*d
    depth=.5*x-.866*d
    xy=np.stack([223.5+.996*(.9975*u-.06976*(y-25)),21.5+.996*(.06976*u+.9975*(y-25)),depth],-1)[:-2].reshape(-1,n,3)
    print(o.name)
    for height in range(55,340,15):
        sel=xy[:,:,1]
        a,ix=np.nonzero((sel[:-1]<=height)&(sel[1:]>=height))
        if len(ix)==0:continue
        t=((height-sel[a,ix])/(sel[a+1,ix]-sel[a,ix]))[:,None]
        r=xy[a,ix]*(1-t)+xy[a+1,ix]*t
        l=r[r[:,0].argmin()];h=r[r[:,0].argmax()]
        print(height,'min',round(l[0]),round(l[2]),'max',round(h[0]),round(h[2]),'depth',round(r[:,2].max()))

