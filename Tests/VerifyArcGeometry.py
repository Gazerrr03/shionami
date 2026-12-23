"""离线验证圆弧、异形轮廓和草案往返。所有写入重定向到 Saved/Temp。"""
import math
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

PROJECT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(PROJECT / "Scripts/LevelControl"))
import draft_workspace
import live_layout as ll
import placement_review
import unified_layout


ARC = dict(id="main/corner", kind="arc_wall", positionCm=[2670, 2310, 15],
           radiusCm=750, yawDegrees=180, sweepDegrees=90, sizeCm=[1178.1, 30, 4865])
RINGS = [[[-100, -100], [100, -100], [100, -60], [-100, -60]],
         [[-100, -60], [-100, 100], [-60, 100], [-60, -60]]]


class GeometryTests(unittest.TestCase):
    def setUp(self):
        temp = PROJECT / "Saved/Temp"
        temp.mkdir(parents=True, exist_ok=True)
        root = Path(self.enterContext(tempfile.TemporaryDirectory(dir=temp)))
        self.enterContext(patch.multiple(ll, ROOT=root, COMMAND=root / "command.json",
                                         SCENE=root / "scene.json", RECEIPT=root / "receipt.json"))
        self.asset = dict(unified_layout.library_design("modules/aisle-lean-to")["components"][0],
                          sizeCm=[200, 200, 60], yawDegrees=-47, positionCm=[320, 460, 30])

    def test_chords(self):
        for sweep, n in [(90, 18), (-90, 18), (360, 72), (-137, 29)]:
            with self.subTest(sweep=sweep):
                arc = dict(ARC, sweepDegrees=sweep, **({"segments": n} if sweep == -137 else {}))
                scene = {"components": [arc]}
                preview = ll.compile_scene(scene, preview=True)["parts"]
                solid = ll.compile_scene(scene)
                self.assertEqual(len(preview), n * 12)
                self.assertFalse(any(p["collidable"] for p in preview))
                parts = solid["parts"]
                self.assertEqual(len(parts), n)
                self.assertEqual(solid["placementOriginsCm"][arc["id"]], [2670, 2310])
                self.assertAlmostEqual(solid["placementSizesCm"][arc["id"]][0], 750 * math.radians(abs(sweep)))
                for i, p in enumerate(parts):
                    self.assertEqual(p["id"], f"main/corner/arc-{i+1}")
                    self.assertEqual(p["componentId"], arc["id"])
                    self.assertTrue(p["collidable"])
                    self.assertAlmostEqual(p["position"]["z"], 15 + 4865 / 2)
                    self.assertAlmostEqual(p["scale"]["z"] * 100, 4865)
                    self.assertAlmostEqual(p["scale"]["y"] * 100, 30)
                    # 每段两端的内外弧点都应在实体内，故相邻段共同覆盖整条径向接缝。
                    a = math.radians(p["rotation"]["yaw"])
                    for k in (i, i + 1):
                        angle = math.radians(180 + sweep * k / n)
                        for radius in (720, 750):
                            x = 2670 + radius * math.cos(angle) - p["position"]["x"]
                            y = 2310 + radius * math.sin(angle) - p["position"]["y"]
                            self.assertLess(abs(x * math.cos(a) + y * math.sin(a)), p["scale"]["x"] * 50)
                            self.assertLessEqual(abs(y * math.cos(a) - x * math.sin(a)), 15 + 1e-7)

    def test_edits_and_bounds(self):
        a = ll.expand(ARC)
        b = ll.expand(dict(ARC, radiusCm=820, yawDegrees=-65, collision=False, elevationCm=120))
        self.assertEqual([p["id"] for p in a], [p["id"] for p in b])
        self.assertFalse(any(p["collidable"] for p in b))
        self.assertEqual(b[0]["position"]["z"], 120 + 4865 / 2)
        lo, hi = placement_review.component_bounds(ARC)
        for x, y in zip(lo + hi, (1920, 1560, 15, 2670, 2310, 4880)):
            self.assertAlmostEqual(x, y, delta=1.5)
        ll.atomic(ll.SCENE, {"components": [ARC]})
        ll.atomic(ll.ROOT / "placement-edits.json",
                  {"version": 1, "moves": {ARC["id"]: {"fromCm": [2670, 2310], "toCm": [500, 700]}}})
        plan = placement_review.planning_context(ll.ROOT)
        self.assertEqual(plan["scene"]["components"], [dict(ARC, positionCm=[500, 700, 15])])
        self.assertEqual(plan["issues"], [])

    def test_proxy_does_not_replace_mesh(self):
        for preview in (False, True):
            before = ll.compile_scene({"components": [self.asset]}, preview=preview)["parts"]
            for rings in (RINGS, [[[0, 0], [5, 0], [10, 0], [5, 10], [0, 0]]]):
                c = dict(self.asset, planFootprintsCm=rings)
                self.assertEqual(ll.compile_scene({"components": [c]}, preview=preview)["parts"], before)
        self.assertEqual(ll.expand(self.asset)[0]["meshPath"], self.asset["assetPath"])

    def test_invalid(self):
        for fields in (dict(radiusCm=30), dict(radiusCm=True), dict(sweepDegrees=0), dict(sweepDegrees=361),
                       dict(sweepDegrees=-180, segments=1), dict(segments=2.4), dict(segments=513),
                       dict(segments=False), dict(segments=0), dict(sweepDegrees=float("nan")), dict(openings=[])):
            with self.subTest(fields=fields), self.assertRaises(ValueError):
                ll.expand(dict(ARC, **fields))
        for rings in (None, [], [[1, 2]], [[[0, 0], [0, 0], [10, 10]]],
                      [[[0, 0], [4, 0], [2, 1], [4, 4], [0, 4]]],
                      [[[0, 3], [2, -3], [-3, 1], [3, 1], [-2, -3]]],
                      [[[0, 0], [1, 1], [2, 2]]], [[[0, 0], [3, 1], [2, float("inf")]]]):
            with self.subTest(rings=rings), self.assertRaises(ValueError):
                ll.expand(dict(self.asset, planFootprintsCm=rings))

    def test_draft_round_trip(self):
        w = draft_workspace.Workspace()
        items = [ARC, dict(self.asset, planFootprintsCm=RINGS)]
        d = w.load()
        w.perform(dict(draftId=d["draftId"], opId="create", put=items, versions={c["id"]: 0 for c in items}))
        for rev, action in enumerate(("undo", "redo"), 1):
            w.perform(dict(draftId=d["draftId"], opId=action, action=action, revision=rev))
            self.assertEqual(w.snapshot()["components"], [] if action == "undo" else items)
        scene = draft_workspace.candidate(w.load())[1]
        self.assertEqual(unified_layout.merge_design(scene, scene)[0], scene)
        self.assertEqual(len(ll.compile_scene(scene)["parts"]), 19)


if __name__ == "__main__":
    unittest.main(verbosity=2)
