"""Build and reopen the optional Blender collection library for 風待町.

No registration, startup script, linked file, or preference change is necessary.
Collections share the production meshes and retain source joint names for PCG.
"""
from argparse import ArgumentParser
from pathlib import Path
import json
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
import bpy
import numpy as np
from mathutils import Vector

from master import Library, clean_start, make_camera, look_at, keys, note, deliver, art
from kit import json_dump
from kit_index import DATA, ASSETS, PREVIEWS, GROUPS, PIVOTS, catalogue, catalog_id

BOOK='Kazemachi-Kits.blend'


def stamp(c, asset, proof):
    c.asset_mark()
    category = asset['category']
    info = c.asset_data
    info.catalog_id = catalog_id(category)
    info.author = '潮間 ・ Kazemachi'
    info.description = ' ・ '.join((asset['title'],GROUPS[category],PIVOTS[category],asset['source']))
    for text in dict.fromkeys([GROUPS[category],'風待町',asset.get('use'),asset.get('job'),asset.get('town')]):
        if text: info.tags.new(text)
    with bpy.context.temp_override(id=c):
        status=bpy.ops.ed.lib_id_load_custom_preview(filepath=str(proof))
    if 'FINISHED' not in status:
        raise RuntimeError('Blender could not load a preview for '+c.name)
    c['code']=asset['code']
    c['source']=asset['source']
    c['origin']=asset['origin']
    c['pivot']=PIVOTS[category]
    c['triangles']=asset['faces']
    for tag in ['view','visit']:
        if tag in asset:c[tag]=asset[tag]
    if 'example' in asset:
        c['example']=asset['example']
        c['exampleTransform']=asset['exampleTransform']
    if 'lot' in asset:
        c['lot']=asset['lot']
        c['levels']=asset['levels']
        c['shell']=asset['kit']


def assemble(city, asset, proof):
    c=bpy.data.collections.new(asset['code']+' ・ '+asset['title'])
    for i,(tag,x,y,z,a,sx,sy,sz,layer,actor) in enumerate(asset['parts']):
        obj=bpy.data.objects.new(f"{asset['code']} {i:03d} ・ {tag}",city.get(tag))
        obj.location=(x,y,z)
        obj.rotation_euler[2]=a
        obj.scale=(sx,sy,sz)
        obj['part']=tag
        obj['layer']=layer
        if actor:obj['motion']=actor
        c.objects.link(obj)
    stamp(c,asset,proof)
    return c


def stage(scene, model, asset, i):
    # A cut per object. The actual library assets contain neither the camera
    # animation, nor the exhibition instancer or its temporary turntable offset.
    ob=bpy.data.objects.new(model.name,None)
    ob.instance_type='COLLECTION'
    ob.instance_collection=model
    ob.empty_display_size=.24
    scene.collection.objects.link(ob)
    ob['frame']=i
    for prop in ('hide_render','hide_viewport'):
        keys(ob, prop, [i-1,i,i+1], [1,0,1], constant=True)
    group=asset['category']
    lo,hi=np.array(asset['bounds']).reshape(2,3)
    ob.location=tuple(-(lo+hi)*.5)
    view=Vector({'D':(.48,-1.,.806),'E':(-.65,-1.,1.395),'J':(.523,-1.,.38),
                 'K':(.49,-1.,.37),'L':(.47,-1.,.34),'M':(.49,-1.,.4),
                 'H':(1.,1.42,.815)}.get(group,(.52,-1.,.551))).normalized()
    side=Vector((0,0,1)).cross(view).normalized()
    up=view.cross(side).normalized()
    span=1.145*max(np.dot(np.abs(side),hi-lo),np.dot(np.abs(up),hi-lo))
    return view * (span * 2.1), span


def check(folder):
    book=json.loads((folder/'collections.json').read_text())
    assets=book['assets']
    scene=bpy.context.scene
    assert scene['Map revision']==book['revision']
    assert scene.frame_end==len(assets)
    assert all(im.packed_file or not im.filepath or im.source!='FILE' for im in bpy.data.images)
    assert not len(bpy.data.libraries)
    collections={c['code']:c for c in bpy.data.collections if c.asset_data}
    assert len(collections)==len(assets)
    objects=0
    for i,item in enumerate(assets,1):
        collection=collections[item['code']]
        assert len(collection.objects)==len(item['parts'])
        assert str(collection.asset_data.catalog_id)==catalog_id(item['category'])
        proof=collection.preview_ensure()
        assert proof.image_size[0]>=96 and proof.image_size[1]>=96, (item['code'],tuple(proof.image_size))
        for obj, part in zip(collection.objects,item['parts']):
            objects+=1
            assert obj['part']==part[0]
            assert obj.data is bpy.data.meshes[part[0]]
            assert np.allclose(obj.location,part[1:4],atol=.0001)
            assert np.isclose(obj.rotation_euler.z,part[4],atol=.0001)
            assert np.allclose(obj.scale,part[5:8],atol=.0001)
    instances=[obj for obj in scene.objects if obj.instance_collection]
    for i in sorted({1,len(assets)} | {j for j,a in enumerate(assets,1) if a['code'].endswith('01')}):
        scene.frame_set(i)
        shown=[obj for obj in instances if not obj.hide_render]
        assert len(shown)==1 and shown[0].instance_collection==collections[assets[i-1]['code']]
        assert [obj for obj in instances if not obj.hide_viewport]==shown
    print('Asset library verified',len(assets),'collections,',objects,'objects,',len(bpy.data.meshes),'linked meshes,',
          len(bpy.data.images),'images',flush=True)


