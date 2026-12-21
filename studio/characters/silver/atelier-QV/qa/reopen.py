import bpy,numpy as np,json,sys,hashlib,os
from pathlib import Path
root=Path.cwd()
exec(Path('frozen.py').read_text())
def meshes():return [o for o in sc.objects if o.type=='MESH']
out={}
for tag in 'QRSTUV':
    bpy.ops.wm.open_mainfile(filepath=str(root/f'review/Silver-{tag}.blend'),load_ui=False,use_scripts=False)
    sc=bpy.context.scene;view=next(v for v in sc.view_layers if v.name.startswith('DRESS'))
    bpy.context.window.view_layer=view
    rig=sc.objects['Silver | FK']
    m=json.load(open(f'review/{tag}.json'))
    assert fingerprint()==m['head']
    assert fingerprint({'coif','bangs','flow'})==json.load(open('source/build.json'))['hair']
    assert len(rig.data.bones)==22
    obs=[o for o in view.objects if o.type=='MESH']
    assert len(obs)==m['total']
    unbound=0;verts=0
    for o in obs:
        assert o.find_armature()==rig
        verts+=len(o.data.vertices)
        if o.name.startswith(('T ·','U ·')) or tag=='V':
            for p in o.data.vertices:
                if len(p.groups)>4 or abs(sum(x.weight for x in p.groups)-1.)>1e-5:unbound+=1
                assert all(o.vertex_groups[g.group].name in rig.data.bones for g in p.groups)
    assert not unbound
    out[tag]={'weightedVertices':verts,'meshes':len(obs),'bones':len(rig.data.bones),'packed':len([i for i in bpy.data.images if i.packed_file])}
    print(tag,out[tag],flush=True)
    if tag=='V':
        def verify(chans):
            for k,a in chans.items():rig[k]=float(a)
            rig.update_tag();view.update()
            dg=bpy.context.evaluated_depsgraph_get()
            for o in obs:
                if o['part']!='head' or not o.data.shape_keys:continue
                keys=o.data.shape_keys.evaluated_get(dg).key_blocks
                for k,a in chans.items():
                    if k in keys:assert abs(keys[k].value-a)<1e-4
                x=o.evaluated_get(dg);xyz=np.empty(len(x.data.vertices)*3,'f');x.data.vertices.foreach_get('co',xyz)
                assert np.isfinite(xyz).all()
        for i in np.linspace(0,1,5):
            for j in np.linspace(0,1,5):
                verify(dict(BlinkL=i,BlinkR=i,Smile=j,Concern=0,LookRight=(1-i)*j,LookLeft=0,LookUp=(1-i)*j,LookDown=0))
        verify(dict(BlinkL=0,BlinkR=0,Smile=0,Concern=.9,LookRight=0,LookLeft=.8,LookUp=0,LookDown=.6))
        verify({k:0 for k in ['BlinkL','BlinkR','Concern','Smile','LookRight','LookLeft','LookUp','LookDown']})
        out[tag]['driverTrials']=27
Path('review/readback.json').write_text(json.dumps(out,indent=2))

