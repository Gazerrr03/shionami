"""河岸街坊独立工程专项验证。所有运行文件只放在 Saved/Temp 下。"""

from concurrent.futures import ThreadPoolExecutor
import http.client
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import threading
import time
import unittest
from unittest.mock import patch
import uuid

ROOT = Path(__file__).resolve().parents[2]
CONTROL = ROOT / "Scripts/LevelControl"
sys.path.insert(0, str(CONTROL))
sys.path.insert(0, str(Path(__file__).resolve().parent))
from CityPlanning import kernel
from CityPlanning.project import Project, Rejected, SAMPLE, MAP_NAME, MAP_PACKAGE, objects
from CityPlanning.server import CityServer, PREFIX, QADisplay, existing_session
from phase1_ue_bridge import Display

SAMPLE_DATA = json.loads(SAMPLE.read_text(encoding="utf-8"))


class Isolated(unittest.TestCase):
    def setUp(self):
        work = ROOT / "Saved/Temp"
        work.mkdir(parents=True, exist_ok=True)
        directory = tempfile.TemporaryDirectory(dir=work, prefix="city-phase1-")
        self.addCleanup(directory.cleanup)
        self.root = Path(directory.name)

    def request(self, revision=12, **more):
        return dict(protocol="city/1", scope=MAP_NAME, projectId="sample-river",
                    baseRevision=revision, opId=uuid.uuid4().hex, **more)

    def trial(self, revision=12, **updates):
        return {**SAMPLE_DATA["request"], **self.request(revision), **updates}


