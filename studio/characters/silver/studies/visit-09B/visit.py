"""Blender 4.5, input Painting.blend. Render one continuous view and three canvas states."""
import bpy as b
from math import radians, sin, cos
from mathutils import Vector as V, Quaternion as Q
from pathlib import Path
import sys

args=sys.argv[sys.argv.index('--')+1:]
out=Path(args[0]).resolve()
out.mkdir(exist_ok=True,parents=True)
s=b.context.scene
s.timeline_markers.clear()
peach='peach' in args
if peach and ('clear' not in args or not any(v.startswith('warm=') for v in args[2:])):
    raise ValueError('peach requires clear and warm=0.23')
for flag in args[2:]:
    if flag.startswith('warm='):
        sys.path.insert(0,str(Path(__file__).resolve().parent))
        from complexion import warmth
        depth=float(flag.split('=')[1])
        if peach:
            warmth(depth,skin=.86,blush=.95)
        else:
            warmth(depth)
if 'Z8' in args:
    sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'wardrobe-Z8'))
    from tailoring import shape,cloth
    shape()
    cloth()
cam=s.camera=b.data.objects['正面']
rig=b.data.objects['Silver | FK']
s.render.resolution_x=int(args[1])
s.render.resolution_y=int(args[1])*9//16
s.render.use_persistent_data=True
s.cycles.samples=2
s.render.image_settings.file_format='PNG'
s.render.film_transparent=False
s.render.use_overwrite=True
s.render.resolution_percentage=100
clear='clear' in args
if clear:
    # Match the portrait preview without changing the glasshouse exposure.
    for m in b.data.materials:
        if not m.use_nodes:continue
        for em in list(m.node_tree.nodes):
            if em.type!='EMISSION':continue
            if 'Fibre' in m.name and em.inputs[0].is_linked:
                gamma=m.node_tree.nodes.new('ShaderNodeGamma')
                gamma.inputs[1].default_value=1.95
                m.node_tree.links.new(em.inputs[0].links[0].from_socket,gamma.inputs[0])
                m.node_tree.links.new(gamma.outputs[0],em.inputs[0])
                em.inputs[1].default_value*=2.15
            elif m.name in ('C · Porcelain','C · Ear','C · Neck'):
                em.inputs[1].default_value*=1.36 if peach else 1.67
def frame(pos,target,lens,aperture):
    cam.location=V(pos)/1.86
    cam.rotation_euler=(V(target)-V(pos)).to_track_quat('-Z','Y').to_euler()
    cam.data.lens=lens
    cam.data.dof.focus_distance=(V(target)-V(pos)).length/1.86
    cam.data.dof.aperture_fstop=aperture
def shot(label):
    s.render.filepath=str(out/(label+'.png'))
    b.ops.render.render(write_still=True)
def ease(u):
    u=min(max(u,0),1)
    return u*u*(3-2*u)
def q(axis,deg):
    return Q({'X':(1,0,0),'Y':(0,1,0),'Z':(0,0,1)}[axis],radians(deg))

# Retain A1 hand keys. Stretch the pause so the pen stays clear of the board.
for action in b.data.actions:
    for fc in action.fcurves:
        for key in reversed(list(fc.keyframe_points)):
            if key.co.x>86:
                key.co.x+=24
        fc.update()
def orient(bone,target):
    rest=bone.bone.matrix_local.to_quaternion()
    parent=bone.parent
    pw=parent.matrix.to_quaternion()@parent.bone.matrix_local.to_quaternion().inverted()
    return rest.inverted()@pw.inverted()@target@rest

