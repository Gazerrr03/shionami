"""记录 LiveLayout 的起止时间及外部步骤。运行时间由同一会话的真实时钟计算。"""
import argparse
from contextlib import contextmanager
from datetime import datetime, timezone, timedelta
import json
from pathlib import Path
import sys
import time
import uuid

from lgg import IDENTIFIER

ROOT = Path(__file__).resolve().parents[2] / "Saved/LevelControl/Timing"
ZONE = timezone(timedelta(hours=8))


def stamp():
    return datetime.now(ZONE).isoformat(timespec="milliseconds")


class Session:
    def __init__(self, session_id=None, label=None):
        self.id = session_id or (datetime.now(ZONE).strftime("%Y%m%d-%H%M%S-") + uuid.uuid4().hex[:8])
        if not IDENTIFIER.fullmatch(self.id):
            raise ValueError("会话ID须使用小写字母、数字、短横线或下划线，最长48字符")
        self.folder = ROOT / self.id
        self.folder.mkdir(parents=True, exist_ok=True)
        self.state_path = self.folder / "session.json"
        if self.state_path.exists():
            self.state = json.loads(self.state_path.read_text(encoding="utf-8"))
        else:
            if session_id:
                raise ValueError("计时会话不存在")
            self.state = {"label": label or "LiveLayout 关卡协作", "startedAt": stamp(), "startedEpoch": time.time(), "targetSeconds": 120}
            self.save()
            self.record("session_start", 0)

    def save(self):
        self.state_path.write_text(json.dumps(self.state, ensure_ascii=False, indent=2), encoding="utf-8")

    def record(self, operation, seconds, **data):
        event = {"at": stamp(), "sessionId": self.id, "operation": operation,
                 "durationSeconds": round(seconds, 4), "elapsedSeconds": round(time.time() - self.state["startedEpoch"], 4), **data}
        with (self.folder / "operations.jsonl").open("a", encoding="utf-8") as stream:
            stream.write(json.dumps(event, ensure_ascii=False) + "\n")

    @contextmanager
    def timed(self, operation, **data):
        started = time.perf_counter()
        try:
            yield
        except Exception as error:
            self.record(operation, time.perf_counter() - started, ok=False, error=str(error), **data)
            raise
        else:
            self.record(operation, time.perf_counter() - started, ok=True, **data)

    def report(self):
        events = [json.loads(line) for line in (self.folder / "operations.jsonl").read_text(encoding="utf-8").splitlines()]
        total = round(self.state.get("finishedEpoch", time.time()) - self.state["startedEpoch"], 3)
        completed = [event for event in events if "finishedEpoch" not in self.state or event["elapsedSeconds"] <= total + .01]
        summary = {"sessionId": self.id, "elapsedSeconds": total, "targetSeconds": 120, "withinTarget": total <= 120,
                   "timingScope": "从start到完成，包含命令间等待；未预先start时，不含此前AI规划",
                   "firstFrameworkSeconds": next((e["firstFrameworkSeconds"] for e in events if e["operation"] == "framework_published"), None),
                   "slowestOperations": sorted(completed, key=lambda e: e["durationSeconds"], reverse=True)[:8],
                   "postCompletionOperations": [event for event in events if event not in completed],
                   "evidence": str(self.folder), "screenshot": self.state.get("screenshot"), "result": self.state.get("result")}
        (self.folder / "summary.json").write_text(json.dumps(summary, ensure_ascii=False, indent=2), encoding="utf-8")
        return summary


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("op", choices=("start", "note", "report"))
    parser.add_argument("--session")
    parser.add_argument("--label")
    parser.add_argument("--seconds", type=float)
    args = parser.parse_args()
    if args.op != "start" and not args.session:
        parser.error("请指定 --session")
    if args.op == "note" and (args.seconds is None or args.seconds < 0):
        parser.error("note 需要非负 --seconds")
    session = Session(args.session, args.label)
    if args.op == "note":
        session.record(args.label or "external_operation", args.seconds, source="external_tool")
    if args.op == "report" and "finishedEpoch" not in session.state:
        session.state["finishedEpoch"] = time.time()
        session.save()
        session.record("session_end", 0)
    print(json.dumps(session.report(), ensure_ascii=False))


if __name__ == "__main__":
    main()
