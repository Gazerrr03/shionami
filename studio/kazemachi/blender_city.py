"""Blender loader. One mesh per kit component with linked duplicates throughout town."""
from pathlib import Path
from math import pi
from argparse import ArgumentParser
from time import perf_counter
import json,sys,os

sys.path.insert(0,str(Path(__file__).resolve().parent))
import bpy
from mathutils import Vector
import numpy as np

from kit import DATA, WORK, VERT
import cycles_art as art
from motion import Action


def clean_start():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene=bpy.context.scene
    art.render_prefs(scene)
    scene.name='風待町 ・ Kazemachi'
    scene.unit_settings.system='METRIC'
    scene.unit_settings.scale_length=1.
    scene.frame_start=1
    scene.frame_end=6000
    return scene


def mesh_from_buffers(key,vertices,triangles,mats):
    obj=bpy.data.meshes.new(key)
    obj.vertices.add(len(vertices))
    obj.vertices.foreach_set('co',vertices['p'].ravel())
    obj.loops.add(triangles.size)
    obj.loops.foreach_set('vertex_index',triangles.reshape(-1).view('<i4'))
    obj.polygons.add(len(triangles))
    obj.polygons.foreach_set('loop_start',np.arange(len(triangles),dtype='i')*3)
    col=vertices['c'].astype('f')/255
    col[:,3]=1.
    attr=obj.color_attributes.new('Tint','BYTE_COLOR','POINT')
    attr.data.foreach_set('color_srgb',col.ravel())
    tag=vertices['c'][:,3]
    if (tag<16).any():
        layer=obj.attributes.new('Tile','FLOAT','POINT')
        layer.data.foreach_set('value',tag.astype('f'))
    face=tag[triangles[:,0]].copy()
    face[(face<16)&(face!=art.ROAD)]=0
    kinds,slots=np.unique(face,return_inverse=True)
    for code in kinds: obj.materials.append(mats[int(code)])
    obj.polygons.foreach_set('material_index',slots.astype('i').reshape(-1))
    if (tag<16).any() or np.isin(tag,[16,18,20,23]).any():
        uv=obj.uv_layers.new(name='Swatch',do_init=False)
        uv.uv.foreach_set('vector',vertices['uv'][triangles.ravel()].ravel())
    obj.update(calc_edges=True)
    return obj


class Library:
    def __init__(self,directory=DATA):
        self.directory=directory
        self.world=json.loads((directory/'world.json').read_text())
        self.sheets={}
        self.loaded={}
        self.groups={}
        self.scene=bpy.context.scene
        self.mats=art.palette()
        self.count=0
        self.actions=Action(self.world)
        self.movers=[]

    def get(self,key):
        if key in self.loaded:return self.loaded[key]
        s,start,n,t,_=self.world['meshes'][key]
        if s not in self.sheets:
            self.sheets[s]=np.memmap(self.directory/(s+'.kz'),mode='r',dtype='u1')
        arr=self.sheets[s]
        points=np.frombuffer(arr,dtype=VERT,count=n,offset=start)
        tri=np.frombuffer(arr,dtype='<u4',count=t*3,offset=start+n*VERT.itemsize).reshape(-1,3)
        ob=mesh_from_buffers(key,points,tri,self.mats)
        self.loaded[key]=ob
        return ob

    def layer(self,name,part=''):
        if (name,part) not in self.groups:
            parent=self.layer(name) if part else self.scene.collection
            c=bpy.data.collections.new(name+('・'+part if part else ''))
            parent.children.link(c)
            self.groups[name,part]=c
        return self.groups[name,part]

    def place(self,rec):
        key,x,y,z,a,sx,sy,sz,layer,zone,actor=rec
        obj=bpy.data.objects.new((zone+'・' if zone else '')+key,self.get(key))
        obj.location=(x,y,z)
        obj.rotation_euler[2]=a
        obj.scale=(sx,sy,sz)
        if actor:
            obj['actor']=actor
        if zone:obj['address']=zone
        self.layer(layer,zone[:3] if zone and zone[0].isdigit() else '').objects.link(obj)
        pose=self.actions.bind(rec)
        if pose:
            self.movers.append((obj,pose,rec))
            obj.location,obj.rotation_euler=pose(0.)
        self.count+=1
        return obj

    def move(self,t):
        for ob,pose,rec in self.movers:
            ob.location,ob.rotation_euler=pose(t)
        waves=self.mats[art.WATER].node_tree.nodes.get('tide')
        if waves:waves.outputs[0].default_value=t*.216

    def room_lights(self,eyes=None,radius=10.,level=1.):
        result=[]
        for i,(x,y,z,col,power,size,lot) in enumerate(self.world.get('interiors',[])):
            if eyes and all((x-a)**2+(y-b)**2+(z-c)**2>radius**2 for a,b,c in eyes):continue
            name='室内・'+str(i)
            data=bpy.data.lights.new(name,'POINT')
            data.color=tuple((v/255.)**2.2 for v in bytes.fromhex(col))
            data.energy=power*level
            data.shadow_soft_size=size
            ob=bpy.data.objects.new(name,data)
            ob.location=(x,y,z)
            ob['address']=lot
            self.layer('interiors',lot[:3]).objects.link(ob)
            result.append(ob)
        return result

    def lights(self,eyes=None,level=1.,radius=72.):
        # World programme contains [x,y,z,sRGB,power,radius]. Light objects are
        # local to the set of a shot. The editable master can include all of them.
        if level<=.0001:return []
        out=[]
        for i,(x,y,z,hex_code,power,size) in enumerate(self.world['lights']):
            if eyes and all((x-a)**2+(y-b)**2+(z-c)**2>radius**2 for a,b,c in eyes):continue
            name='町灯・%04d'%i
            data=bpy.data.lights.new(name,'POINT')
            data.color=tuple((ch/255.)**2.2 for ch in bytes.fromhex(hex_code))
            data.energy=power*level
            data.shadow_soft_size=size
            node=bpy.data.objects.new(name,data)
            node.location=(x,y,z)
            self.layer('lights').objects.link(node)
            out.append(node)
        print('Practical lights',len(out),'level',level,flush=True)
        return out

    def driving_lights(self,level=1.):
        """Low beams are parented to the coach, including its suspension pitch."""
        out=[]
        for ob,_,rec in self.movers:
            if not rec[0].startswith('bus/') or not rec[-1].startswith('windbus-') or '#' in rec[-1]:
                continue
            for side in (-1,1):
                data=bpy.data.lights.new('坂道・前照灯','SPOT')
                data.color=(1.,.78,.49)
                data.energy=level*187
                data.spot_size=1.043
                data.spot_blend=.851
                data.shadow_soft_size=.108
                data.use_custom_distance=True
                data.cutoff_distance=28.
                beam=bpy.data.objects.new(data.name,data)
                beam.parent=ob
                beam.location=(4.196,.782*side,.826)
                beam.rotation_euler=(0.,-1.364,side*.078)
                self.layer('lights').objects.link(beam)
                out.append(beam)
        return out

    def build(self,filter_fn=None):
        start=perf_counter()
        for rec in self.world['instances']:
            if rec[8] in ('far','treeFar','medium','proxy','nav'):continue
            if filter_fn and not filter_fn(rec):continue
            self.place(rec)
        print('Blocks',len(self.loaded),'objects',self.count,'in',round(perf_counter()-start,2),flush=True)
        self.sheets.clear()
        return self


