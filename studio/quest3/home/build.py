"""Build only the revised home. Run from the workspace root, never save over the library."""
import sys,os,json
from pathlib import Path
HERE=Path(__file__).resolve().parent
ROOT=HERE.parents[2]
os.chdir(ROOT)
sys.path[:0]=[str(HERE),str(HERE.parents[1])]
import bpy
from mesh import parts,assemble,export,solid_paint,studio_view,V
from survey import validate
from adapt import adapt,keep_source_uv
import wing,shading

fast='draft' in sys.argv
bpy.context.preferences.filepaths.save_version=0
Path("output/quest3/home").mkdir(exist_ok=True,parents=True)
validate(bpy.data.filepath)
uv=adapt(bpy.context.scene)
# Full reset drops the sample's Tokyo district, camera tracks, linked compositor,
# colliders and previous light rig. 'parts' owns an in-memory copy of the house.
bpy.ops.wm.read_factory_settings(use_empty=True)
scene=bpy.context.scene
scene.name="Tide | Kagurazaka"
wing.build()
mat=solid_paint()
assemble(mat)
shading.print_uvs()
if not fast:shading.bake_occlusion()

# Retain the original outdoor meshes and named interaction pivots verbatim,
# already detailed and occlusion-baked in the previous art source.
keep={"BlueMug","Furin","Guitar","Shio | Balcony","Shio | Drying rail","Studio | Desk"}
keep.update("Living | "+s for s in ["Bay windows","Reading lamp","Sofa","Stereo","Table and tea","Woven rug"])
with bpy.data.libraries.load(str(ROOT/"studio/Shionami.blend"),link=False) as (src,dest):
 dest.objects=[n for n in src.objects if n.startswith(("Bay | ","Town | ","Garden | ")) or n in keep]
original=bpy.data.collections.new("Island  /  Preserved")
scene.collection.children.link(original)
for obj in dest.objects:
 if not obj or obj.type!="MESH":continue
 original.objects.link(obj)
 obj.data.materials.clear()
 obj.data.materials.append(mat)
 for face in obj.data.polygons:face.material_index=0
assert not keep-set(scene.objects.keys()),keep-set(scene.objects.keys())
print("Retained",len(original.objects),flush=True)
bpy.context.view_layer.update()
export(ROOT/".work/kagurazaka.glb")
keep_source_uv(uv)

def shot(name,eye,focus,lens=28):
 data=bpy.data.cameras.new(name)
 obj=bpy.data.objects.new(name,data)
 scene.collection.objects.link(obj)
 obj.location=eye
 obj.rotation_euler=(V(focus)-V(eye)).to_track_quat("-Z","Y").to_euler()
 data.lens=lens
 data.clip_start=.035
 return obj
def light(name,kind,pos,target,energy,color,size):
 data=bpy.data.lights.new(name,kind)
 obj=bpy.data.objects.new(name,data)
 scene.collection.objects.link(obj)
 obj.location=pos
 obj.rotation_euler=(V(target)-V(pos)).to_track_quat("-Z","Y").to_euler()
 data.energy=energy
 data.color=color
 if kind=="SUN":data.angle=size
 if kind=="AREA":data.size=size
 if kind=="POINT":data.shadow_soft_size=size

scene.camera=shot("01 | Dining eye",(.003,-.253,4.475),(1.824,-1.938,4.055),23)
shot("02 | Kitchen",(.334,-1.286,4.469),(2.456,2.728,4.206),23)
shot("03 | Gallery",(3.325,1.065,6.671),(1.736,-2.62,4.212),21)
shot("04 | Approach",(5.831,-18.682,3.332),(.021,-.50,4.725),30)
shot("05 | Workshop",(3.533,.604,1.56),(.4,1.399,1.1),22)
light("West","SUN",(-4.45,-8.47,2.92),(0,0,0),6.1,(1,.72,.441),.031)
light("Bay","AREA",(1.2,-3.326,5.164),(1.1,1,3),150,(.73,.845,1),4)
light("Window return","AREA",(-4.1,-1.684,4.967),(1,1,3),85,(1,.746,.448),3.2)
light("Dining","POINT",(2.708,-2.017,5.04),(0,0,0),58,(1,.654,.275),.19)
light("Counter","AREA",(2.62,2.93,4.77),(2.41,2.765,3.8),42,(1,.784,.482),1.735)
light("Record","POINT",(-3.898,1.491,4.346),(0,0,0),48,(1,.636,.256),.25)
scene.world=bpy.data.worlds.new("Marine sky")
scene.world.use_nodes=True
scene.world.node_tree.nodes.get("Background").inputs[0].default_value=(.53,.68,.932,1)
scene.render.engine="CYCLES"
scene.cycles.samples=12
scene.cycles.use_denoising=True
scene.cycles.max_bounces=4
scene.view_settings.view_transform="AgX"
scene.render.resolution_x=1600
scene.render.resolution_y=900
scene.render.resolution_percentage=100
shading.paint()
shading.panorama()
studio_view()
bpy.ops.file.pack_all()
bpy.ops.wm.save_as_mainfile(filepath=str(ROOT/("studio/quest3/home/Kagurazaka.blend" if not fast else ".work/quest-v2/home/layout.blend")),compress=True)
