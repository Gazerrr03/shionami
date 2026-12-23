"""city/1 与原道路几何的离线对照。只读协议样例，不打开工程库或连接服务。"""

from copy import deepcopy
import json
from pathlib import Path
import sys
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "Scripts/LevelControl"))
from CityPlanning.roads import describe
import street_network


def connect(project, key, x, y0, y1, level=0, z=0):
    start, end = key+"-s", key+"-n"
    project["nodes"].extend([dict(id=start, xyz=[x, y0, z], level=level),
                             dict(id=end, xyz=[x, y1, z], level=level)])
    project["edges"].append({**project["edges"][0], "id": key, "from": start, "to": end})


class Roads(unittest.TestCase):
    def setUp(self):
        path = ROOT / "Docs/城市形态/河岸街坊协议样例.json"
        self.project = json.loads(path.read_text(encoding="utf-8-sig"))["project"]

    def test_river(self):
        before = deepcopy(self.project)
        with patch.object(street_network, "layout", wraps=street_network.layout) as layout, \
             patch.object(street_network.ll, "read_json", side_effect=AssertionError("禁止读取场景")), \
             patch.object(street_network.ll, "atomic", side_effect=AssertionError("禁止写入场景")):
            rows = describe(self.project)
        layout.assert_called_once()
        self.assertEqual(self.project, before)
        self.assertEqual(rows, json.loads(json.dumps(rows, allow_nan=False)))
        self.assertEqual(len(rows), 1)
        road = rows[0]
        self.assertEqual(road["id"], "edge-main")
        self.assertEqual(road["aCm"], [0, -800, 0])
        self.assertEqual(road["bCm"], [10800, -800, 0])
        self.assertEqual(road["lengthCm"], 10800)
        self.assertEqual(road["carriagewayCm"], 800)
        self.assertEqual((road["sidewalkLeftCm"], road["sidewalkRightCm"]), (400, 400))
        self.assertEqual(road["roadCm"], [[0, -1200], [10800, -1200], [10800, -400], [0, -400]])
        self.assertEqual(road["outerCm"], [[0, -1600], [10800, -1600], [10800, 0], [0, 0]])
        self.assertFalse(road["junctions"])

    def test_two_junctions_and_stable_station_order(self):
        connect(self.project, "a-branch", 8200, -800, 5400)
        connect(self.project, "z-cross", 2900, -4500, 5400)
        result = describe(self.project)
        self.project["edges"].reverse()
        self.project["nodes"].reverse()
        self.assertEqual(result, describe(self.project))
        by_id = {r["id"]: r for r in result}
        joins = by_id["edge-main"]["junctions"]
        self.assertEqual([(j["type"], j["arms"], j["atCm"]) for j in joins],
                         [("cross", 4, 2900), ("branch", 3, 8200)])
        self.assertEqual(joins[1]["pointCm"], [8200, -800, 0])
        self.assertEqual(joins[0]["id"], by_id["z-cross"]["junctions"][0]["id"])
        self.assertEqual(joins[0]["roadIds"], ["edge-main", "z-cross"])

    def test_levels_and_elevation(self):
        connect(self.project, "overpass", 2900, -4500, 5400, level=1)
        connect(self.project, "elevated", 8200, -4500, 5400, z=600)
        result = describe(self.project)
        self.assertTrue(all(not road["junctions"] for road in result))
        self.assertEqual(next(r["level"] for r in result if r["id"] == "overpass"), 1)
        self.assertEqual(next(r["bCm"][2] for r in result if r["id"] == "elevated"), 600)

    def test_diagonal_against_road_system(self):
        self.project["nodes"][1]["xyz"] = [3000, 3200, 0]
        self.project["edges"][0]["profile"].update(bikeCm=150)
        mapped = describe(self.project)[0]
        original = street_network.records(dict(version=1, network=True, roads=[
            dict(id="edge-main", a=[0, -800, 0], b=[3000, 3200, 0], widthCm=800, walkCm=400, bikeCm=150)]))[0]
        self.assertEqual(mapped["lengthCm"], 5000)
        self.assertEqual(mapped["roadCm"], [list(p) for p in original["road"]])
        self.assertEqual(mapped["outerCm"], [list(p) for p in original["outer"]])

    def test_invalid_profiles_and_references(self):
        for edit in ({"from": "missing"}, {"to": "n-w"}, {"curve": "bezier"}, {"connect": False},
                     {"profile": {}}, {"access": "blocked"}, {"level": 1}, {"version": False},
                     {"id": "broken/path"}, {"radiusCm": -1}):
            project = deepcopy(self.project)
            project["edges"][0].update(edit)
            with self.subTest(edit=edit), self.assertRaises(ValueError):
                describe(project)
        for edit in ({"sidewalkLeftCm": 500}, {"carriagewayCm": 20}, {"bikeCm": 12},
                     {"carriagewayCm": float("inf")}):
            project = deepcopy(self.project)
            project["edges"][0]["profile"].update(edit)
            with self.subTest(edit=edit), self.assertRaises(ValueError):
                describe(project)

    def test_empty_duplicate_and_overlapping(self):
        self.assertEqual(describe(dict(protocol="city/1", unit="cm", nodes=[], edges=[])), [])
        for key in ("edges", "nodes"):
            project = deepcopy(self.project)
            project[key].append(project[key][0])
            with self.subTest(key=key), self.assertRaisesRegex(ValueError, "重复"):
                describe(project)
        self.project["edges"].append({**self.project["edges"][0], "id": "overlap"})
        with self.assertRaisesRegex(ValueError, "重叠"):
            describe(self.project)


if __name__ == "__main__":
    unittest.main(verbosity=2)