def make_camera(scene):
    camera=bpy.data.cameras.new('Super 35')
    camera.clip_start=.046
    camera.clip_end=6400.
    camera.sensor_width=36.
    cam=bpy.data.objects.new('風の通り道 ・ Camera',camera)
    scene.collection.objects.link(cam)
    scene.camera=cam
    return cam


def look_at(cam,pos,target,lens=28.,roll=0):
    cam.location=pos
    cam.rotation_euler=(Vector(target)-cam.location).to_track_quat('-Z','Y').to_euler()
    if roll:cam.rotation_euler.rotate_axis('Z',roll)
    cam.data.lens=lens


def still(scene,name,width=1280,samples=8,fmt='JPEG'):
    path=WORK/'plates'/name
    path.parent.mkdir(parents=True,exist_ok=True)
    scene.render.resolution_x=width
    scene.render.resolution_y=round(width*9/16)
    scene.render.image_settings.file_format=fmt
    scene.cycles.samples=samples
    scene.render.filepath=str(path)
    t=perf_counter()
    bpy.ops.render.render(write_still=True)
    print('FRAME',name,'wall',round(perf_counter()-t,3),flush=True)


def save(scene,path):
    bpy.context.view_layer.update()
    for area in bpy.context.screen.areas:
        if area.type=='VIEW_3D':
            area.spaces.active.region_3d.view_perspective='CAMERA'
            area.spaces.active.overlay.show_overlays=False
            area.spaces.active.shading.color_type='VERTEX'
            area.spaces.active.clip_end=6400.
    bpy.ops.file.pack_all()
    bpy.ops.wm.save_as_mainfile(filepath=str(path),compress=True)
    print('Master scene',path,flush=True)


if __name__=='__main__':
    cli=ArgumentParser()
    cli.add_argument('--test',action='store_true')
    cli.add_argument('--from-dir')
    cli.add_argument('--save')
    cli.add_argument('--samples',type=int,default=8)
    cli.add_argument('--width',type=int,default=1280)
    cli.add_argument('--weather',default='azur')
    args=cli.parse_args(sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else [])
    scene=clean_start()
    town=Library(Path(args.from_dir) if args.from_dir else DATA).build()
    art.set_weather(args.weather)
    cam=make_camera(scene)
    look_at(cam,(-30,-374,226),(-30,112,10),35.)
    if args.test:
        for n,(pos,aim,f) in enumerate([((5,-16,2.12),(0,0,3),26.),((-23,-21,8),(-4,1,3),38.),((10,-7,1.7),(2,-3,2.7),32.)]):
            look_at(cam,pos,aim,f)
            still(scene,'dev/kit_'+args.weather+str(n),args.width,args.samples)
    if args.save:
        save(scene,Path(args.save).resolve())
