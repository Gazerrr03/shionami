"""同一侧上方日光下，实体高度网格、实际节点、反转 G 控制组的响应。"""
from pathlib import Path
import sys, bpy, numpy as np, json
from mathutils import Vector
sys.path.insert(0,str(Path(__file__).resolve().parent))
import finish
from hudson import HERE,TEMP
bpy.ops.wm.read_factory_settings(use_empty=True)
s=bpy.context.scene
s.render.engine='CYCLES'
s.cycles.samples=8;s.cycles.use_denoising=False;s.cycles.max_bounces=0
s.render.resolution_percentage=100
s.render.resolution_x=1536;s.render.resolution_y=360
s.view_settings.view_transform='Standard'
s.world=bpy.data.worlds.new('Dark');s.world.color=(0,0,0)
def add(key,d):
    o=bpy.data.objects.new(key,d)
    s.collection.objects.link(o)
    return o
cam=add('Orthographic',bpy.data.cameras.new('Orthographic'))
s.camera=cam;cam.location=(0,-6,0);cam.rotation_euler=(np.pi/2,0,0)
cam.data.type='ORTHO';cam.data.ortho_scale=3
light=add('Top left',bpy.data.lights.new('Top left','SUN'))
light.rotation_euler=Vector((.38,.66,-.89)).to_track_quat('-Z','Y').to_euler()
light.data.energy=4.2;light.data.angle=.01
tex=bpy.data.images.load(str(HERE/'Textures/Brick_H.png'))
tex.colorspace_settings.name='Non-Color'
h=np.empty(len(tex.pixels),dtype='f');tex.pixels.foreach_get(h)
h=h.reshape((2048,2048,4))[240:640,128:640,0]*.020
cols,rows=512,400
def panel(index,material):
    m=bpy.data.meshes.new('Plane')
    a=add('Check '+str(index),m);a.location.x=index
    if index==-1:
        xs,ys=np.meshgrid(np.arange(cols),np.arange(rows))
        vertices=np.stack(((xs+.5)/512-.5,-h,(ys+.5)/2048*3.6-180/512),axis=-1).reshape((-1,3))
        first=ys[:-1,:-1]*512+xs[:-1,:-1]
        faces=np.stack((first,first+1,first+513,first+512),axis=-1).reshape((-1,4))
        m.from_pydata(vertices.tolist(),[],faces.tolist())
        m.polygons.foreach_set('use_smooth',np.ones(len(faces),bool))
    else:
        m.from_pydata([((x-.5),0,y*3.6*400/2048-180/512) for x,y in [(0,0),(1,0),(1,1),(0,1)]],[],[(0,1,2,3)])
        uv=m.uv_layers.new(name='UVMap')
        for loop,pos in zip(uv.data,[(128,240),(640,240),(640,640),(128,640)]):loop.uv=(pos[0]/2048,pos[1]/2048)
        col=m.color_attributes.new(name='Col',type='BYTE_COLOR',domain='CORNER')
        for j in col.data:j.color=(0.,0.,0.,1.)
    m.update()
    m.materials.append(material)
def diffuse(m):
    t=m.node_tree
    b=t.nodes.get('Principled BSDF')
    shader=t.nodes.new('ShaderNodeBsdfDiffuse')
    shader.inputs[0].default_value=(.5,.5,.5,1)
    if b.inputs['Normal'].is_linked:t.links.new(b.inputs['Normal'].links[0].from_socket,shader.inputs['Normal'])
    t.links.new(shader.outputs[0],t.nodes.get('Material Output').inputs[0])
    return m
panel(-1,diffuse(finish.material('Relief')[0]))
panel(0,diffuse(finish.surface()))
control=finish.surface()
t=control.node_tree
g=next(x for x in t.nodes if x.type=='MATH' and x.operation=='SUBTRACT')
t.links.new(g.inputs[1].links[0].from_socket,g.outputs[0].links[0].to_socket)
panel(1,diffuse(control))
s.render.filepath=str(TEMP/'side_light.png')
bpy.ops.render.render(write_still=True)
img=bpy.data.images.load(s.render.filepath)
raw=np.empty(len(img.pixels),dtype='f');img.pixels.foreach_get(raw)
x=raw.reshape(360,1536,4)[:,:,0]
variants=np.array([x[8:-8,512*i+6:512*(i+1)-6].ravel() for i in range(3)])
r=np.corrcoef(variants)[0]
print('HEIGHT VS NORMAL, REVERSED',r,flush=True)
assert r[1]>.70 and r[1]>r[2]+.25