drapes=[k.key_blocks['09A1 · 垂发'] for k in b.data.shape_keys if '09A1 · 垂发' in k.key_blocks]
for f in range(45 if clear else 74,111):
    s.frame_set(f)
    u=ease((f-75)/11)
    nod=ease((f-94)/7)*(1-ease((f-101)/8))
    blink=max(1-ease(abs(f-at)/2.5) for at in (79,100))
    head=rig.pose.bones['Head']
    controls={'BlinkL':.1*(1-u),'BlinkR':.1*(1-u),'LookDown':.91*(1-u),'LookUp':0.,'AttendUp':.1*u*(1-blink),'Tender07':.16+.13*u+.34*nod,
              'LidClose':blink,'StillEyes':.2*(1-u)}
    if clear:
        # Keep the face readable as the wrist moves. Transfer most of the
        # downward motion to the gaze and ease off the iris offsets in a blink.
        down=1-u
        phase=2*3.14159265*(f-74)/58
        pitch=(10+.85*sin(phase))*down-.5*u+nod*5.4
        yaw=(-4+1.8*cos(phase))*down-1.5*u
        neck=rig.pose.bones['Neck']
        neck.rotation_quaternion=orient(neck,q('Z',yaw*.36)@q('X',4+down*4+nod*1.6))
        neck.keyframe_insert('rotation_quaternion',frame=f)
        b.context.view_layer.update()
        head.rotation_quaternion=orient(head,q('Z',yaw)@q('X',pitch)@q('Y',-.5-1.1*down+nod*1.2))
        for fall in drapes:
            fall.value=max(0,(pitch-6)/22)
            fall.keyframe_insert('value',frame=f)
        controls.update(LookDown=.81*down*(1-blink),Tender07=.28*nod,
                        StillEyes=.42*u*(1-blink),LevelLine=.32*down,FirmLine=.53*down,
                        LidClose=blink+.16*down*(1-blink))
    else:
        target=q('Z',2)@q('X',1.2+nod*5.4)@q('Y',-3+nod*2.2)
        head.rotation_quaternion=head.rotation_quaternion.slerp(orient(head,target),u)
    head.keyframe_insert('rotation_quaternion',frame=f)
    for name,val in controls.items():
        rig[name]=val
        rig.keyframe_insert('["'+name+'"]',frame=f)
frame((.06,-2.02,1.39),(-.225,-.015,1.143),53,12)
s.frame_start=45
s.frame_end=110
s.frame_set(45)
if 'portrait' in args:
    # Crop inside Blender at a larger render size, preserving the camera and pose.
    s.render.use_border=s.render.use_crop_to_border=True
    s.render.border_min_x=487/960
    s.render.border_max_x=787/960
    s.render.border_min_y=1-346/540
    s.render.border_max_y=1-46/540
    s.cycles.samples=6
if 'facepass' in args:
    # Render the animated face, ears and neck with a margin inside the hair
    # and collar. The previous full frames supply the unchanged surroundings.
    assert s.render.resolution_x==1920 and 'portrait' not in args and peach
    s.render.use_border=s.render.use_crop_to_border=True
    s.render.border_min_x=1088/1920
    s.render.border_max_x=1472/1920
    s.render.border_min_y=1-608/1080
    s.render.border_max_y=1-240/1080
if 'movie' in args:
    s.render.filepath=str(out/'turn-')
    b.ops.render.render(animation=True)
for f in [int(x) for x in args[2:] if x.isdigit()]:
    s.frame_set(f)
    shot('key'+str(f))
if 'art' in args:
    center=V((-.98,.25,1.33))
    eye=center+V((sin(-.32),-cos(-.32),.025))*1.88
    frame(eye,center,40,32)
    s.frame_set(86)
    group=b.data.collections['04 · 画架和未干的海']
    # Change only the easel's materials. Existing paint tubes and room lamps stay fixed.
    inks={}
    for ob in group.objects:
        mat=ob.active_material.copy()
        # Mountain silhouettes share blue with the sea. Keep the ridge unchanged.
        if '435985' in mat.name:
            ob.data.materials.append(ob.active_material)
            for poly in ob.data.polygons:
                if poly.center.z*1.86>1.268:
                    poly.material_index=1
        ob.active_material=mat
        inks[mat.name.split(' / ')[-1][:6]]=mat.node_tree.nodes['Principled BSDF']
    def tint(key,col):
        inks[key].inputs['Base Color'].default_value=tuple((v/255)**2.2 for v in bytes.fromhex(col))+(1,)
    def glaze(hexcolor,power):
        inks['ffe3a1'].inputs['Emission Strength'].default_value=power
        tint('ffe3a1',hexcolor)
    shot('original')
    glaze('ffe3a1',16)
    for c,h in [('435985','253c65'),('223763','152342'),('636899','454777')]:
        tint(c,h)
    shot('light')
    glaze('dfa985',.26)
    for c,h in [('435985','477fa1'),('223763','204e70'),('636899','608bb6')]:
        tint(c,h)
    shot('sea')
