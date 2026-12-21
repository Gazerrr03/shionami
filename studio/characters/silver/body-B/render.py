import bpy,sys,math
from mathutils import Vector
from pathlib import Path
root=Path(__file__).resolve().parent
sc=bpy.context.scene;r=sc.render
args=sys.argv[sys.argv.index('--')+1:]
preset=args[0]
if preset=='draft':
    r.engine='BLENDER_WORKBENCH';sc.display.render_aa='8'
    sc.view_settings.view_transform='Standard';sc.view_settings.look='None';sc.view_settings.exposure=0
    sc.display.shading.light='STUDIO';sc.display.shading.color_type='MATERIAL'
    r.resolution_x=432;r.resolution_y=1024
else:
    sc.cycles.samples=int(args[1]);r.resolution_x=648;r.resolution_y=1536
    for v in sc.view_layers:v.use=v.name.startswith(preset)
    bpy.context.window.view_layer=next(v for v in sc.view_layers if v.use)
r.resolution_percentage=100;r.film_transparent=True
r.image_settings.file_format='PNG';r.image_settings.color_mode='RGBA';r.image_settings.color_depth='8'
for name in args[2:]:
    cam=sc.objects[name];sc.camera=cam
    for o in sc.objects:
        if o.type=='LIGHT' and 'offset' in o:
            aim=Vector((0,0,.56))
            o.location=aim+cam.matrix_world.to_quaternion()@Vector(o['offset'])
            o.rotation_euler=(aim-o.location).to_track_quat('-Z','Y').to_euler()
        if o.type=='MESH' and o.data.shape_keys:
            for k in list(o.data.shape_keys.key_blocks)[1:]:
                k.value=float((name=='left' and k.name=='Profile') or (name=='check' and k.name=='YawPlus'))
    bpy.context.view_layer.update()
    r.filepath=str(root/('qa' if preset=='draft' else 'review')/(preset+'-'+name+'.png'))
    bpy.ops.render.render(write_still=True)
    print(name,'DONE',flush=True)
