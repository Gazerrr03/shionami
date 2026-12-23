"""在新的 Blender 进程重开母件库和实例文件，验证已保存资产。"""
from pathlib import Path
import sys
import json
import bpy
sys.path.insert(0,str(Path(__file__).resolve().parent))
from facade_common import ROOT, CHECK, KIT, ENV, read, fresh, verify, sha, SOURCE
from facade_common import FAMILIES, asset_catalogs
fresh()
args=sys.argv[sys.argv.index("--")+1:]
lib=ROOT/"library" if args==["--installed"] else CHECK/"library"
if args not in ([],["--installed"]):raise ValueError("unknown mode")
folder=lib/"kits"/KIT
if not args:
    ENV=CHECK/"example"
catalog=read(folder/"catalog.json" if args else CHECK/"catalog.json")
entry=next(x for x in read(lib/"index.json") if x["id"]==KIT)
assert entry["source_sha256"]==sha(SOURCE)
with bpy.data.libraries.load(str(folder/(KIT+".blend")),link=False) as (src,dest):
    assert "10_Kit_Masters" in src.collections and "Marso Kit" in src.texts
    dest.collections=["10_Kit_Masters"]
    dest.texts=["Marso Kit"]
bpy.context.scene.collection.children.link(dest.collections[0])
report=verify(catalog)
cats=asset_catalogs()
previews=set()
for p in catalog["parts"]:
    obj=bpy.data.objects[p["master"]]
    assert obj.asset_data and obj.asset_data.catalog_id==cats[FAMILIES[p["family"]]]
    assert p["label"] in {t.name for t in obj.asset_data.tags}
    icon=obj.preview_ensure()
    assert min(icon.image_size)>=128 and len(icon.image_pixels)>0, (obj.name,tuple(icon.image_size))
    previews.add(tuple(icon.image_pixels[::97]))
assert len(previews)==len(catalog["parts"])
assert (folder/"kit.md").read_text(encoding="utf-8").strip()==bpy.data.texts["Marso Kit"].as_string().strip()
images=[i for i in bpy.data.images if i.name.startswith("T_Rain_")]
assert len(images)==6 and all(i.packed_file and i.size[0]>0 for i in images)
assert len(bpy.data.meshes)==report["masters"] and report["triangles"]==entry["tris"]
assert bpy.ops.wm.open_mainfile(filepath=str(ENV/"MetroFacade.blend"),load_ui=False,use_scripts=False)=={'FINISHED'}
bpy.data.collections["10_Kit_Masters"].hide_render=False
for group in bpy.data.collections["40_Assembly"].children:
    group.hide_render=False
review=verify(catalog,True)
assert report['surfaces']==review['surfaces']
for field in ("geometrySHA256","images","graphs","counts","parts"):
    assert report["pbr"][field]==review["pbr"][field],field
assert review["pbr"]["instances"]==sum(x["linked"] for x in review["examples"])
review.update(checkedLibrary=True,previews=len(previews),categories=len(FAMILIES),packedTextures=len(images),
              previewSHA256=sha(ENV/"corner_shop.png"),libSHA256=sha(folder/(KIT+".blend")),
              assemblySHA256=sha(ENV/"MetroFacade.blend"))
out=CHECK/("installed.json" if args else "reopen.json")
out.write_text(json.dumps(review,indent=2),encoding="utf-8")
print("LL59_REOPENED",review["masters"],review["triangles"],review["maxUVRatio"])
