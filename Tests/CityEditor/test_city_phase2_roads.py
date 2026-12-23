"""独立工程路网、建筑联动、保护和 QA 预览。工程仅在 Saved/Temp 内创建。"""
import unittest
import uuid

from test_city_phase1 import Isolated, MAP_NAME, Project, QADisplay, Rejected, SAMPLE_DATA
from phase1_ue_bridge import Display, road_parts, tree_candidates, validate


class Roads(Isolated):
    def setUp(self):
        super().setUp()
        self.project = Project(self.root)
        self.dispatch = self.project.dispatch
        self.rules = self.dispatch("roadread", {})["rules"]
        self.main = self.rules["roads"][0]

    def trial_road(self, rev=12, **fields):
        return self.dispatch("roadpreview", self.request(rev, rules=self.rules, **fields))

    def adopt(self, trial):
        return self.dispatch("commit", self.request(trial["baseRevision"], previewId=trial["previewId"]))

    def test_reopen_and_clear(self):
        self.assertEqual(self.main["id"], "edge-main")
        initial = self.project.path.read_bytes()
        self.rules["roads"] = []
        canceled = self.trial_road()
        self.dispatch("cancel", self.request(previewId=canceled["previewId"]))
        with self.assertRaises(Rejected):
            self.adopt(canceled)
        self.assertEqual(self.project.path.read_bytes(), initial)
        trial = self.trial_road()
        self.assertEqual(trial["removedIds"], ["edge-main"])
        self.assertEqual(trial["geometry"]["components"], [])
        self.assertEqual(self.project.ticket(trial)[0], "street")
        saved = self.adopt(trial)
        self.assertEqual(saved["project"]["street"], self.rules)
        self.assertEqual(saved["project"]["deleted"]["edge-main"], 13)
        self.assertNotIn("geometry", saved["project"])
        reopened = Project(self.root)
        self.assertEqual(reopened.dispatch("roadread", {})["rules"], self.rules)
        restored = reopened.dispatch("undo", self.request(13))["project"]
        self.assertNotIn("street", restored)
        self.assertEqual(reopened.dispatch("roadread", {})["rules"]["roads"], [self.main])
        self.assertEqual(reopened.dispatch("redo", self.request(14))["project"]["street"], self.rules)

    def test_curve_and_bridge(self):
        self.rules.update(markingStyle={"arrow": {"enabled": True}}, trafficSide="right",
                          terrainSlope={"xPercent": 3, "yPercent": 4})
        self.rules["roads"].extend([
            dict(id="side", a=[3100,-800,0], b=[3100,-5500,0], bikeCm=120),
            dict(id="curve", a=[8000,-800,0], b=[10000,-5500,0], c1=[8000,-2800,0], c2=[9300,-3700,0]),
            dict(id="bridge", a=[500,-1800,500], b=[500,1800,500])])
        reply = self.trial_road()
        self.assertTrue(reply["commitAllowed"], reply["issues"])
        geo = reply["geometry"]
        self.assertEqual(len(geo["junctions"]), 2)
        self.assertEqual(len(geo["connections"]), 2)
        self.assertEqual(len(geo["blocks"]), 0)
        crossing, = reply["crossings"]
        self.assertEqual(crossing["roadIds"], ["bridge", "edge-main"])
        self.assertAlmostEqual(crossing["pointCm"][0], 500)
        self.assertAlmostEqual(crossing["pointCm"][1], -800)
        self.assertEqual(crossing["clearanceCm"], 500)
        slopes = {s["id"]:s["maxPercent"] for s in reply["slopes"]}
        self.assertEqual((slopes["edge-main"], slopes["side"]), (3,4))
        parts = geo["components"]
        self.assertTrue({"signal", "lamp", "arrow", "zebra"} <= {p.get("streetPart") for p in parts})
        self.assertEqual(len(road_parts(parts)), len(parts))
        self.adopt(reply)
        self.assertEqual(Project(self.root).dispatch("roadread", {})["geometry"]["components"], parts)

    def test_traffic_and_enclosure(self):
        ring = [[0,-9100,0], [10800,-9100,0], [10800,-15000,0], [0,-15000,0]]
        self.rules["roads"] = [dict(id=f"r{i}", a=p, b=ring[(i+1)%4]) for i,p in enumerate(ring)]
        geo = self.trial_road()["geometry"]
        self.assertEqual(len(geo["connections"]), 1)
        self.assertEqual(len(geo["blocks"]), 1)
        self.assertTrue(geo["lots"])
        self.rules["roads"].pop()
        opened = self.trial_road()["geometry"]
        self.assertEqual(len(opened["connections"]), 1)
        self.assertFalse(opened["blocks"])

    def test_protected_and_locked(self):
        self.dispatch("lock", self.request(targetIds=["zone-west"], locked=True))
        self.adopt(self.dispatch("preview", self.trial(13)))
        for x, obj in [(900,"shop-old"), (5900,"passage"), (3100,"zone-west"), (6400,"east-b1")]:
            self.rules["roads"] = [dict(id="cut", a=[x,200,0], b=[x,2600,0], widthCm=300, walkCm=200)]
            trial = self.trial_road(14)
            self.assertFalse(trial["commitAllowed"])
            self.assertTrue(any(obj in i["objectIds"] for i in trial["issues"]))
            with self.assertRaises(Rejected):
                self.adopt(trial)

    def test_reverse_collision(self):
        self.rules["roads"] = [dict(id="cut", a=[7600,200,0], b=[7600,2600,0])]
        self.adopt(self.trial_road())
        trial = self.dispatch("preview", self.trial(13))
        self.assertFalse(trial["commitAllowed"])
        self.assertEqual(trial["issues"][0]["code"], "ROAD_COLLISION")

    def test_link_atomic_history(self):
        saved = self.adopt(self.dispatch("preview", self.trial()))
        self.main["a"][1] = self.main["b"][1] = -900
        self.assertFalse(self.trial_road(13)["linkedResults"])
        linked = self.trial_road(13, linkBuildings=True)
        self.assertEqual(linked["linkedResults"]["zone-east"]["rules"]["streetSetbackCm"], 100)
        after = self.adopt(linked)
        self.assertIn("east-b6", after["changedIds"])
        before = self.dispatch("undo", self.request(14))["project"]
        self.assertNotIn("street", before)
        self.assertEqual(before["results"], saved["project"]["results"])
        self.main["a"][1] = self.main["b"][1] = -1150
        self.assertFalse(self.trial_road(15, linkBuildings=True)["commitAllowed"])

    def test_locked_road_and_invalid_rules(self):
        for extra in (dict(widthCm=20), dict(a=[1,2]), dict(id="zone-east"), dict(id="east-b3"),
                      dict(assetPath="/Game/Any"), dict(c1=[2,3,0]), dict(locked=3)):
            self.rules["roads"] = [dict(self.main, **extra)]
            with self.assertRaises(Rejected):
                self.trial_road()
        self.rules["roads"] = [dict(self.main, locked=True)]
        self.adopt(self.trial_road())
        self.rules["roads"] = []
        with self.assertRaises(Rejected) as error:
            self.trial_road(13)
        self.assertEqual(error.exception.info["code"], "LOCKED")
        self.rules["roads"] = [dict(self.main, locked=False)]
        self.adopt(self.trial_road(13))
        stale = self.trial_road(14)
        self.dispatch("lock", self.request(14, targetIds=["zone-west"], locked=True))
        with self.assertRaises(Rejected):
            self.adopt(stale)

    def test_qa_reject_and_replay(self):
        calls = []
        def render(boxes, parts):
            calls.append(parts)
            return [], dict(roadCount=len(parts))
        host = Display(self.root, SAMPLE_DATA, lambda _: [], None, road_render=render)
        def send(rows):
            return host.apply(dict(results={}, mapName=MAP_NAME, session=host.session, revision=13,
                                   requestId=uuid.uuid4().hex, roadComponents=rows))
        parts = self.trial_road()["geometry"]["components"]
        self.assertTrue(send(parts)["ok"])
        self.assertEqual(send(parts)["roadCount"], len(parts))
        for invalid in ([parts[0]]*8001, [parts[0]]*2, [dict(parts[0], positionCm=[0,0,float("nan")])],
                        [dict(parts[0], kind="asset_mesh", planFootprintsCm=[])], [dict(parts[0], role="building")]):
            rejected = send(invalid)
            self.assertFalse(rejected["ok"])
            self.assertEqual(rejected["roadCount"], len(parts))
        self.assertEqual(len(calls), 1)
        self.assertEqual(send([])["roadCount"], 0)

    def test_pcg_receipt_matches_input_and_graph_result(self):
        packet = dict(requestId="test", session="local", revision=12, mapName=MAP_NAME)
        answer = dict(packet, ok=True, measured=[], buildingCount=0, roadCount=1, pcgCount=3,
                      pcgCandidates=12, pcgSeed=19, pcgSpacingCm=1000, pcgTaskId=0,
                      pcgNode="CreatePoints → SelfPruning", pcgDigest="abcde12345678910")
        packet.update(roadComponents=[{}], pcg=dict(enabled=True, spacingCm=1000, seed=19))
        self.assertEqual(QADisplay.verify(answer, packet, {})["pcgTaskId"], 0)
        for key, value in (("pcgSeed", 29), ("pcgSpacingCm", 2000), ("pcgTaskId", None),
                           ("pcgDigest", ""), ("pcgCount", 13), ("pcgNode", None), ("pcgCount", 0)):
            with self.subTest(key=key), self.assertRaises(Rejected):
                QADisplay.verify({**answer, key:value}, packet, {})
        empty = dict(answer, pcgCandidates=0, pcgCount=0, pcgTaskId=None, pcgDigest=None, pcgNode=None)
        self.assertEqual(QADisplay.verify(empty, packet, {})["pcgCount"], 0)
        packet["pcg"]["enabled"] = False
        with self.assertRaises(Rejected):
            QADisplay.verify(answer, packet, {})
        self.assertEqual(QADisplay.verify(dict(empty, pcgSeed=None, pcgSpacingCm=None), packet, {})["pcgCount"], 0)

    def test_pcg_guard_candidates_and_async_failure(self):
        self.rules["pcg"] = dict(enabled=True, spacingCm=1000, seed=19)
        trial = self.trial_road()
        self.adopt(trial)
        self.assertEqual(self.dispatch("roadread", {})["rules"]["pcg"], self.rules["pcg"])
        for invalid in (dict(seed=True), dict(spacingCm=399), dict(enabled=1), dict(asset="external")):
            self.rules["pcg"] = {**trial["rules"]["pcg"], **invalid}
            with self.assertRaises(Rejected):
                self.trial_road(13)

        parts = trial["geometry"]["components"]
        rows = road_parts(parts)
        boxes = validate({"zone-east":self.dispatch("preview", self.trial(13))}, SAMPLE_DATA)
        candidates = tree_candidates(rows, boxes)
        self.assertTrue(candidates)
        self.assertLess(len(candidates), len(tree_candidates(rows, [])))
        self.assertEqual(tree_candidates([], boxes), [])
        for x,y,z in candidates:
            self.assertAlmostEqual(z, 0)
            self.assertTrue(all(abs(x-b["door"][0]) >= 175 for b in boxes))
            self.assertTrue(-1600 < y < -1200 or -400 < y < 0)

        def fail():
            raise RuntimeError("PCG 执行失败")
        def render(buildings, roads):
            return [], dict(roadCount=len(roads), pcgCount=0)
        host = Display(self.root, SAMPLE_DATA, lambda _: [], None, road_render=render, pcg_start=lambda *args:fail)
        def send(components, pcg):
            return host.apply(dict(results={}, mapName=MAP_NAME, session=host.session, revision=13,
                                   requestId=uuid.uuid4().hex, roadComponents=components, pcg=pcg))
        self.assertTrue(send(parts, {"enabled":False})["ok"])
        self.assertFalse(send([], {"enabled":True, "spacingCm":-1})["ok"])
        self.assertIsNone(send([], {"enabled":True}))
        rejected = host.finish_pcg()
        self.assertFalse(rejected["ok"])
        self.assertEqual(rejected["roadCount"], len(rows))
        self.assertEqual(host.previous_roads, rows)


if __name__ == "__main__":
    unittest.main()
