"""从 RUV1 实测缓冲中导出原楼之外的街区白模。复用建筑预览的逐网格解码协议。"""
import argparse
import json
from pathlib import Path
from collections import defaultdict

import numpy as np

import preview_models as source

OUTPUT = source.OUTPUT.with_name("city_context.js")


def generate(folder):
    uv = source.uv
    db = uv.read(folder / "buffers.json")
    source.check(db["ok"] and not db["offline"] and db["engine"].startswith("5.9."), "需要 UE 5.9 的实测缓冲")
    source.check(db["recipeHash"] == uv.sha(source.SAMPLE), "场景清单变动，请重新导出 RUV1")
    parts = {p["id"]: p for p in db["parts"]}
    refs = defaultdict(list)
    for c in uv.read(source.SAMPLE)["components"]:
        name = c["id"]
        # 气象粒子和包裹全城的天空球在白模中会遮挡街区。
        if name.startswith("rain/weather/"):
            continue
        if name.startswith("rain/architecture/") and not name.startswith("rain/architecture/site/"):
            continue
        refs[c["assetPath"]].append(c)
    payload = {}
    maximum, count = 0., 0
    base = dict(source.FIXED)
    for path, items in sorted(refs.items()):
        row = db["meshes"][path]
        asset = source.ROOT / "Content" / (path.split(".")[0].removeprefix("/Game/") + ".uasset")
        source.check(uv.sha(asset) == row["sourceHash"], "来源已变更 " + path)
        mesh = uv.load(folder / row["file"], row["sha256"])[0]
        origin = items[0]["sourceOriginCm"]
        try:
            for slot in row["slots"]:
                name = slot.split(".")[-1]
                shade = 1 if name == "MI_Rain_Asphalt" else 2 if name == "MI_Rain_Sidewalk" else 0
                source.FIXED[name] = ("#FFFFFF", shade)
            payload[path], centered, triangles = source.encode(path, mesh, row["slots"], origin, {}, [])
        finally:
            source.FIXED.clear()
            source.FIXED.update(base)
        count += triangles
        for c in items:
            source.check(c["sourceOriginCm"] == origin, "同网格原点不一致 " + c["id"])
            # 平面标线等薄片的缩放参照尺寸按执行器规则至少为 1 cm，顶点仍用真实厚度。
            source.check(np.allclose(c["sourceSizeCm"], np.maximum(1, np.ptp(mesh.positions.astype(float), axis=0)), rtol=1e-7, atol=.001),
                         "原生尺寸改变 " + c["id"])
            maximum = max(maximum, source.verify_pose(parts[c["id"]], c, mesh.positions, centered))
    js = "/* 由 ArtSource/CityEditor/preview_context.py 从 UE 5.9 LOD0 导出。1 路面，2 人行道。 */\n"
    js += source.JS[source.JS.index("(function ()"):].replace("CityOriginal", "CityContext")
    data = js.replace("__PACKED__", json.dumps(payload, indent=2)).encode("utf8")
    print(f"街区 {sum(map(len, refs.values()))} 件，{len(refs)} 网格，{count} 三角面，"
          f"最大偏差 {maximum:.7f} cm，共 {len(data)} 字节。")
    return data


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--buffers", type=Path, default=source.DEFAULT_BUFFERS)
    parser.add_argument("--verify", action="store_true")
    args = parser.parse_args()
    data = generate(args.buffers)
    if args.verify:
        source.check(OUTPUT.read_bytes().replace(b"\r\n", b"\n") == data, "city_context.js 已过期")
    else:
        OUTPUT.write_bytes(data)
