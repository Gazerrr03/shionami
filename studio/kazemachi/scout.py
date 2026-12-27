"""Render camera scouts against the city master. Accepts a JSON list of [name,eye,aim,lens]."""
from pathlib import Path
import sys,json
sys.path.insert(0,str(Path(__file__).resolve().parent))
from blender_city import *

if __name__=='__main__':
    cli=ArgumentParser()
    cli.add_argument('cameras')
    cli.add_argument('--dir',default=str(DATA))
    cli.add_argument('--slug',default='scout')
    cli.add_argument('--width',type=int,default=960)
    cli.add_argument('--spp',type=int,default=5)
    cli.add_argument('--denoise',action='store_true')
    cli.add_argument('--save')
    cli.add_argument('--lamps',action='store_true')
    cli.add_argument('--rooms',action='store_true')
    cli.add_argument('--cast',action='store_true',help='Cull per storyboard instead of building a full master')
    cli.add_argument('--weather',default='azur')
    cli.add_argument('--full',action='store_true')
    cli.add_argument('--turn',type=float,default=.475)
    args=cli.parse_args(sys.argv[sys.argv.index('--')+1:])
    views=json.loads(Path(args.cameras).read_text())
    poses=[Vector(a[1]) for a in views]
    scene=clean_start()
    scene.cycles.use_denoising=args.denoise
    city=Library(Path(args.dir))
    def include(rec):
        if args.full:return True
        if rec[8] not in ('furniture','petals','props','doors','garden','trim','ridge','sign','craft'):return True
        radius={'furniture':39,'petals':80,'craft':139,'props':127,'doors':165,'garden':160,'sign':202}.get(rec[8],282)
        return any((cam-Vector(rec[1:4])).length<radius for cam in poses)
    if args.cast:
        from framing import Stage
        stage=Stage(city.world)
        for rec in stage.cast([(p,q,f,rest[2] if len(rest)>2 else 0.) for name,p,q,f,*rest in views]):
            city.place(rec)
    else:
        city.build(include)
    if args.rooms:city.room_lights(poses)
    if args.lamps:
        city.lights(poses,1.,69.)
        city.driving_lights()
    art.set_weather(args.weather,args.turn)
    cam=make_camera(scene)
    for name,p,target,f,*rest in views:
        if len(rest)>2:city.move(rest[2])
        if rest:art.set_weather(rest[0],rest[1] if len(rest)>1 else args.turn)
        look_at(cam,p,target,f)
        still(scene,args.slug+'/'+name,args.width,args.spp)
    if args.save:save(scene,Path(args.save).resolve())
