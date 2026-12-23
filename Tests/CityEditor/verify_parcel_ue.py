"""把地块编辑器刚刚写入的匿名样例送进隔离 UE 5.9，按楼校验所有模块。"""
import json
from pathlib import Path
from datetime import datetime
import verify_street_v4_runner as runner


def main():
    project = Path(__file__).resolve().parents[2]
    qa = Path("E:/AAA_UE/LiveLayout59_Local/QA/LL59_ExportQA_20261213")
    out = qa/"Saved/StreetQA/StreetReview"/datetime.now().strftime("ParcelV9_%Y%m%d_%H%M%S")
    out.mkdir(parents=True)
    print(out, flush=True)
    source = project/"Saved/CityV4/ParcelFreeV9/Applied.json"
    scene = json.loads(source.read_text(encoding="utf-8"))
    buildings = [b for b in scene["components"] if b.get("cityForm")]
    assert len(buildings)==len(set(b["cityLotId"] for b in buildings))==3
    (out/"Original.json").write_bytes(source.read_bytes())
    owners = {}
    poses = {}
    for i, b in enumerate(buildings,1):
        name = f"Parcel{i}"
        owners[name] = b["id"]
        height = b["sizeCm"][2]
        scale = max(height, b["sizeCm"][0])
        poses[name] = [scale*.55, -scale*1.32, height*.80, -13, 112, 69]
    owners["Area"] = buildings[1]["id"]
    poses["Area"] = [2250,-5540,4020,-27,118,76]
    (out/"PlanCheck.json").write_text(json.dumps(dict(poses=poses,owners=owners,complete=True)),encoding="utf-8")
    runner.run(project,qa,out,False,envelope=True)


if __name__ == "__main__":
    main()
