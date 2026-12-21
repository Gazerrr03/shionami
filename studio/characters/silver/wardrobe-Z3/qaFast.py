"""Make a folded satin mantle in an independent V working copy."""
import bpy,bmesh,sys,os,math,numpy as np,json,hashlib,collections,struct
from mathutils import Matrix,Vector
from pathlib import Path
from math import pi,cos,sin,tau,sqrt
root=Path(__file__).resolve().parent;os.chdir(root)
sc=bpy.context.scene;S=971.;F=120/524;D=120/509
args=sys.argv[sys.argv.index('--')+1:]

stage=args[0]
assert stage in ('X','Draft','Cut','Fit')
assert bpy.app.background and Path(bpy.data.filepath).resolve()==root/'review/Silver-V.blend'
assert hashlib.sha256(Path(bpy.data.filepath).read_bytes()).hexdigest()==next(l.split()[0] for l in Path('origin.txt').read_text().splitlines() if l.endswith('review/Silver-V.blend'))
def run(name):exec(compile(Path(name+'.py').read_text(),name+'.py','exec'),globals())
def meshes():return [o for o in sc.objects if o.type=='MESH']
run('frozen');meta=json.load(open('review/V.json'))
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
src=['build.py','export.py','strand.py','frozen.py','lib.py','portable.py','core.js','physics.js','goal.md','trim.py','pattern.py','mantle.py','satin.py']
oldCape=[o for o in meshes() if o['part']=='cape']
owned=oldCape[0].users_collection[0]
protect={o['part'] for o in meshes() if o.get('part')!='cape'}
proof=fingerprint(protect)
for o in oldCape:bpy.data.objects.remove(o,do_unlink=True)
view.update()
run('pattern')
selvedge=facing=cool=gleam=filigree=cabochon=ombre=drapeMat=bpy.data.materials['B · Mantle satin']
exec('def braid'+Path('satin.py').read_text().split('def braid')[1].split('drapeMat=')[0])
run('mantle')
view.update()
assert fingerprint(protect)==proof
assert meta['hair']==fingerprint(parts) and meta['head']==fingerprint()
obs=[o for o in view.objects if o.type=='MESH']
added=[o for o in obs if o['part']=='cape']
ntris=sum(sum(len(p.vertices)-2 for p in o.data.polygons) for o in added)
metaC=dict(stage=stage,keys=sum(bool(o.data.shape_keys) for o in obs),layers=dict(collections.Counter(o['part'] for o in obs)),hair=fingerprint(parts),head=fingerprint(),rig=len(rig.data.bones),total=len(obs),other=proof,cape=fingerprint({'cape'}),capeTriangles=ntris,capeVertices=sum(len(o.data.vertices)for o in added))
exec(Path('qa/contact.py').read_text().replace("tag=Path(bpy.data.filepath).stem.split('-')[-1]","tag='Fast'"))
