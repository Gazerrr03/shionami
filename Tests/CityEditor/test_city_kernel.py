"""仅使用文档样例和内存请求。构建后同一组验收分别走 C++ 与缺程序的回退路径。"""
from concurrent.futures import ThreadPoolExecutor
import json
import math
from pathlib import Path
import subprocess
import sys
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "Scripts/LevelControl"))
from CityPlanning import kernel

SAMPLE = json.loads((ROOT / "Docs/城市形态/河岸街坊协议样例.json").read_text(encoding="utf-8-sig"))
AREAS = {a["id"]: a for a in SAMPLE["project"]["areas"]}
EAST, WEST = AREAS["zone-east"], AREAS["zone-west"]
RULE = SAMPLE["project"]["rules"][0]
EXE = kernel._EXE


class Cases:
    def test_reference(self):
        expected = SAMPLE["expected"]
        result = kernel.solve(EAST, RULE, "building")
        self.assertEqual(result, {k: expected[k] for k in ("metrics", "generated", "issues")})
        self.assertEqual(kernel.solve(EAST, RULE), result)

    def test_too_tall_or_too_deep(self):
        for case in SAMPLE["negativeCases"]:
            if "override" not in case:
                continue
            result = kernel.solve(EAST, dict(RULE, **case["override"]))
            self.assertEqual(len(result["generated"]), 6)
            self.assertEqual(result["issues"][0]["code"], case["expectedIssue"])
            for issue in result["issues"]:
                self.assertGreater(issue["actual"], issue["limit"])
                self.assertEqual(issue["areaId"], EAST["id"])
                self.assertTrue(issue["message"])
        exact = kernel.solve(EAST, dict(RULE, maxFar=2, maxCoverage=.5))
        self.assertEqual(exact["issues"], [])

    def test_parcel_only_and_western_protection(self):
        west = kernel.solve(WEST, dict(RULE, depthCm=5000, floors=6), "parcel")
        self.assertFalse(west["issues"])
        self.assertEqual(west["metrics"]["parcelCount"], 4)
        self.assertEqual(west["metrics"]["lotAreaM2"], 1008)
        self.assertTrue(all(not v for k, v in west["metrics"].items()
                            if k not in ("parcelCount", "lotAreaM2")))
        for i, parcel in enumerate(west["generated"]):
            self.assertEqual(set(parcel), {"parcelId", "parcelCm"})
            self.assertEqual(parcel["parcelId"], "west-p" + str(i+1))
            x = 1800 + 900*i
            self.assertEqual(parcel["parcelCm"], [[x, 0], [x+900, 0], [x+900, 2800], [x, 2800]])
        for key in ("shop-old", "passage"):
            with self.assertRaises(ValueError):
                kernel.solve(AREAS[key], RULE)

    def test_rotated_rectangle_and_shared_edges(self):
        # 25 m 临街、20 m 纵深，三宗均分 1 m 余量，第一条边朝东北。
        a = dict(WEST, polygonCm=[[-300, 10], [1200, 2010], [-400, 3210], [-1900, 1210]])
        r = dict(RULE, depthCm=950, streetSetbackCm=100, floors=3)
        result = kernel.solve(a, r)
        self.assertEqual(result["metrics"]["parcelCount"], 3)
        self.assertEqual(result["metrics"]["lotAreaM2"], 500)
        self.assertEqual(result["metrics"]["heightCm"], 1080)
        self.assertEqual(result["metrics"]["backYardDepthCm"], 950)
        rows = result["generated"]
        for i, row in enumerate(rows):
            self.assertEqual(row["buildingId"], f"west-b{i+1}")
            p, q, r, s = row["parcelCm"]
            self.assertAlmostEqual(math.dist(p, q), 2500/3)
            self.assertAlmostEqual(math.dist(s, r), 2500/3)
            front, _, _, rear = row["footprintCm"]
            self.assertAlmostEqual(math.dist(front, p), 100)
            self.assertAlmostEqual(math.dist(rear, front), 950)
            if i:
                self.assertEqual(rows[i-1]["parcelCm"][1:3], [p, s])
        self.assertEqual(rows[-1]["parcelCm"][1:3], a["polygonCm"][1:3])
        # 顺时针绕行也应向用地内部退街。
        cw = dict(EAST, polygonCm=[[0, 0], [2000, 0], [2000, -2800], [0, -2800]])
        self.assertEqual(kernel.solve(cw, RULE)["generated"][0]["doorCm"], [500, -200, 0])

    def test_invalid_polygon_and_rules(self):
        for invalid in (
            [[0, 0], [2500, 2500], [2500, 0], [0, 2500]],
            [[0, 0], [2500, 0], [2500, 1], [0, 0]],
            [[0, 0], [2500, 0], [2800, 2800], [300, 2800]],
            [[0, 0], [2500, 0], [2500, 2500]],
            [[True, 0], [2500, 0], [2500, 2500], [0, 2500]],
        ):
            with self.subTest(polygon=invalid), self.assertRaises(ValueError):
                kernel.solve(dict(EAST, polygonCm=invalid), RULE)
        for invalid in (dict(minFrontageCm=0), dict(floors=True), dict(floors=1.2),
                        dict(minFrontageCm=4900), dict(depthCm=2700), dict(floors=3000),
                        dict(maxCoverage=math.inf), dict(streetSetbackCm=-2)):
            with self.subTest(rule=invalid), self.assertRaises(ValueError):
                kernel.solve(EAST, dict(RULE, **invalid))
        with self.assertRaises(ValueError):
            kernel.solve(dict(EAST, locked=True), RULE)
        with self.assertRaises(ValueError):
            kernel.solve(EAST, RULE, "detail")

    def test_coordinate_round_trip(self):
        xyz = [-1234.56789, 2.3, -1.5]
        result = kernel.round_trip(xyz, [12300, -200, 450])
        for actual, expected in zip(result["pointCm"], [-111156.789, 30, 300]):
            self.assertAlmostEqual(actual, expected)
        for actual, expected in zip(result["pointM"], xyz):
            self.assertAlmostEqual(actual, expected, places=9)
        with self.assertRaises(ValueError):
            kernel.round_trip([0, 1, 2], [0, 1e8, 0])

    def test_split_chainage(self):
        points = [[0, 0], [300, 400], [600, 400]]
        mid = kernel.split_polyline(points)
        self.assertEqual(mid["lengthCm"], 800)
        self.assertEqual(mid["atCm"], 400)
        self.assertEqual(mid["pointCm"], [240, 320])
        self.assertEqual(mid["direction"], [.6, .8])
        self.assertEqual(mid["leftCm"][-1], mid["rightCm"][0])
        for at in (499.995, 500, 500.006):
            snap = kernel.split_polyline(points, at)
            self.assertEqual(snap["atCm"], 500)
            self.assertEqual(snap["leftCm"], points[:2])
            self.assertEqual(snap["rightCm"], points[1:])
            self.assertEqual(snap["direction"], [1, 0])
        self.assertEqual(kernel.split_polyline(points, 610)["pointCm"], [410, 400])
        for at in (0, 800, -1, 800.1, None, float("nan")):
            with self.assertRaises(ValueError):
                kernel.split_polyline(points if at is not None else [[0, 0], [0, 0]], at)


