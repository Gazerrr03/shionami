"""Rebuild selected hair sweeps on a copy. No change to the M colour atlas."""
import bpy,bmesh,sys,os,math,numpy as np,json,hashlib,collections,struct
from mathutils import Matrix,Vector
from pathlib import Path
from math import pi,cos,sin,tau,sqrt
root=Path(__file__).resolve().parent;os.chdir(root)
sc=bpy.context.scene;S=971.;F=120/524;D=120/509
args=sys.argv[sys.argv.index('--')+1:]

stage=args[0]
assert stage in 'QRSTUV'
assert bpy.app.background and Path(bpy.data.filepath).resolve()==root/'source/Silver-Portrait-P.blend'
assert hashlib.sha256(Path(bpy.data.filepath).read_bytes()).hexdigest()==next(l.split()[0] for l in Path('origin.txt').read_text().splitlines() if l.endswith('source/Silver-Portrait-P.blend'))
def run(name):exec(compile(Path(name+'.py').read_text(),name+'.py','exec'),globals())
def meshes():return [o for o in sc.objects if o.type=='MESH']
run('frozen');meta=json.load(open('source/build.json'))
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
def mid(t):return 1+4.35*ease((t-389)/114)+.68*gauss(t,492,19)-.44*gauss(t,531,12)
scale=np.array([S/F,S/D,-S/F]);offset=np.array([0.,250.,25+S/F])
def read(a):return array(a,'co')*scale+offset
def write(a,m):
    assert np.isfinite(m).all()
    a.foreach_set('co',np.ascontiguousarray((m-offset)/scale,dtype='f').ravel())
def solid(o,fn):
    m=o.data
    if m.shape_keys:
        for block in m.shape_keys.key_blocks:
            z=read(block.data);fn(z,block.name);write(block.data,z)
        write(m.vertices,read(m.shape_keys.key_blocks[0].data))
    else:
        z=read(m.vertices);fn(z,'Basis');write(m.vertices,z)
    m.update()
def srgb(l):return np.where(l<.0031308,12.92*l,1.055*np.maximum(l,0)**(1/2.4)-.055)*255.
def lin(c):
    x=np.clip(np.asarray(c)/255.,0,1)
    return np.where(x<=.04045,x/12.92,((x+.055)/1.055)**2.4)
def glaze(o,fn):
    pigment=o.data.color_attributes['Pigment'].data
    c=array(pigment,'color',4);col=srgb(c[:,:3].astype(float))
    def mix(amount,target):
        k=np.clip(amount,0,1)
        if np.ndim(k):k=k[:,None]
        col[:]=col*(1-k)+np.array(target)*k
    fn(col,mix,*read(o.data.vertices).T)
    assert np.isfinite(col).all()
    c[:,:3]=lin(col);pigment.foreach_set('color',c.ravel());o.data.update()
def inFace(o):return o.get('part')=='head'
def eye(n):return n.startswith(('Upper lid','Lower lid','Lash','Palpebral','Eye |','Iris |','Brow'))
def iris(n):return n.startswith(('Iris |','Eye | pin','Eye | bounce'))
src=['build.py','export.py','strand.py','frozen.py','lib.py','portable.py','core.js','physics.js','goal.md']
for step in 'QRSTUV':
    run(step);view.update();src.append(step+'.py')
    if step==stage:break
assert fingerprint(parts)==meta['hair']
sc.name='白银骑士 · '+stage;sc.render.filepath='//Silver-'+stage+'-'
obs=[o for o in view.objects if o.type=='MESH']
metaC=dict(stage=stage,keys=sum(bool(o.data.shape_keys) for o in obs),layers=dict(collections.Counter(o['part'] for o in obs)),hair=fingerprint(parts),head=fingerprint(),rig=len(rig.data.bones),total=len(obs))
Path('review/'+stage+'.json').write_text(json.dumps(metaC,ensure_ascii=False,indent=2))
if 'save' in args:
    for f in src+(['dynamics.js'] if stage=='V' else []):
        bpy.data.texts.new(stage+' · '+f).write(Path(f).read_text())
    bpy.data.texts.new('00 · '+stage+' 使用').write('叶瑄 · 白银骑士 '+stage+'。DRESS 视图层。基于 P 逐步细化，工序见本版本前缀的文本。实时转面、发丝轮廓、风动和交互通过网页预览。')
    bpy.context.preferences.filepaths.save_version=0
    view.objects.active=master
    bpy.ops.wm.save_as_mainfile(filepath=str(root/('review/Silver-'+stage+'.blend')),compress=True,relative_remap=False)
silver_tint=(1.,1.,1.,1.)
run('export')
