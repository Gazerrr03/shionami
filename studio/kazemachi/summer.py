"""Shoot 『夏の便り』 in the playable city with the game's motion evaluator.

The reel and negative directories are separate from the feature. All shots
are rendered at their native evaluation frequency, including the fireworks.
"""
from argparse import ArgumentParser
from pathlib import Path
from time import perf_counter, time
import json
import subprocess
import sys

import bpy
import numpy as np

sys.path.insert(0,str(Path(__file__).resolve().parent))
from kit import WORK
from blender_city import art, clean_start, make_camera
from master import Library
from film import camera_tracks, keys, reel_lights
from framing import Stage
from summer_location import location, playback
from summer_effects import Practical

ROOT=WORK/'summer'


def sample(actor,book):
    raw=subprocess.check_output(['node',str(playback()/'kazemachi/summer_bake.mjs')],input=json.dumps(book).encode())
    n=int(np.frombuffer(raw,dtype='<i4',count=1)[0])
    slots=np.frombuffer(raw,dtype='<i4',count=n,offset=4)
    tracks=np.frombuffer(raw,dtype='<f4',offset=4*(n+1)).reshape(len(book['tracks']),n,6)
    if not np.isfinite(tracks).all():raise ValueError('Invalid pose')
    return [(actor[j],tracks[:,i]) for i,j in enumerate(slots)]


def perform(city,take,figures):
    recipe=dict(pose=[r for ob,r in figures],world=str(city.directory/'world.json'),
                sky=take['sky'],tracks=take['tracks'],eye=take.get('eye'),offsets=take['offsets'])
    cast=sample(figures,recipe)
    count=len(take['tracks'])
    schedule={k:np.unique(np.r_[0:count:k,count-1]) for k in (1,2,4,7)}
    for (obj,rec),pose in cast:
        obj.cycles.use_deform_motion=False
        if rec[8]=='petals':step=7
        elif rec[8] in ('walkers','transit','transport','birds') or rec[-1].startswith(('yuki','usu-')):step=1
        elif rec[8] in ('craft','props','street'):step=4
        else:step=2
        ix=schedule[step]
        frames=take['first']+ix
        keys(obj,'location',frames,pose[ix,:3])
        angles=pose[ix,3:].copy()
        angles[:,2]=np.unwrap(angles[:,2])
        keys(obj,'rotation_euler',frames,angles)
        if rec[8]=='petals':obj.cycles.use_motion_blur=False
        city.movers.append((obj,None,rec))
    print('Playing',len(cast),'parts',flush=True)


def shoot(take,cpu=False):
    art.DATA=location()
    scene=clean_start()
    if cpu:
        scene.cycles.device='CPU'
        scene.cycles.denoising_use_gpu=False
    city=Library(art.DATA)
    if not city.world.get('serviceRooms'):raise ValueError('Prepare the walkable edition')
    city.actions.bind=lambda record:None
    for a in city.world['actors']:
        a['offset']+=take['offsets'].get(a['id'],0.)
    stage=Stage(city.world)
    path=take['tracks']
    scene.frame_start=take['first']
    scene.frame_end=take['last']
    views=path[::14]+[path[-1]]
    cast=stage.cast([(p,q,l,t) for p,q,l,f,t,r in views],take['reach'])
    figures=[]
    for r in cast:
        if r[-1]=='liner#wake':continue
        obj=city.place(r)
        if r[-1]:figures.append((obj,r))
    city.sheets.clear()
    print('Casting',len(cast),'out of',len(stage.recs),flush=True)
    del stage
    perform(city,take,figures)
    eyes=[p[0] for p in views]
    reel_lights(take,city,eyes)
    cam=camera_tracks(make_camera(scene),take)
    cam.data.clip_start=.011
    scene.render.use_motion_blur=bool(take['shutter'])
    if take['shutter']:
        scene.render.motion_blur_shutter=take['shutter']
        scene.render.motion_blur_position='CENTER'
    frames=np.arange(take['first'],take['last']+1)
    tide=city.mats[art.WATER].node_tree
    track=tide.nodes['tide'].outputs[0].path_from_id('default_value')
    keys(tide,track,frames,[q[4]*.216 for q in path])
    scene.name='夏の便り ・ '+take['slug']
    scene['Take']=take['slug']
    scene['Map revision']=json.loads((city.directory/'map.json').read_text())['revision']
    scene.view_settings.exposure=take.get('exposure',0.)
    return scene,city


def render(take,opt):
    start=perf_counter()
    scene,city=shoot(take,opt.cpu)
    out=scene.render
    scene.cycles.samples=opt.spp or take['samples']
    out.resolution_x=opt.width
    out.resolution_y=round(opt.width*9/16)
    out.image_settings.file_format='OPEN_EXR'
    out.image_settings.color_mode='RGB'
    out.image_settings.color_depth='16'
    out.image_settings.exr_codec='ZIP'
    print('Set',take['slug'],round(perf_counter()-start,2),'sec',out.resolution_x,
          'spp',scene.cycles.samples,scene.cycles.device,flush=True)
    count=len(take['tracks'])
    if opt.proof:
        which=sorted({round((count-1)*s) for s in opt.proof})
        if which[0]<0 or which[-1]>=count:raise IndexError(which)
    else:
        which=range(opt.at,min(count,opt.at+opt.count) if opt.count else count)
    folder=opt.out/take['slug']
    folder.mkdir(exist_ok=True,parents=True)
    def path(i):return folder/f"{i+take['first']:05}.exr"
    frames=[i for i in which if not path(i).is_file() or opt.overwrite]
    with Practical(city,take,frames) as props:
        for i in frames:
            t=perf_counter()
            frame=i+take['first']
            tmp=folder/f'.pending-{frame:05}.exr'
            scene.frame_set(frame)
            props.update(i)
            out.filepath=str(tmp.resolve())
            bpy.ops.render.render(write_still=True)
            if not tmp.exists() or tmp.stat().st_size<1024:raise OSError(str(tmp))
            tmp.replace(path(i))
            print('FRAME',take['slug'],frame,'s',round(perf_counter()-t,3),'bytes',path(i).stat().st_size,
                  'time',round(time(),3),flush=True)
    print('Wrap',take['slug'],round(perf_counter()-start,2),'s',flush=True)


if __name__=='__main__':
    cli=ArgumentParser()
    cli.add_argument('sheet',type=Path)
    cli.add_argument('--out',type=Path,default=ROOT/'negatives')
    cli.add_argument('--proof',nargs='+',type=float)
    cli.add_argument('--at',type=int,default=0)
    cli.add_argument('--count',type=int)
    cli.add_argument('--width',type=int,default=2560)
    cli.add_argument('--spp',type=int)
    cli.add_argument('--cpu',action='store_true')
    cli.add_argument('--overwrite',action='store_true')
    args=cli.parse_args(sys.argv[sys.argv.index('--')+1:])
    render(json.loads(args.sheet.read_text()),args)