class Fallback(Cases, unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        kernel.close()
        disabled = patch.object(kernel, "_EXE", ROOT / "Saved/Temp/CityKernel/missing.noexe")
        disabled.start()
        cls.addClassCleanup(disabled.stop)

    def test_reports_fallback(self):
        self.assertEqual(kernel.status(), dict(available=False, backend="python", protocol=kernel.PROTOCOL))


@unittest.skipUnless(EXE.is_file(), "请先运行 Scripts/BuildCityKernel.ps1，再验收原生工作进程")
class Native(Cases, unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.addClassCleanup(kernel.close)
        if not kernel.status()["available"]:
            raise RuntimeError("发现原生工作进程但协议握手失败")

    def test_recovery_after_malformed_input(self):
        raw = b'bad-json\n{"taskId":"bad","op":"split"}\n{"taskId":"ok","op":"ping"}\n'
        proc = subprocess.run([str(EXE)], input=raw, stdout=subprocess.PIPE, check=True, timeout=5)
        malformed, invalid, valid = map(json.loads, proc.stdout.splitlines())
        self.assertFalse(malformed["ok"])
        self.assertFalse(invalid["ok"])
        self.assertEqual(invalid["taskId"], "bad")
        self.assertEqual(valid["taskId"], "ok")
        self.assertEqual(valid["result"]["toleranceCm"], kernel.TOLERANCE_CM)

    def test_parallel_requests_and_parity(self):
        worker = kernel._worker
        jobs = [(area, dict(RULE, minFrontageCm=width, floors=floors), scope)
                for area in (EAST, WEST) for width in (600, 700, 911, 1200)
                for floors in (2, 4, 6) for scope in ("parcel", "building")]
        with ThreadPoolExecutor(max_workers=5) as executor:
            result = list(executor.map(lambda args: kernel.solve(*args), jobs))
        self.assertIs(worker, kernel._worker)
        self.assertEqual(result, [kernel._solve_py(*args) for args in jobs])


if __name__ == "__main__":
    unittest.main()
