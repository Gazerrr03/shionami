"""Rebuild selected hair sweeps on a copy. No change to the M colour atlas."""
import bpy,bmesh,sys,os,math,numpy as np,json,hashlib,collections,struct
from mathutils import Matrix,Vector
from pathlib import Path
from math import pi,cos,sin,tau,sqrt
root=Path(__file__).resolve().parent;os.chdir(root)
sc=bpy.context.scene;S=971.;F=120/524;D=120/509
args=sys.argv[sys.argv.index('--')+1:]
stage='P'
assert bpy.app.background and Path(bpy.data.filepath).resolve()==root/'source/Silver-Portrait-O.blend'
assert hashlib.sha256(Path(bpy.data.filepath).read_bytes()).hexdigest()==next(l.split()[0] for l in Path('origin.txt').read_text().splitlines() if l.endswith('source/Silver-Portrait-O.blend'))
def run(name):exec(compile(Path(name+'.py').read_text(),name+'.py','exec'),globals())
def meshes():return [o for o in sc.objects if o.type=='MESH']
run('frozen');meta=json.load(open('source/build.json'))
view=next(v for v in sc.view_layers if v.name.startswith('DRESS'));bpy.context.window.view_layer=view
for v in sc.view_layers:v.use=v==view
rig=sc.objects['Silver | FK'];master=sc.objects['Eye | almond.L']
protected={'foot','hands','base','tails','cut','head','wear','cape','core'}
parts={'coif','bangs','flow'}
fixed=fingerprint(protected)
assert meta['protected']==fixed and meta['hair']==fingerprint(parts) and meta['head']==fingerprint()
run('lib')
layout=json.load(open('work/mesh.json'))
atlas=bpy.data.images['M · Silver strokes 4K']
assert atlas.packed_file and atlas.packed_file.data==Path('source/Silver-M.png').read_bytes()
arr=np.load('work/P.npz');origin=np.load('work/O.npz')
run('pigment');uvProof={}
hair=[];strips={};edited=[]
for k,o,n in fibres():
    me=o.data;strips[o.name]=n;hair.append(o)
    assert o.active_material.node_tree.nodes['Silk'].image==atlas
    if k in panels:uvProof[k]=fit_silk(k,me)
    if k not in arr:continue
    assert o.name==layout[k]['name'] and not me.has_custom_normals
    ref=array(me.vertices,'co');z=arr[k]
    assert z.shape==ref.shape and np.isfinite(z).all()
    scale=np.array([1.,-1.,-1.])*(F/S)
    delta=(z-origin[k])*scale
    dst=(ref+delta).astype('f')
    assert not np.any(~np.isfinite(dst))
    if me.shape_keys:
        for block in me.shape_keys.key_blocks:
            label=k+'.'+block.name
            x=dst if block.name=='Basis' else (dst+arr[label]*scale).astype('f')
            block.data.foreach_set('co',x.ravel())
    me.vertices.foreach_set('co',dst.ravel())
    me.update()
    edited.append(k)
assert len(hair)==86 and len(edited)>0
view.update()
assert fingerprint()==meta['head'] and fingerprint(protected)==meta['protected']
metaC={k:meta[k] for k in ['head','protected','layers','keys','palette','materials','locks']}
assert set(uvProof)==set(panels)
metaC.update(uvProof=uvProof,parent=meta['hair'],hair=fingerprint(parts),edited=edited,options=args)
Path('review/build.json').write_text(json.dumps(metaC,ensure_ascii=False,indent=2))
print('Verified O base and atlas. Remade',edited,flush=True)
sc.name='白银骑士 · P'
sc.render.filepath='//portrait-P-'
if 'save' in args:
    for f in ['pigment.py','panels.json','loft.py','rings.py','build.py','extract.py','lib.py','export.py','portable.py','frozen.py','strand.py','pearl.js','opal.js','core.js','physics.js','work/mesh.json']:
        bpy.data.texts.new('P · '+f).write(Path(f).read_text())
    bpy.data.texts.new('00 · P 使用').write("""叶瑄 · 白银骑士 P
双鬓减薄、俯视发根重排、八束银发重新分配 UV。沿用 O 的 4K 图集、脸部、眼部、衣装和骨架。DRESS 视图层中可独立检查刘海与鬓发。前缀 P 的脚本描述本轮几何工序。原有 YawPlus、YawMinus、Profile、TurnPlus 等形态键仍在。预览另有透眉、发丝轮廓和微风。""")
    bpy.context.preferences.filepaths.save_version=0
    view.objects.active=master
    bpy.ops.wm.save_as_mainfile(filepath=str(root/'review/Silver-Portrait-P.blend'),compress=True,relative_remap=False)
silver_tint=(1.,1.,1.,1.)
run('export')




