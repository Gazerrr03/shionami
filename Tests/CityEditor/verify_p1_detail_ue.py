"""仅在独立的 P1QA 验收副本使用浏览器测试产物，分别导出完整模型和带细节的体块。"""
from pathlib import Path
import json
import os
import sys
import time
import uuid

root=Path(__file__).resolve().parents[2]
if root.drive.upper()!="E:" or not root.name.startswith("LL59_P1QA_") or os.environ.get("LL59_EXPORT_TEST")!=str(root):
    raise RuntimeError("请使用独立 P1QA 副本")
sys.path.insert(0,str(root/"Scripts/LevelControl"))
import live_layout as ll
import placement_review
import whitebox_server as web
import city_detail

out=root/"Saved/CityV4/DetailWeb"
done=root/"Saved/Temp/ExportQA.done"
assert ll.ROOT.resolve()==root/"Saved/LiveLayout/NewMap"
key="rain/architecture/far/skystack/body"
assert not placement_review.planning_context(ll.ROOT)["issues"]
if set(c["id"] for c in ll.read_json(ll.SCENE,{}).get("components",[]))-{key}:
    raise ValueError("请使用没有其他对象的测试副本")
if done.exists():
    done.rename(out/("end_"+uuid.uuid4().hex[:8]))
hub=web.Hub()
history=[]


def ref():
    d=hub.workspace.load()
    return dict(draftId=d["draftId"],revision=d["revision"])


def run(name,expected,edit):
    b=ll.read_json(out/name,{})
    assert b["id"]==key and b["cityDetail"]
    if edit:
        b.update(positionCm=[100,320,0],yawDegrees=15)
        d=hub.workspace.load()
        hub.dispatch("edit",dict(**ref(),opId=uuid.uuid4().hex,
                    versions={key:d["versions"].get(key,0)},put=[b]))
    job=hub.dispatch("export-ue",ref())
    phases=[]
    start=time.monotonic()
    while time.monotonic()-start<490:
        result=hub.dispatch("export-status",{"id":job["id"]})
        if not phases or phases[-1]!=result["phase"]:
            print(name,result["phase"],result.get("message"),flush=True)
            phases.append(result["phase"])
        if result["phase"]=="error":
            raise RuntimeError(result["message"])
        if result["phase"]=="done":
            break
        time.sleep(.06)
    else:
        raise TimeoutError("导出未完成")
    receipt=ll.read_json(ll.ROOT/"asset-material-result.json",{})
    bp=ll.read_json(ll.RECEIPT,{})
    assert receipt["requestId"]==bp["requestId"]==result["requestId"]
    assert receipt["cityDetailBuildings"]==1 and receipt["cityDetailInstances"]==expected,receipt
    assert receipt["cityDetailBatches"]>0
    assert (receipt["cityInstances"]==expected)==(b["cityDetail"]["mode"]=="complete")
    d=city_detail.read(b["cityDetail"]["digest"],full=True)
    material=city_detail.published(d)
    history.append(dict(mode=d["mode"],phases=phases,result=result,receipt=receipt,hulls=material["hulls"],
                        meshes=len(material["assets"]),differenceCm=material["maxErrorCm"]))
    ll.atomic(out/"UEResults.json",history)


try:
    run("Building.json",101,True)
    run("OverlayBuilding.json",8,True)
    run("OverlayBuilding.json",8,False)
    assert "detail" not in history[-1]["phases"]
    print("DETAIL_PIPELINE_PASS",flush=True)
finally:
    done.touch()
