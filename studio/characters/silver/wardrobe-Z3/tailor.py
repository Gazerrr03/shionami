"""Make a folded satin mantle in an independent V working copy."""
import bpy,bmesh,sys,os,math,numpy as np,json,hashlib,collections,struct
from mathutils import Matrix,Vector
from pathlib import Path
from math import pi,cos,sin,tau,sqrt
root=Path(__file__).resolve().parent;os.chdir(root)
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

src=['tailor.py','needle.py','placket.py','tresses.py','cinch.py','finish_layers.py','export.py','core.js','physics.js','cloth.js']
baseline=fingerprint({'head','cape','bangs','coif','foot','hands'})
run('needle')
run('placket')
run('cinch')
run('tresses')
run('finish_layers')
flush()
view.update()
assert baseline==fingerprint({'head','cape','bangs','coif','foot','hands'})
obs=[o for o in view.objects if o.type=='MESH']
metaC=dict(stage=stage,keys=sum(bool(o.data.shape_keys) for o in obs),layers=dict(collections.Counter(o['part'] for o in obs)),hair=fingerprint(parts),head=fingerprint(),rig=len(rig.data.bones),total=len(obs),cape=fingerprint({'cape'}),components=dict(collections.Counter(o.get("unit","other")for o in obs)))
assert metaC['head']==meta['head'] and metaC['cape']==meta['cape']
Path('review/Z3.json').write_text(json.dumps(metaC,ensure_ascii=False,indent=2))
print(metaC,flush=True)
sc.name='白银骑士 · Z3';sc.render.filepath='//Silver-Z3-'
for f in src:bpy.data.texts.new(stage+' · '+f).write(Path(f).read_text())
bpy.context.preferences.filepaths.save_version=0
bpy.ops.object.select_all(action='DESELECT');view.objects.active=rig
bpy.ops.wm.save_as_mainfile(filepath=str(root/'review/Silver-Z3-static.blend'),compress=True,relative_remap=False)
if not 'fast' in args:
    silver_tint=(1.,1.,1.,1.)
    run('export')
