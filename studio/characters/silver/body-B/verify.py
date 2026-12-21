import bpy,bmesh,sys,math,os,json,hashlib,numpy as np
from pathlib import Path
from mathutils import Vector,Quaternion
root=Path(__file__).resolve().parent;os.chdir(root)
sc=bpy.context.scene;rig=sc.objects['Silver | FK']
def meshes():return [o for o in sc.objects if o.type=='MESH']
exec(Path('frozen.py').read_text())
report=dict(head=fingerprint(),hair=fingerprint({'coif','bangs','flow'}),markerErrorPx=sc['marker_error_px'],bones=len(rig.data.bones),meshes=len(meshes()))
assert report['head']==json.load(open('source/checks.json'))['head'] and report['hair']==sc['B_HairGeometry']
assert report['bones']==22 and report['markerErrorPx']<.001
total=0
for ob in meshes():
    assert ob.find_armature()==rig
    assert all(g.name in rig.data.bones for g in ob.vertex_groups)
    for v in ob.data.vertices:
        assert 1<=len(v.groups)<=4 and abs(sum(e.weight for e in v.groups)-1)<1e-6
    total+=len(ob.data.vertices)
report['weightedVertices']=total
assert fingerprint({'head','coif','bangs','base','hands','cut'})==json.load(open('review/build.json'))['locked']
body=sc.objects['A | Continuous fitting body']
for v in body.data.vertices:
    t=985-v.co.z*971
    if t>497:
        assert all(body.vertex_groups[c.group].name.split('.')[0] in ('Pelvis','Thigh','Shin','Foot','Toe') for c in v.groups)
        if t>900:
            assert all(body.vertex_groups[c.group].name.endswith('.L' if v.co.x>0 else '.R') for c in v.groups)
bm=bmesh.new();bm.from_mesh(body.data);report['nonManifoldBodyEdges']=sum(not e.is_manifold for e in bm.edges);bm.free()
assert not report['nonManifoldBodyEdges']
def arrays(name):
    v=sc.objects[name].evaluated_get(bpy.context.evaluated_depsgraph_get()).data.vertices
    a=np.empty(len(v)*3,dtype='f');v.foreach_get('co',a);return a.reshape(-1,3)
def test(prefix,obs):
    view=next(v for v in sc.view_layers if v.name.startswith(prefix))
    bpy.context.window.view_layer=view;view.update()
    base={name:arrays(name) for name in obs}
    for k,degs in [('Forearm.L',-44),('Shin.L',35)]:
        pose=rig.pose.bones[k];q=pose.bone.matrix_local.to_quaternion()
        pose.rotation_mode='QUATERNION'
        pose.rotation_quaternion=q.inverted()@Quaternion((1,0,0),math.radians(degs))@q
    view.update()
    deltas={}
    for name,a in base.items():
        delta=np.linalg.norm(arrays(name)-a,axis=1)*971
        still=delta[a[:,0]<-.004]
        z=971*a[:,2];x=971*a[:,0]
        forearm=(x>118)&(z<560)&(z>504)
        shin=(x>8)&(z<148)
        deltas[name]={'max':float(delta.max()),'opposite':float(still.max()) if len(still) else None}
        assert delta.max()<188 and np.isfinite(delta).all() and (not len(still) or still.max()<.002)
        if forearm.any():assert delta[forearm].max()>54
        if shin.any():assert delta[shin].max()>61
        if '.R' in name:assert delta.max()<.002
        else:assert delta.max()>(5 if name.startswith('Cuff') else 20)
    report[prefix]=deltas
    print(prefix,deltas,flush=True)
    if prefix in ('FIT','SUIT'):
        for v in sc.view_layers:v.use=v==view
        sc.camera=sc.objects['left']
        for o in sc.objects:
            if o.type=='LIGHT' and 'offset' in o:
                aim=Vector((0,0,.56));o.location=aim+sc.camera.matrix_world.to_quaternion()@Vector(o['offset'])
                o.rotation_euler=(aim-o.location).to_track_quat('-Z','Y').to_euler()
            if o.type=='MESH' and o.data.shape_keys:o.data.shape_keys.key_blocks['Profile'].value=1
        view.update()
        sc.cycles.samples=12;sc.render.filepath=str(root/('review/'+prefix+'-test.png'))
        bpy.ops.render.render(write_still=True)
    for name in ('Forearm.L','Shin.L'):rig.pose.bones[name].rotation_quaternion=Quaternion((1,0,0,0))
    view.update()
    for name,a in base.items():assert np.max(abs(arrays(name)-a))<2e-6
test('FIT',[body.name,'Glove | palm.L','Glove | palm.R'])
test('SUIT',['Sleeve | deltoid.L','Sleeve | deltoid.R','Cuff | rolled silk.L','Cuff | rolled silk.R','Trousers | shared saddle and knees','Boot | fitted last.L','Boot | fitted last.R'])
report['resetOK']=True;report['angles']={'Forearm.L':-44,'Shin.L':35}
Path('review/checks.json').write_text(json.dumps(report,indent=2))
print('OK',report,flush=True)


