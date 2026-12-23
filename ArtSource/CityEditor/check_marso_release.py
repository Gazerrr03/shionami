"""把隔离编辑器的重开检查和正式发布文件逐一对应。只读 Content，不拷贝资源。"""
import argparse
import json
from pathlib import Path

from check_facade_ue import require, sha

PROJECT = Path(__file__).resolve().parents[2]


def collect(qa, target):
    require(qa.drive.upper()=="E:" and qa.name.startswith("LL59_ExportQA_"),qa)
    def read(name):
        obj = json.loads((qa/"Saved/CityV2/Marso"/(name+".json")).read_text("utf-8"))
        require(obj["ok"] and obj["stage"]==name and obj["engine"].startswith("5.9."),name)
        return obj
    meshes,materials,check = map(read,("meshes","materials","check"))
    source = PROJECT/"ArtSource/CityEditor"
    manifest = json.loads((source/"FacadeMeshes.json").read_text("utf-8"))["assets"]
    require(set(manifest)==set(check["meshes"])==set(check["instances"]) and len(manifest)==14,
            "目录、网格、材质实例 ID 不完整")
    require(check["switch"]==materials["switch"] and check["switch"]["defaultUV"]==0
            and check["switch"]["marsoUV"]==1,"父材质转接被更改")
    assets,files = {},{}
    def record(path):
        rel = Path("Content")/(path.split(".")[0].removeprefix("/Game/")+".uasset")
        digest = sha(qa/rel)
        require(digest==sha(target/rel),("文件不符",rel))
        files[rel.as_posix()] = digest
    record("/Game/SenseiMaterials/Materials/M_BlendMaster")
    for key,row in manifest.items():
        m,inst = check["meshes"][key],check["instances"][key]
        require(m["sourceHash"]==meshes["meshes"][key]["sourceHash"]==row["sha256"] and
                m["uvChannels"]==2 and m["fullUV"] and m["renderDataChecked"],key)
        require(row["marso"]["sourceHash"]==sha(source/"MarsoUV"/(key+".json")),key)
        require(m["maxUVRatio"]<1.001 and m["marso"]["maxUVRatio"]<1.001 and
                max(m["maxUVError"],m["marso"]["maxUVError"])<1.e-6,key)
        require(inst["source"]==materials["instances"][key]["source"],key)
        for suffix,digest in inst["source"]["sha256"].items():
            require(digest==sha(source/"Marso"/key/(suffix+".png")),(key,suffix))
        record(m["assetPath"])
        record(inst["path"])
        for texture in inst["used"]:
            record(texture)
        assets[key] = {**inst,"mesh":m["assetPath"],"triangles":m["triangles"],"hulls":m["convexCount"],
                       "maxStretch":[m["maxUVRatio"],m["marso"]["maxUVRatio"]],
                       "maxError":[m["maxUVError"],m["marso"]["maxUVError"]]}
    require(len(files)==71,("应有 14 网格、14 实例、42 纹理及 1 个母材质",len(files)))
    return dict(engine=check["engine"],scope="published" if target==PROJECT else "QA",
                switch=check["switch"],modules=assets,files=files)


if __name__=="__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("qa",type=Path)
    parser.add_argument("--published",action="store_true",help="额外检查主工程的 71 个文件")
    args = parser.parse_args()
    qa = args.qa.resolve()
    result = collect(qa,PROJECT if args.published else qa)
    out = PROJECT/"Saved/CityV2/Export"/("Marso-"+result["scope"]+".json")
    out.parent.mkdir(parents=True,exist_ok=True)
    out.write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding="utf-8")
    print("MARSO VERIFIED",result["scope"],len(result["modules"]),len(result["files"]),out)