class Transactions(Isolated):
    def setUp(self):
        super().setUp()
        self.p = Project(self.root)
        self.run_op = self.p.dispatch

    def reject(self, code, route, req):
        with self.assertRaises(Rejected) as e:
            self.run_op(route, req)
        self.assertEqual(e.exception.info["code"], code)
        self.assertTrue({"message", "objectIds", "locationCm", "remedy"} <= e.exception.info.keys())

    def test_sample_and_reopen(self):
        initial = self.p.snapshot()["project"]
        self.assertEqual(initial["mapName"], MAP_NAME)
        self.assertEqual(initial["mapPackage"], MAP_PACKAGE)
        before = self.p.path.read_bytes()
        req = self.trial()
        preview = self.run_op("preview", req)
        self.assertEqual(self.run_op("preview", req), preview)
        self.reject("OP_CONFLICT", "preview", dict(req, seed=30))
        for field, expected in SAMPLE_DATA["expected"].items():
            if field != "previewId":
                self.assertEqual(preview[field], expected, field)
        self.assertEqual(before, self.p.path.read_bytes())
        commit = self.request(action="commit", previewId=preview["previewId"])
        self.reject("OUTSIDE_SELECTION", "commit", dict(commit, targetIds=["zone-west"]))
        result = self.run_op("commit", commit)
        self.assertEqual(result["project"]["revision"], 13)
        self.assertEqual(result["project"]["areas"], initial["areas"])
        self.assertEqual(result["ueSubmissions"], 0)
        self.assertEqual(result["undoStepsAdded"], 1)
        self.assertEqual(self.run_op("commit", commit), result)
        self.reject("OP_CONFLICT", "commit", dict(commit, previewId="other"))
        self.reject("STALE_BASE", "commit", self.request(previewId=preview["previewId"]))
        reopened = Project(self.root)
        self.assertEqual(reopened.snapshot(), result)
        self.assertEqual(reopened.dispatch("commit", commit), result)
        undone = reopened.dispatch("undo", self.request(13))
        self.assertEqual(undone["project"]["results"], {})
        self.assertEqual(undone["project"]["revision"], 14)
        self.assertTrue(undone["canRedo"])
        self.assertEqual(len(undone["project"]["deleted"]), 12)
        restored = self.run_op("redo", self.request(14))
        self.assertEqual(restored["project"]["revision"], 15)
        self.assertEqual(restored["project"]["results"], result["project"]["results"])
        self.assertFalse(restored["project"]["deleted"])
        self.assertEqual(reopened.dispatch("commit", commit), result)
        self.assertEqual(reopened.snapshot(), restored)

    def test_invalid_targets_rules_limits(self):
        for code, fields in [
            ("WRONG_SCOPE", dict(scope="different-world")),
            ("WRONG_SCOPE", dict(projectId="unrelated")),
            ("STALE_RULE", dict(ruleVersion=2)),
            ("STALE_BASE", dict(baseRevision=11)),
            ("OUTSIDE_SELECTION", dict(targetIds=["zone-east", "zone-west"])),
            ("LOCKED", dict(targetIds=["passage"])),
            ("LOCKED", dict(targetIds=["shop-old"])),
            ("LOCKED", dict(protectIds=["zone-east"])),
            ("INVALID_INPUT", dict(through="full")),
            ("INVALID_INPUT", dict(overrides={"maxFar": 100})),
            ("INVALID_INPUT", dict(overrides={"floors": True})),
            ("INVALID_INPUT", dict(overrides={"floors": 2.5})),
            ("OUTSIDE_SELECTION", dict(overrides={"depthCm": 2700})),
            ("OUTSIDE_SELECTION", dict(replaceIds=["shop-old"])),
            ("INVALID_INPUT", dict(actor="foreign"))]:
            with self.subTest(code=code, fields=fields):
                self.reject(code, "preview", self.trial(**fields))
        for overrides, code in [({"floors": 5}, "FAR_EXCEEDED"), ({"depthCm": 1700}, "COVERAGE_EXCEEDED")]:
            preview = self.run_op("preview", self.trial(overrides=overrides))
            self.assertFalse(preview["commitAllowed"])
            self.assertEqual(preview["issues"][0]["code"], code)
            self.assertEqual(len(preview["generated"]), 6)
            self.reject(code, "commit", self.request(previewId=preview["previewId"]))
        self.assertEqual(self.p.snapshot()["project"]["revision"], 12)
        self.assertFalse(self.p.snapshot()["canUndo"])

    def test_cancel_replace_expire(self):
        frozen = self.p.path.read_bytes()
        p1 = self.run_op("preview", self.trial())
        p2 = self.run_op("preview", self.trial(overrides={"floors": 3}))
        self.reject("INVALID_PREVIEW", "commit", self.request(previewId=p1["previewId"]))
        cancel = self.request(previewId=p2["previewId"])
        self.assertTrue(self.run_op("cancel", cancel)["cancelled"])
        self.assertEqual(self.run_op("cancel", cancel)["previewId"], p2["previewId"])
        self.reject("INVALID_PREVIEW", "commit", self.request(previewId=p2["previewId"]))
        with patch("CityPlanning.project.TTL_SECONDS", -1):
            p3 = self.run_op("preview", self.trial())
        self.reject("EXPIRED_PREVIEW", "commit", self.request(previewId=p3["previewId"]))
        self.assertEqual(frozen, self.p.path.read_bytes())

    def test_replacement_scope_and_history(self):
        east = self.run_op("preview", self.trial())
        self.run_op("commit", self.request(previewId=east["previewId"]))
        self.reject("OUTSIDE_SELECTION", "preview", self.trial(13))
        ids = sorted(objects(east))
        self.reject("OUTSIDE_SELECTION", "preview", self.trial(13, replaceIds=ids[:-1]))
        west = self.run_op("preview", self.trial(13, targetIds=["zone-west"], protectIds=["zone-east"]))
        original = self.run_op("commit", self.request(13, previewId=west["previewId"]))
        self.assertEqual(west["metrics"]["buildingCount"], 4)
        revised = self.run_op("preview", self.trial(14, replaceIds=ids, through="parcel"))
        self.assertEqual(len(revised["removedIds"]), 6)
        self.assertEqual(revised["metrics"]["buildingCount"], 0)
        adopted = self.run_op("commit", self.request(14, previewId=revised["previewId"]))
        self.assertEqual(original["project"]["results"]["zone-west"], adopted["project"]["results"]["zone-west"])
        self.assertEqual(adopted["removedIds"], revised["removedIds"])
        self.assertEqual(self.run_op("undo", self.request(15))["project"]["results"], original["project"]["results"])
        self.run_op("lock", self.request(16, targetIds=["zone-east"], locked=True))
        self.reject("NO_HISTORY", "redo", self.request(17))
        self.reject("LOCKED", "preview", self.trial(17, replaceIds=ids))
        self.reject("LOCKED", "lock", self.request(17, targetIds=["shop-old"], locked=False))
        self.run_op("lock", self.request(17, targetIds=["zone-east"], locked=False))
        self.assertTrue(self.run_op("preview", self.trial(18, replaceIds=ids))["commitAllowed"])

    def test_late_task_and_concurrent_changes(self):
        # 让首个求解精确停在前后台切换点，验证写锁已释放，不靠等待时长制造竞态。
        real = kernel.solve
        for trigger in ("cancel", "supersede", "lock"):
            started, go = threading.Event(), threading.Event()
            req = self.trial(overrides={"floors": 2})

            def delayed(area, rules, through):
                if rules["floors"] == 2:
                    started.set()
                    self.assertTrue(go.wait(5))
                return real(area, rules, through)

            with patch.object(kernel, "solve", delayed), ThreadPoolExecutor(1) as pool:
                job = pool.submit(self.run_op, "preview", req)
                try:
                    self.assertTrue(started.wait(5))
                    if trigger == "cancel":
                        self.run_op("cancel", self.request(previewOpId=req["opId"]))
                    elif trigger == "supersede":
                        self.run_op("preview", self.trial())
                    else:
                        self.run_op("lock", self.request(targetIds=["zone-west"], locked=True))
                finally:
                    go.set()
                with self.assertRaises(Rejected) as error:
                    job.result(timeout=5)
                expected = "STALE_BASE" if trigger == "lock" else "SUPERSEDED"
                self.assertEqual(error.exception.info["code"], expected)

    def test_two_writers(self):
        other = Project(self.root)
        p1 = self.run_op("preview", self.trial())
        p2 = other.dispatch("preview", self.trial(overrides={"floors": 3}))

        def write(project, preview):
            try:
                return project.dispatch("commit", self.request(previewId=preview["previewId"]))["project"]["revision"]
            except Rejected as error:
                return error.info["code"]

        with ThreadPoolExecutor(2) as pool:
            jobs = [pool.submit(write, project, p) for project, p in [(self.p, p1), (other, p2)]]
        self.assertCountEqual([j.result() for j in jobs], [13, "STALE_BASE"])


