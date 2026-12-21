"""Make a folded satin mantle in an independent V working copy."""
import bpy,bmesh,sys,os,math,numpy as np,json,hashlib,collections,struct
from mathutils import Matrix,Vector
from pathlib import Path
from math import pi,cos,sin,tau,sqrt
root=Path(__file__).resolve().parent.parent;os.chdir(root)
sc=bpy.context.scene;S=971.;F=120/524;D=120/509
args=sys.argv[sys.argv.index('--')+1:]

stage='Z3'
assert bpy.app.background and Path(bpy.data.filepath).resolve()==root/'review/Silver-Z1.blend'
assert hashlib.sha256(Path(bpy.data.filepath).read_bytes()).hexdigest()==next(l.split()[0] for l in Path('origin.txt').read_text().splitlines() if l.endswith('review/Silver-Z1.blend'))
def run(name):exec(compile(Path(name+'.py').read_text(),name+'.py','exec'),globals())
def meshes():return [o for o in sc.objects if o.type=='MESH']
run('frozen');meta=json.load(open('review/Z1.json'))
view=next(v for v in sc.view_layers if v.name.startswith('DRESS'));bpy.context.window.view_layer=view
for v in sc.view_layers:v.use=v==view
rig=sc.objects['Silver | FK'];master=sc.objects['Eye | almond.L']
parts={'coif','bangs','flow'}
assert meta['hair']==fingerprint(parts) and meta['head']==fingerprint()
run('lib')
hair=[];strips={}
for k,o,n in fibres():
    hair.append(o);strips[o.name]=n
def ease(x):
    a=np.clip(x,0.,1.);return a*a*(3.-2.*a)
def gauss(x,c,r):return np.exp(-((x-c)/r)**2)
def srgb(l):return np.where(l<.0031308,12.92*l,1.055*np.maximum(l,0)**(1/2.4)-.055)*255.
def lin(c):
    x=np.clip(np.asarray(c)/255.,0,1)
    return np.where(x<=.04045,x/12.92,((x+.055)/1.055)**2.4)
run("trim")

src=['tailor.py','needle.py','placket.py','tresses.py','cinch.py','export.py','core.js','physics.js','cloth.js']
baseline=fingerprint({'head','cape','bangs','coif','foot','hands'})
run('needle')

for s in [-1,1]:
    nam=[core,"Jacket | side panel"+signames(s),"Sleeve | deltoid"+signames(s),"Collar | midnight satin","Jabot | ruffle 0","Jabot | ruffle 1"]
    for x,t in ([(32,150),(35,160),(38,165),(43,173),(53,181),(62,193),(70,200),(78,206),(86,215),(95,230),(101,240)] if s<0 else [(32,145),(35,150),(36,160),(36,170),(35,180),(35,190),(34,200),(32,210),(30,220),(29,230),(27,240),(26,260),(25,280),(27,310),(38,345),(53,365)]):
        print(s*x,t,[round(deepAt(n,s*x,t,0))for n in nam])
