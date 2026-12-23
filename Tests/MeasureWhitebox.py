"""只测参数编译与 UTF-8 JSON 编码，不包含磁盘、AI、UE 或浏览器。"""
import json
import time

from VerifySubsystems import ll, walls, PROJECT, layout_audit


def measure(scene, preview, detail):
    samples = []
    for i in range(102):
        start = time.perf_counter()
        cmd = ll.compile_scene(scene, preview, detail=detail)
        size = len(json.dumps(cmd, ensure_ascii=False, indent=2).encode())
        if i >= 2:
            samples.append(round((time.perf_counter()-start)*1000, 3))
    samples.sort()
    return dict(parts=len(cmd["parts"]), bytes=size, p50Ms=samples[49], p95Ms=samples[94], maxMs=samples[-1])


if __name__ == "__main__":
    results = dict(samples=100, warmup=2, scenes=[])
    for n in (1, 80, 500):
        scene = {"components": walls(n)}
        results["scenes"].append(dict(walls=n, outline=measure(scene, True, False),
                                      singleDetailed=measure({"components": [scene["components"][0]]}, True, True),
                                      solid=measure(scene, False, False)))
    for n in (100, 500, 1000):
        items = [dict(c, openings=[], refinement=dict(package="modern-core", version="1.0.0")) for c in walls(n)]
        results[f"refined{n}"] = layout_audit.inspect(items)
    ll.atomic(PROJECT/"Saved/Temp/WhiteboxMeasure.json", results)
    print(json.dumps(results, indent=2))