class Loopback(Isolated):
    def setUp(self):
        super().setUp()
        self.server = CityServer(self.root)
        thread = threading.Thread(target=self.server.serve_forever, args=(.02,), daemon=True)
        thread.start()
        self.addCleanup(thread.join, 2)
        self.addCleanup(self.server.server_close)
        self.addCleanup(self.server.shutdown)

    def fetch(self, path, data=None, **headers):
        conn = http.client.HTTPConnection("127.0.0.1", self.server.server_port, timeout=5)
        try:
            if data is None:
                conn.request("GET", path, headers=headers)
            else:
                default = {"Content-Type": "application/json", "X-Layout-Token": self.server.token}
                conn.request("POST", PREFIX+path, json.dumps(data), {**default, **headers})
            response = conn.getresponse()
            body = response.read()
            return response.status, body if data is None else json.loads(body)
        finally:
            conn.close()

    def test_http_boundaries(self):
        status, page = self.fetch("/?project=river")
        self.assertEqual(status, 200)
        self.assertIn(b"/app.js", page)
        self.assertNotIn(self.server.token.encode(), page)
        self.assertEqual(self.fetch("/city.css")[0], 200)
        for path in ["/../project.py", "/%2e%2e/server.py", "/session.json", "/unknown.js"]:
            self.assertEqual(self.fetch(path)[0], 404)
        self.assertEqual(self.fetch("snapshot", {}, **{"X-Layout-Token": "invalid"})[0], 403)
        self.assertEqual(self.fetch("snapshot", {}, Origin="http://untrusted.invalid")[0], 403)
        self.assertEqual(self.fetch("snapshot", {}, Host="foreign.invalid")[0], 403)
        self.assertEqual(self.fetch("snapshot", {}, **{"X-Layout-Scope": "different-world"})[0], 409)
        self.assertEqual(self.fetch("snapshot", {"x": "z" * 140000})[0], 413)
        self.assertEqual(self.fetch("snapshot", {"x": float("inf")})[0], 400)
        self.assertEqual(self.fetch("capabilities", {})[1]["ueConnected"], False)
        self.assertEqual(self.fetch("display", self.request())[1]["code"], "UE_OFFLINE")
        self.assertEqual(self.fetch("publish", {})[0], 404)
        self.assertEqual(self.fetch("polyline", dict(pointsCm=[[0, 0], [0, 400], [300, 400]], atCm=500))[1]["pointCm"], [100, 400])
        self.assertEqual(self.fetch("polyline", dict(pointsCm=[[0, 0]] * 513))[0], 409)
        self.assertEqual(self.fetch(PREFIX + "events")[0], 403)

    def test_sse_and_reconnect(self):
        def subscribe():
            conn = http.client.HTTPConnection("127.0.0.1", self.server.server_port, timeout=5)
            self.addCleanup(conn.close)
            conn.request("GET", PREFIX + "events?token=" + self.server.token + "&scope=" + MAP_NAME)
            stream = conn.getresponse()
            self.addCleanup(stream.close)
            self.assertEqual(stream.status, 200)
            return stream

        def read(stream):
            number = int(stream.readline().split(b": ")[1])
            value = json.loads(stream.readline().split(b": ", 1)[1])
            self.assertEqual(stream.readline(), b"\n")
            self.assertEqual(number, value["revision"])
            return value

        stream = subscribe()
        self.assertEqual(read(stream)["revision"], 12)
        status, preview = self.fetch("preview", self.trial())
        self.assertEqual(status, 200)
        _, adopted = self.fetch("commit", self.request(previewId=preview["previewId"]))
        event = read(stream)
        self.assertEqual(event["type"], "commit")
        self.assertEqual(event["snapshot"], adopted)
        self.assertEqual(read(subscribe())["snapshot"], adopted)

    def simulated_bridge(self):
        """只模拟引擎渲染。使用正式测试图接收端复算、验收并写回执。"""
        self.qa = self.root / "mock-world"
        aliases = patch.multiple("CityPlanning.server", DEFAULT_DATA=self.root, QA_PATH=self.qa, QA_TIMEOUT=1)
        aliases.start()
        self.addCleanup(aliases.stop)
        self.server.display = QADisplay(self.root)

        def atomic(path, data):
            temp = path.with_suffix(".pending")
            temp.write_text(json.dumps(data), encoding="utf-8")
            temp.replace(path)

        def render(boxes):
            return [dict(id=b["id"], positionCm=b["positionCm"], sizeCm=b["sizeCm"], errorCm=0)
                    for b in boxes]

        self.bridge = Display(self.qa, SAMPLE_DATA, render, atomic)
        self.bridge.signal(True)

    def send_to_bridge(self, data):
        with ThreadPoolExecutor(1) as pool:
            request = pool.submit(self.fetch, "display", data)
            while not request.done():
                self.bridge.poll(force=True)
                time.sleep(.01)
            return request.result()

    def test_display_simulated(self):
        self.simulated_bridge()
        self.assertTrue(self.fetch("capabilities", {})[1]["ueConnected"])
        self.assertFalse(QADisplay(self.root / "other").ready())
        self.assertEqual(self.fetch("display", self.request(results={}))[1]["code"], "INVALID_INPUT")
        self.assertEqual(self.fetch("display", self.request(13))[1]["code"], "STALE_BASE")
        self.assertEqual(self.fetch("display", self.request(previewId="expired"))[1]["code"], "INVALID_PREVIEW")
        invalid = self.fetch("preview", self.trial(overrides={"floors": 5}))[1]
        self.assertEqual(self.fetch("display", self.request(previewId=invalid["previewId"]))[1]["code"], "FAR_EXCEEDED")
        self.assertFalse((self.qa / "preview.json").exists())
        before = self.server.project.path.read_bytes()
        self.assertEqual(self.send_to_bridge(self.request())[1]["buildingCount"], 0)
        east = self.fetch("preview", self.trial())[1]
        show = self.request(previewId=east["previewId"])
        status, result = self.send_to_bridge(show)
        self.assertEqual(status, 200)
        self.assertTrue(result["ok"])
        self.assertEqual(result["buildingCount"], 6)
        self.assertNotIn(self.bridge.session, json.dumps(result))
        self.assertEqual(before, self.server.project.path.read_bytes())
        last = (self.qa / "preview.json").read_bytes()
        self.assertEqual(self.fetch("display", show)[1], result)
        self.assertEqual(last, (self.qa / "preview.json").read_bytes())
        self.assertEqual(self.fetch("commit", self.request(previewId=east["previewId"]))[0], 200)
        self.assertEqual(self.send_to_bridge(self.request(13))[1]["buildingCount"], 6)
        west = self.fetch("preview", self.trial(13, targetIds=["zone-west"], protectIds=["zone-east"]))[1]
        self.assertEqual(self.send_to_bridge(self.request(13, previewId=west["previewId"]))[1]["buildingCount"], 10)
        parcels = self.fetch("preview", self.trial(13, replaceIds=sorted(objects(east)), through="parcel"))[1]
        self.assertEqual(self.send_to_bridge(self.request(13, previewId=parcels["previewId"]))[1]["buildingCount"], 0)
        self.assertEqual(self.server.project.snapshot()["project"]["revision"], 13)

    def test_display_rejects_unverified_receipt(self):
        self.simulated_bridge()
        fake = self.server.display.read("ready.json")
        for wrong in (dict(at=time.time()-12), dict(mapPackage="/Game/Other"), dict(ready=False)):
            self.bridge.atomic(self.qa / "ready.json", {**fake, **wrong})
            self.assertFalse(self.fetch("capabilities", {})[1]["ueConnected"])
            self.assertEqual(self.fetch("display", self.request())[1]["code"], "UE_OFFLINE")
        self.bridge.signal(True)
        east = self.fetch("preview", self.trial())[1]
        self.bridge.render = lambda boxes: [
            dict(id=b["id"], positionCm=[0, 0, 0], sizeCm=b["sizeCm"], errorCm=0) for b in boxes]
        status, result = self.send_to_bridge(self.request(previewId=east["previewId"]))
        self.assertEqual(status, 409)
        self.assertEqual(result["code"], "RECEIPT_MISMATCH")
        # 默认参数在定义时就已绑定。仅缩短此实例等待模拟回执的时间。
        display = self.server.display
        receive = display.receive
        with patch.object(display, "receive", lambda packet: receive(packet, timeout=.15)):
            self.assertEqual(self.fetch("display", self.request())[1]["code"], "RECEIPT_TIMEOUT")

    def test_display_survey_preserves_scene(self):
        self.simulated_bridge()
        east = self.fetch("preview", self.trial())[1]
        self.assertEqual(self.send_to_bridge(self.request(previewId=east["previewId"]))[1]["buildingCount"], 6)
        previous = self.bridge.measured
        survey = dict(pointsCm=[[0, 0], [0, 400], [300, 400]], atCm=500)
        invalid = [self.request(survey=survey, previewId=east["previewId"]),
                   self.request(survey={**survey, "pointCm": [9, 9]}),
                   self.request(survey={**survey, "pointsCm": [[0, 0]] * 513}),
                   self.request(survey={**survey, "atCm": "500"})]
        for data in invalid:
            self.assertEqual(self.fetch("display", data)[1]["code"], "INVALID_INPUT")
        status, result = self.send_to_bridge(self.request(survey=survey))
        self.assertEqual(status, 200)
        self.assertEqual(result["buildingCount"], 6)
        self.assertEqual(result["survey"]["pointCm"], [100, 400])
        self.assertEqual(result["survey"]["errorCm"], 0)
        self.assertIs(self.bridge.measured, previous)
        packet = self.server.display.read("preview.json")
        self.assertNotIn("results", packet)
        self.assertEqual(packet["survey"]["pointCm"], [100, 400])
        self.assertNotIn(self.bridge.session, json.dumps(result))
        self.assertEqual(self.server.project.snapshot()["project"]["revision"], 12)


@unittest.skipUnless(os.name == "nt", "Windows 本机入口")
class Reuse(Isolated):
    def test_second_launch(self):
        args = [sys.executable, "-B", "-X", "utf8", str(CONTROL / "city_server.py"), "--root", str(self.root)]
        process = subprocess.Popen(args, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                                   creationflags=subprocess.CREATE_NO_WINDOW)
        try:
            for _ in range(100):
                if (self.root / "session.json").is_file() or process.poll() is not None:
                    break
                time.sleep(.05)
            self.assertIsNone(process.poll())
            session = existing_session(self.root)
            result = subprocess.run(args, capture_output=True, timeout=10, creationflags=subprocess.CREATE_NO_WINDOW)
            self.assertEqual(result.returncode, 0)
            self.assertNotIn(session["token"].encode(), result.stdout + result.stderr)
            self.assertEqual(existing_session(self.root)["port"], session["port"])
        finally:
            process.terminate()
            process.wait(5)


if __name__ == "__main__":
    unittest.main(verbosity=2)
