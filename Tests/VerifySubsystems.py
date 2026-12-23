"""不连接 UE。固定墙体、包、事务和街段样本，测试临时目录在本工程 Saved/Temp 下。"""
import base64
import json
import math
from pathlib import Path
import sys
import tempfile
import threading
import time
import unittest
from unittest.mock import patch

PROJECT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(PROJECT/"Scripts/LevelControl"))
import build_samples
import draft_workspace as work
import kit_registry as kits
import layout_audit
import layout_state as state
import live_layout as ll
import live_layout_mcp as mcp
import street_rules
import unified_layout
import wall_system
import whitebox_server as service


def walls(n):
    return [dict(id=f"bench/{i}", kind="wall", positionCm=[(i%20)*1500, (i//20)*600, 0],
                 sizeCm=[1200, 30, 400], moduleCm=100) for i in range(n)]


def archive(key):
    return base64.b64encode((PROJECT/"Examples"/(key+".zip")).read_bytes()).decode()


class Tests(unittest.TestCase):
    def setUp(self):
        scratch = PROJECT/"Saved/Temp"
        scratch.mkdir(parents=True, exist_ok=True)
        directory = tempfile.TemporaryDirectory(dir=scratch)
        self.addCleanup(directory.cleanup)
        root = Path(directory.name)
        self.enterContext(patch.multiple(ll, ROOT=root, COMMAND=root/"command.json", SCENE=root/"scene.json",
                                         RECEIPT=root/"receipt.json"))
        self.shop = build_samples.shop()
        self.front = self.shop["components"][0]

    def test_reference(self):
        self.assertEqual(self.shop, ll.read_json(PROJECT/"Examples/corner-shop.json", {}))
        html = (PROJECT/"LiveLayout.html").read_text(encoding="utf-8")
        self.assertEqual(self.shop, json.loads(html.split('id="shop-data"')[1].split(">", 1)[1].split("</script>")[0]))
        mesh = ll.compile_scene(self.shop)
        self.assertEqual(len(mesh["parts"]), len(set(p["id"] for p in mesh["parts"])))
        for yaw in (0, 90, -36, 157):
            c = dict(self.front, yawDegrees=yaw, positionCm=[-780, -220, 80])
            holes = wall_system.openings(c, c["sizeCm"])
            self.assertEqual([(h["start"], h["end"]) for h in holes], [(100, 400), (600, 800)])
            parts = ll.expand(c)
            self.assertEqual(len(parts), 6)
            door, = wall_system.door_points(c, c["sizeCm"])
            self.assertLess(math.dist(door["point"], [-780+100*math.cos(math.radians(yaw)),
                                                      -220+100*math.sin(math.radians(yaw)), 80]), .1)
        self.front["openings"][0]["centerCm"] = 350
        with self.assertRaises(ValueError):
            ll.compile_scene(self.shop)

    def test_wall(self):
        ref = {"package": "modern-core", "version": "1.0.0"}
        wall = dict(self.front, openings=self.front["openings"][:1], refinement=ref)
        for length, center, expected in [(1200, 600, [400, 100, 100, 400]), (1200, 700, [400, 200, 400]),
                                          (1400, 700, [400, 200, 400, 200])]:
            wall["openings"][0]["centerCm"] = center
            wall["sizeCm"][0] = length
            solution = wall_system.solve(wall, wall["sizeCm"])
            self.assertEqual([p["size"][0] for p in solution["pieces"] if p["key"].startswith("pier/")], expected)
            self.assertEqual(solution, wall_system.solve(wall, wall["sizeCm"]))
            self.assertTrue(all(not p["collidable"] for p in ll.expand(wall) if p["id"].endswith("/cap")))
        wall["sizeCm"][0] += 37
        self.assertEqual(wall_system.solve(wall, wall["sizeCm"])["gaps"], [dict(startCm=1400, missingCm=37)])
        stats = work.metrics([dict(c, openings=[], refinement=ref) for c in walls(100)])
        self.assertEqual((stats["meshes"], stats["materials"], stats["parts"]), (1, 1, 300))

    def test_catalog(self):
        a, b = archive("modern-core"), archive("modern-frontage")
        builtins = len(unified_layout.library_catalog())
        self.assertGreaterEqual(builtins, 107)
        for i in range(10):
            with self.assertRaises(ValueError):
                kits.manage("install", archive=b)
            kits.manage("install", archive=a)
            kits.manage("install", archive=a)
            kits.manage("install", archive=b)
            self.assertEqual(len(unified_layout.library_catalog()), builtins+6)
            with self.assertRaises(ValueError):
                kits.manage("remove", "modern-core")
            kits.manage("disable", "modern-core")
            self.assertEqual(len(unified_layout.library_catalog()), builtins)
            kits.manage("enable", "modern-core")
            kits.manage("remove", "modern-frontage")
            kits.manage("remove", "modern-core")
        kits.manage("install", archive=a)
        digest = state.revisions()
        raw = base64.b64decode(a).replace(b"4 m", b"9 m")
        with self.assertRaises((ValueError, kits.zipfile.BadZipFile)):
            kits.manage("install", archive=base64.b64encode(raw))
        self.assertEqual(state.revisions(), digest)
        component = unified_layout.library_design("modern-core/wall", [0, 0, 0], "demo")["components"][0]
        ll.atomic(ll.SCENE, {"components": [component]})
        with self.assertRaises(ValueError):
            kits.manage("remove", "modern-core")

    def test_index(self):
        parts = ll.compile_scene({"components": walls(2)})["parts"]
        index = layout_audit.InstanceIndex(parts)
        index.remove(parts[1]["id"])
        index.upsert(dict(parts[0], collidable=False))
        doc = index.serialize("test")
        for key, ref in doc["byId"].items():
            self.assertEqual(doc["groups"][ref["group"]]["ids"][ref["slot"]], key)
        self.assertEqual(index.difference(layout_audit.InstanceIndex(parts))["unchanged"], len(parts)-2)
        self.assertEqual(layout_audit.inspect(self.shop["components"])["issues"], [])

    def test_stream(self):
        w = work.Workspace()
        first = w.snapshot()
        old = dict(draftId=first["draftId"], versions={"a": 0}, opId="1",
                   put=[dict(id="a", kind="line", a=[0, 0, 0], b=[1200, 0, 0])])
        w.perform(old)
        with self.assertRaises(ValueError):
            w.perform(dict(old, opId="old"))
        w.perform(dict(old, versions={"b": 0}, put=[dict(self.front, id="b")], opId="2"))
        w.perform(dict(old, action="undo", opId="3", revision=2))
        w.perform(dict(old, action="redo", opId="4", revision=3))
        self.assertEqual(w.snapshot()["revision"], 4)
        w.perform(dict(old, action="cancel", revision=4))
        with self.assertRaises(ValueError):
            w.perform(dict(old, opId="late", versions={"a": 1}))
        self.assertEqual(work.Workspace().snapshot()["components"], w.snapshot()["components"])

    def test_mcp_http(self):
        server = service.ThreadingHTTPServer(("127.0.0.1", 0), service.Handler)
        self.addCleanup(server.server_close)
        server.hub = service.Hub()
        server.token = service.secrets.token_urlsafe(32)
        ll.atomic(service.connection(), {"port": server.server_port, "token": server.token})
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        self.addCleanup(thread.join)
        self.addCleanup(server.shutdown)
        base = mcp.handle("layout_draft", {})
        key = self.front["id"]
        request = dict(draftId=base["draftId"], opId="first", versions={key: 0}, put=[self.front])
        first = mcp.handle("layout_patch", request)
        self.assertEqual(first["versions"][key], 1)
        self.assertEqual(server.hub.workspace.snapshot()["components"], [self.front])
        with self.assertRaises(ValueError):
            mcp.handle("layout_patch", dict(request, opId="stale"))
        self.assertEqual(mcp.handle("layout_draft", {"ids": [key]})["versions"][key], 1)
        mcp.handle("layout_proposal", dict(action="cancel", draftId=base["draftId"], revision=1))
        with self.assertRaises(ValueError):
            mcp.handle("layout_patch", dict(request, versions={key: 1}, opId="late"))
        self.assertFalse(ll.SCENE.exists())

    def test_receipts(self):
        ll.atomic(ll.SCENE, {"components": walls(80)})
        ll.atomic(ll.ROOT/"editor-status.json", dict(map="NewMap", at=time.time(), executors=1))
        w = work.Workspace()
        key = w.snapshot()["draftId"]
        w.perform(dict(draftId=key, versions={"bench/1": 0}, opId="local", put=[dict(walls(2)[1], yawDegrees=90)]))
        save = ll.atomic
        calls = []

        def fake(path, value):
            save(path, value)
            if path == ll.COMMAND:
                calls.append(len(value["parts"]))
                save(ll.RECEIPT, value)
        with patch.object(ll, "atomic", fake):
            result = w.perform(dict(action="preview", draftId=key, revision=1))
            self.assertEqual(calls, [144])
            preview_id = result["result"]["requestId"]
            ll.atomic(ll.ROOT/"placement-edits.json", {"version": 1, "moves": {}})
            with self.assertRaises(RuntimeError):
                w.perform(dict(action="apply", draftId=key, revision=1, previewId=preview_id))
            self.assertEqual(calls, [144])
            second = w.perform(dict(action="reload", draftId=key, revision=1))["snapshot"]
            base = dict(draftId=second["draftId"], revision=1)
            w.perform(dict(**base, versions={"bench/1": 0}, put=[], remove=["bench/1"], opId="delete"))
            ticket = w.perform(dict(**base, action="preview"))["result"]["ticket"]
            updated = w.perform(dict(**base, action="apply", previewId=ticket["requestId"]))["snapshot"]
            self.assertEqual(len(ll.read_scene()["components"]), 79)
            undo = w.perform(dict(draftId=updated["draftId"], revision=0, action="previous"))["snapshot"]
            self.assertEqual(len(undo["components"]), 80)

    def test_rollback(self):
        ll.atomic(ll.SCENE, self.shop)
        save = ll.atomic
        writes = []

        def fake(path, value):
            save(path, value)
            if path == ll.COMMAND:
                writes.append(value)
                save(ll.RECEIPT, dict(value, parts=[]) if len(writes) == 1 else value)
        with patch.object(ll, "atomic", fake), self.assertRaises(RuntimeError):
            ll.submit({"components": walls(1)}, timeout=.1)
        self.assertEqual(len(writes), 2)
        self.assertEqual(ll.read_scene(), self.shop)
        self.assertEqual(writes[-1]["parts"], ll.compile_scene(self.shop)["parts"])

    def test_lock(self):
        denied = []
        def other():
            try:
                with state.write_lock():
                    pass
            except RuntimeError:
                denied.append(True)
        with state.write_lock():
            thread = threading.Thread(target=other)
            thread.start()
            thread.join()
        self.assertTrue(denied)

    def test_street(self):
        rules = dict(version=1, roads=[dict(id="main", a=[-3000, -765, 0], b=[3000, -765, 0]),
                                      dict(id="side", a=[-1350, -765, 0], b=[-1350, 2600, 0])])
        first = street_rules.generate(rules, [self.front])
        self.assertEqual(first, street_rules.generate(rules, [self.front]))
        self.assertEqual(len(first["junctions"]), 1)
        self.assertTrue(first["lots"])
        self.assertTrue(any("shop/front/entry" in e["reasons"] for e in first["rejected"]))
        self.front["openings"][0]["centerCm"] = 800
        second = street_rules.generate(rules, [self.front])
        self.assertEqual(len(second["trees"]), len(first["trees"])+1)
        index = work.by_id(first["trees"])
        self.assertTrue(all(t == index[t["id"]] for t in second["trees"] if t["id"] in index))
        rules["overrides"] = {"main/left/tree/3000": {"keep": True}}
        rules["exclusions"] = [dict(centerCm=[0, -265], radiusCm=150)]
        self.assertTrue(street_rules.generate(rules, [self.front])["issues"])


if __name__ == "__main__":
    unittest.main(verbosity=2)
