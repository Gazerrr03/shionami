"""将一次离屏自动跑图的回执生成可离线查看的同期轨迹报告。"""
import argparse
import json
from pathlib import Path


def read(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def create(receipt, output):
    data = read(receipt)
    if not data.get("ok") or not data.get("run", {}).get("events"):
        raise ValueError("请指定含实际跑图记录的快速搭建回执")
    job = Path(data["log"]).resolve().parent if "log" in data else receipt.resolve().parent
    if job.name != data.get("token") or job.parent.name != "LiveLayoutQuick":
        raise ValueError("未找到对应的离屏任务")
    record, = (job / "State").glob("*/latest-run.json")
    report = read(record)
    run = data["run"]
    if (report.get("geometry") != data["version"] or run != read(record.with_name("latest-autorun.json"))
            or report.get("partialTrail") or not report.get("samples")):
        raise ValueError("轨迹不完整或版本不同")
    events = []
    for row in run["events"]:
        events.append(dict(kind=row["action"], error=row.get("error", ""), point=row["routePoint"],
                           time=row.get("seconds", run["seconds"]), area=row["area"],
                           changed="plannedAction" in row, delta=round(row.get("heightOffsetCm", 0), 1)))
    # 角色记录的首帧是生成时刻，自动控制从下一帧开始。末点取真实命中位置。
    trace = report["samples"]
    offset = trace[min(1, len(trace)-1)]["at"]
    total = run["seconds"]
    if total <= 0:
        raise ValueError("角色尚未移动，请直接查看回执中的能力或起点提示")
    frames = [[round(max(0., p["at"] - offset), 4), *(round(v, 2) for v in p["feet"]), p["pose"]]
              for p in trace if p["at"] - offset < total and not p.get("recoveredTo")]
    last = run["events"][-1]
    if run["status"] == "passed":
        frames.append([total, last["x"], last["y"], last["z"]-90, "Grounded"])
    body = {key: run[key] for key in ("seconds", "meters", "reached", "total", "jumps", "climbs")}
    body.update(ok=run["status"] == "passed", blocks=data["count"], name=run.get("routeName", "白盒"),
                runner=report["runner"], samples=frames, count=len(trace), events=events)
    template = Path(__file__).with_suffix(".html").read_text(encoding="utf-8")
    payload = json.dumps(body, ensure_ascii=False, allow_nan=False, separators=(",", ":")).replace("<", "\\u003c")
    if output.suffix.lower() != ".html":
        raise ValueError("输出文件须为 HTML")
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(template.replace("__DATA__", payload), encoding="utf-8")
    print(f"{len(trace)} 个采样，{len(events)} 个目标，{output}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("receipt", type=Path, help="快速搭建标准输出的 JSON 文件，或离屏任务内的 result.json")
    parser.add_argument("output", type=Path, help="本机报告 HTML")
    args = parser.parse_args()
    create(args.receipt, args.output)
