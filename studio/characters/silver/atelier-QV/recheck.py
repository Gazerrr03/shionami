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
"""V. Independent expression channels in object space. The runtime mixes them with angular keys."""
controls=['BlinkL','BlinkR','Smile','Concern','LookLeft','LookRight','LookUp','LookDown']
for ent in controls:
    rig[ent]=0.
    rig.id_properties_ui(ent).update(min=0.,max=1.,default=0.,description='Silver V / '+ent)
def channel(ob,key,p):
    if ob.data.shape_keys is None:ob.shape_key_add(name='Basis',from_mix=False)
    block=ob.shape_key_add(name=key,from_mix=False)
    write(block.data,p)
    driver=block.driver_add('value').driver;driver.type='SUM'
    var=driver.variables.new();var.type='SINGLE_PROP'
    var.name='strength';var.targets[0].id_type='OBJECT';var.targets[0].id=rig;var.targets[0].data_path='["'+key+'"]'
for ob in meshes():
    if not inFace(ob):continue
    n=ob.name;P=read(ob.data.vertices)
    x,d,t=P.T; a=abs(x-mid(t));sg=1 if n.endswith('.L') else -1
    if n.startswith(('Lip','Head')):
        u=a/33.
        local=gauss(t,473.,14)*gauss(a,23.,27)*(1-ease((d-140.)/27))
        if n.startswith('Lip'):local=np.ones_like(t)
        c=P.copy()
        c[:,0]+=2.28*np.tanh((x-mid(t))/15)*local
        c[:,2]+=local*(1.23-6.3*ease((u-.06)/1.05))
        c[:,1]-=local*(.54*gauss(a,26,12)+(.92 if n.startswith('Lip') else 0))
        channel(ob,'Smile',c)
        c=P.copy()
        c[:,2]+=local*(2.6*ease(u)-.45);c[:,1]-=local*(.42 if n.startswith('Lip') else 0.)
        channel(ob,'Concern',c)
        continue
    if not eye(n):continue
    u=np.clip((a-36.)/78.,0.,1.2)
    if n.startswith('Brow'):
        for key in ['Smile','Concern']:
            c=P.copy()
            c[:,2]+=(-2.35*gauss(a,78,42) if key=='Smile' else (-5.9*gauss(a,37,32)+2.8*gauss(a,96,34)))
            if key=='Concern':c[:,0]-=sg*1.65*gauss(a,37,29)
            channel(ob,key,c)
        continue
    # The shut eyelid follows a shallow arc round the orbital surface.
    shut=342.0+(1.91 if sg<0 else 0.)-7.2*u+8.14*4*u*(1-u)
    c=P.copy()
    if n.startswith('Upper'):
        av=P.reshape(61,18,3).mean(1)
        dt=t-np.repeat(av[:,2],18)
        c[:,2]=shut+.62*dt
        c[:,1]-=.68
    elif n.startswith('Lower'):
        c[:,2]=shut+.83+.15*(t-shut);c[:,1]+=.23
    elif n.startswith('Palpebral'):
        c[:,2]=.6*t+.4*(shut-6.)
    elif n.startswith('Lash'):
        low='silk' in n
        c[:,2]=shut+(.3 if low else .69)*(t-(348 if low else 324))+.42
    else:
        # Thin the inner eye behind the moving lid. No cap or specular point protrudes at closure.
        c[:,2]=shut+.016*(t-shut)
        c[:,1]+=1.32;c[:,0]-=sg*.59
    channel(ob,'Blink'+n[-1],c)
    if n.startswith(('Lower','Lash | silk','Eye | almond','Iris')):
        c=P.copy(); c[:,2]-=1.96*gauss(a,86,32)*ease((t-338)/13)
        channel(ob,'Smile',c)
    if iris(n):
        for key,du,dv in [('LookLeft',-6.55,0),('LookRight',6.55,0),('LookUp',0,-3.48),('LookDown',0,3.48)]:
            c=P.copy()
            # Drift along corneal curvature. Vertical expansion attenuates near the lids.
            high=ease((t-333)/9);low=1.-ease((t-340)/10)
            c[:,0]+=du*(.85+.15*low)
            c[:,1]+=sg*du*(.33+.004*(a-72))-.71*abs(du)/6.55
            c[:,2]+=dv*(low if dv>0 else .32+.68*high)-.42*abs(du)/6.55*ease((t-342)/7)
            channel(ob,key,c)
for ob in meshes():
    if inFace(ob) and ob.data.shape_keys:
        a=ob.data.shape_keys
        if a.animation_data:
            for f in a.animation_data.drivers:
                if any(n in f.data_path for n in controls):f.driver.expression='strength';f.driver.type='AVERAGE'
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(root/'work/eval.blend'),relative_remap=False)
bpy.ops.wm.open_mainfile(filepath=str(root/'work/eval.blend'),load_ui=False,use_scripts=False)
sc=bpy.context.scene;view=bpy.context.view_layer;rig=sc.objects['Silver | FK'];master=sc.objects['Eye | almond.L']
rig['Performance']='BlinkL/R, Smile, Concern, LookLeft/Right/Up/Down. Ranges 0–1. Blink overrides look in preview.'
view.update()
for name in controls:
    rig[name]=1.;rig.update_tag();sc.frame_set(sc.frame_current);view.update()
    dg=bpy.context.evaluated_depsgraph_get()
    v=[o.data.shape_keys.evaluated_get(dg).key_blocks[name].value for o in meshes() if inFace(o) and o.data.shape_keys and name in o.data.shape_keys.key_blocks]
    if name=='BlinkL':
        data=master.data.shape_keys
        print('State',sc.frame_current,rig.path_resolve('["BlinkL"]'),rig.evaluated_get(dg).get("BlinkL"),data.key_blocks[name].value,data.evaluated_get(dg).key_blocks[name].value)
        for k in data.animation_data.drivers:
            print(k.data_path,k.is_valid,k.driver.type,k.mute,k.driver.is_valid,[(a.targets[0].id,a.targets[0].data_path) for a in k.driver.variables],k.evaluate(1))
        for o in meshes():
            if o.get("part")=='head' and o.data.shape_keys:o.data.shape_keys.update_tag()
        view.update()
        print('post',data.key_blocks[name].value,data.evaluated_get(dg).key_blocks[name].value)
        break
