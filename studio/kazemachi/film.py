"""One Cycles process per take. All movement is sampled in scene space.

Use --proof with a shot to check the real camera, focus, clearance and light.
Final frames are numbered globally. A failed take can resume with the first
missing frame, without reusing an incomplete image.
"""
from pathlib import Path
from time import time
import os
import sys
sys.path.insert(0,str(Path(__file__).resolve().parent))
from blender_city import *
from framing import Stage


def curve_bag(obj):
    obj.animation_data_create()
    ad=obj.animation_data
    if ad.action:
        return ad.action.layers[0].strips[0].channelbag(ad.action_slot).fcurves
    a=bpy.data.actions.new(obj.name+'・動き')
    slot=a.slots.new(obj.id_type,obj.name)
    ad.action=a
    ad.action_slot=slot
    strip=a.layers.new('町').strips.new(type='KEYFRAME')
    return strip.channelbags.new(slot).fcurves


def keys(obj,path,frames,values,*,constant=False):
    arr=np.asarray(values,dtype='f').reshape(len(frames),-1)
    curves=curve_bag(obj)
    interp='CONSTANT' if constant else 'LINEAR'
    code=bpy.types.Keyframe.bl_rna.properties['interpolation'].enum_items[interp].value
    modes=np.full(len(frames),code,dtype='i')
    for i,values in enumerate(arr.T):
        if np.ptp(values)<.000001 and path in ('location','rotation_euler'):
            getattr(obj,path)[i]=float(values[0])
            continue
        c=curves.new(data_path=path,index=i)
        pts=c.keyframe_points
        pts.add(len(frames))
        pts.foreach_set('co',np.column_stack((frames,values)).astype('f').ravel())
        pts.foreach_set('interpolation',modes)
        c.update()


def camera_tracks(cam,take):
    tracks=take['tracks']
    prev=None
    angles=[]
    pos=[]
    for p,q,l,f,t,r in tracks:
        look_at(cam,p,q,l,r)
        ang=cam.rotation_euler.copy()
        if prev:ang.make_compatible(prev)
        prev=ang
        angles.append(tuple(ang))
        pos.append(p)
    frames=np.arange(take['first'],take['first']+len(pos))
    keys(cam,'location',frames,pos)
    keys(cam,'rotation_euler',frames,angles)
    cam.data.dof.use_dof=bool(take['iris'])
    if cam.data.dof.use_dof:
        cam.data.dof.aperture_fstop=take['iris']
        cam.data.dof.aperture_blades=9
        keys(cam.data,'dof.focus_distance',frames,[v[3] for v in tracks])
    if any(abs(v[2]-tracks[0][2])>.0001 for v in tracks):
        keys(cam.data,'lens',frames,[v[2] for v in tracks])
    return cam


def animate(ob,pose,tag,frames,times):
    values=np.asarray([pose(t) for t in times])
    keys(ob,'location',frames,values[:,0])
    angles=values[:,1]
    # Heading keys from the route are continuous even across 360 degrees.
    # Unwrap the seam in a closed route; keep genuine wheel revolutions.
    angles[:,2]=np.unwrap(angles[:,2])
    keys(ob,'rotation_euler',frames,angles)
    if tag.startswith('sakura-'):ob.cycles.use_motion_blur=False


def reel_lights(take,city,eyes):
    if take['rooms']:city.room_lights(eyes,10.,take['rooms'])
    if take['bulbs']:
        city.lights(eyes,take['bulbs'],take['radius'])
        city.driving_lights(min(1.,take['bulbs']))
    art.set_weather(take['sky'],take['spin'])