def build(folder,proofs,selection):
    output=folder/BOOK
    if output.exists():raise FileExistsError(output)
    folder.mkdir(parents=True,exist_ok=True)
    scene=clean_start()
    art.DATA=DATA
    city=Library(DATA)
    revision=json.loads((DATA/'map.json').read_text())['revision']
    scene['Map revision']=revision
    book=catalogue(city.world,revision)
    if selection: book['assets']=[a for a in book['assets'] if a['code'] in selection]
    assets=book['assets']
    assets.sort(key=lambda a:a['code'])
    assert assets and all((proofs/(a['code']+'.png')).is_file() for a in assets)
    scene.name='風待町 ・ 部品見本'
    scene.frame_end=len(assets)
    scene.render.film_transparent=True
    scene.render.image_settings.file_format='PNG'
    scene.render.image_settings.color_mode='RGBA'
    scene.render.filepath='//proofs/'
    scene.render.resolution_x=scene.render.resolution_y=1600
    scene.render.resolution_percentage=100
    scene.render.use_motion_blur=False
    scene.cycles.samples=24
    cam=make_camera(scene)
    cam.data.type='ORTHO'
    cam.data.clip_start=.005
    cam.data.clip_end=1800
    positions,rotations,spans=[],[],[]
    names=[]
    for i,asset in enumerate(assets,1):
        c=assemble(city,asset,proofs/(asset['code']+'.png'))
        eye,span=stage(scene,c,asset,i)
        look_at(cam,eye,(0.,0.,0.))
        positions.append(tuple(eye))
        rotations.append(tuple(cam.rotation_euler))
        spans.append(span)
        scene.timeline_markers.new(c.name,frame=i)
        names.append(f'{i:03}   {c.name}    {asset["source"]}')
        if i%25==0:print('Built',i,'of',len(assets),flush=True)
    frames=list(range(1,len(assets)+1))
    keys(cam,'location',frames,positions,constant=True)
    keys(cam,'rotation_euler',frames,rotations,constant=True)
    keys(cam.data,'ortho_scale',frames,spans,constant=True)
    art.set_weather('azur')
    city.sheets.clear()
    scene.frame_set(next((j for j,q in enumerate(assets,1) if q['source']=='west-316'),1))
    note('01 ・ 風待町',f'''
風待町　部品見本　/　KAZEMACHI
{len(assets)} 个集合资产，单位为米。左右方向键翻页，F12 拍摄当前样本。
资产浏览器选择当前文件。将集合拖至场景，或把本文件夹注册为一个资产库。
集合内部保留木作、陈设、标牌和车轮等构件。要改一间店，先把实例变为真实物体，再将待改的网格设为独立用户。
A、B、C 组以门前地面为原点，门面朝本地负 Y，顶部朝正 Z。D 组按场地入口定位。H 组以载具枢轴为原点。
预览时间轴只切换展台的实例。拖出的集合自身不带展台、摄影机、时间轴或脚本。
collections.json 内有原始地块编号、绝对安装位姿和每个构件相对原点的位姿。
    ''')
    note('02 ・ 一覧','\n'.join(names))
    json_dump(folder/'collections.json',book)
    lines=['# Blender Asset Catalog Definition File','VERSION 1','']
    for key,value in GROUPS.items():
        lines.append(f'{catalog_id(key)}:風待町/{key} {value}:{key} {value}')
    (folder/'blender_assets.cats.txt').write_text('\n'.join(lines)+'\n')
    deliver(scene,output)


if __name__=='__main__':
    cli=ArgumentParser()
    cli.add_argument('--folder',type=Path,default=ASSETS)
    cli.add_argument('--proofs',type=Path,default=PREVIEWS)
    cli.add_argument('--codes',nargs='*')
    cli.add_argument('--check',action='store_true')
    args=cli.parse_args(sys.argv[sys.argv.index('--')+1:])
    if args.check:check(args.folder)
    else:build(args.folder.resolve(),args.proofs.resolve(),args.codes)