def stage_take(take,blur=True,folder=DATA):
    scene=clean_start()
    city=Library(folder)
    for actor in city.world['actors']:
        actor['offset']+=take.get('offsets',{}).get(actor['id'],0.)
    # Use identical departure times when culling and when keying passengers.
    stage=Stage(city.world)
    tracks=take['tracks']
    start=take['first']
    scene.frame_start=start
    scene.frame_end=start+len(tracks)-1
    light_path=tracks[::16]+[tracks[-1]]
    cast=stage.cast([(p,q,l,t) for p,q,l,f,t,r in light_path],take.get('reach',0.))
    print('Casting',len(cast),'of',len(stage.recs),'parts',flush=True)
    for rec in cast:city.place(rec)
    city.sheets.clear()
    print('Movers',len(city.movers),'in',len(city.loaded),'meshes',flush=True)
    reel_lights(take,city,[v[0] for v in light_path])
    cam=camera_tracks(make_camera(scene),take)
    if blur and take['shutter']:
        scene.render.use_motion_blur=True
        scene.render.motion_blur_shutter=take['shutter']
        scene.render.motion_blur_position='CENTER'
        # Bake passengers and foliage at 20 Hz. Fast wheel rotations and
        # articulated walkers use 60 Hz for foot contact and clear spokes.
        schedules={}
        for step in (1,3,6):
            chosen=np.unique(np.r_[0:len(tracks):step,len(tracks)-1])
            schedules[step]=chosen+start,[tracks[i][4] for i in chosen]
        for ob,pose,rec in city.movers:
            ob.cycles.use_deform_motion=False
            step=1 if rec[8] in ('walkers','transport','transit','birds') else (6 if rec[8]=='petals' else 3)
            animate(ob,pose,rec[-1],*schedules[step])
    scene.view_settings.exposure=take.get('exposure',0.)
    return scene,city


def render(take,args):
    wall=perf_counter()
    scene,city=stage_take(take,not args.no_blur,Path(args.assets))
    r=scene.render
    scene.cycles.samples=args.spp or (8 if args.proof else take['samples'])
    r.resolution_x=args.width or (960 if args.proof else 2560)
    r.resolution_y=round(r.resolution_x*9/16)
    r.image_settings.color_mode='RGB'
    if args.proof:
        r.image_settings.file_format='JPEG'
        r.image_settings.quality=97
        ext='.jpg'
    else:
        r.image_settings.file_format='OPEN_EXR'
        r.image_settings.color_depth='16'
        r.image_settings.exr_codec='ZIP'
        ext='.exr'
    n=len(take['tracks'])
    if args.frames:
        which=[int(k) for k in args.frames.split(',')]
    elif args.proof:
        which=sorted(set(int(round(v)) for v in np.linspace(0,n-1,args.proof)))
    else:
        which=range(args.at,min(n,args.at+args.count) if args.count else n)
    directory=Path(args.out)/(take['slug'] if not args.flat else '')
    directory.mkdir(parents=True,exist_ok=True)
    print('Call',take['slug'],'setup',round(perf_counter()-wall,2),'s',r.resolution_x,
          'samples',scene.cycles.samples,'blur',r.use_motion_blur,flush=True)
    if args.layout:
        scene.frame_set(take['first'])
        save(scene,Path(args.layout))
    for i in which:
        frame=take['first']+i
        stem=take['slug']+'-%03d'%i if args.proof else f'{frame:05}'
        path=directory/(stem+ext)
        if path.exists() and not args.overwrite:continue
        temp=directory/('.pending-'+stem+ext)
        begin=perf_counter()
        scene.frame_set(frame)
        t=take['tracks'][i][4]
        if r.use_motion_blur:
            city.mats[art.WATER].node_tree.nodes['tide'].outputs[0].default_value=t*.216
        else:
            city.move(t)
        r.filepath=str(temp.resolve())
        bpy.ops.render.render(write_still=True)
        if not temp.exists() or temp.stat().st_size<3200:raise OSError('Invalid output '+str(temp))
        temp.replace(path)
        print('FRAME',take['slug'],frame,'s',round(perf_counter()-begin,3),'bytes',
              path.stat().st_size,'time',round(time(),3),flush=True)
    print('Wrap',take['slug'],round(perf_counter()-wall,2),'s',flush=True)


if __name__=='__main__':
    cli=ArgumentParser()
    cli.add_argument('sheet',type=Path)
    cli.add_argument('--out',default=WORK/'negatives')
    cli.add_argument('--assets',default=DATA)
    cli.add_argument('--frames')
    cli.add_argument('--proof',type=int,default=0)
    cli.add_argument('--flat',action='store_true')
    cli.add_argument('--layout')
    cli.add_argument('--spp',type=int)
    cli.add_argument('--width',type=int)
    cli.add_argument('--no-blur',action='store_true')
    cli.add_argument('--overwrite',action='store_true')
    cli.add_argument('--at',type=int,default=0)
    cli.add_argument('--count',type=int)
    args=cli.parse_args(sys.argv[sys.argv.index('--')+1:])
    render(json.loads(args.sheet.read_text()),args)
