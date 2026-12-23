"""通行专项。固定街坊验证精确路径，真实六街坊验证权限、绕行、叠层与私地避让。"""
from copy import deepcopy
import json
import math
from pathlib import Path
import sys
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT/"Scripts/LevelControl"))
from CityPlanning import access, district, road_editor, roads
from street_curve import bounds, meets
from street_geometry import turn
import parcel_edit as pe


def district_geometry(pattern):
    source = ROOT/"Docs/城市形态/河岸街坊协议样例.json"
    project = json.loads(source.read_text(encoding="utf-8-sig"))["project"]
    project["results"] = {}
    opts = dict(id="d_12345678", boundsCm=[-9800, -21800, 20600, -3000], blockWidthCm=9600,
                blockDepthCm=8200, seed=19, pattern=pattern, branches=True, exit="north",
                through="buildings", form="mixed", floors=4)
    proposed = district.plan(project, roads.initial_rules(project), opts)
    return road_editor.review(project, dict(rules=proposed["rules"]))["geometry"]


def single():
    block = dict(id="block", polygonCm=[[0, 0], [10000, 0], [10000, 8000], [0, 8000]], zCm=0)
    gate = dict(blockId="block", id="gate", polygonCm=[[4800, 0], [5200, 0], [5200, 1500], [4800, 1500]], zCm=0)
    lot = dict(blockId="block", id="lot", polygonCm=[[5700, 8000], [4300, 8000], [4300, 6200], [5700, 6200]])
    house = dict(blockId="block", parcelId="lot", id="shop", streetCm=[5000, 8000, 0], doorCm=[5000, 7800, 0],
                 footprintCm=[[5600, 7800], [4400, 7800], [4400, 6600], [5600, 6600]], zCm=0)
    return dict(blocks=[block], frontage=dict(lanes=[gate], parcels=[lot], buildings=[house]))


def routes(data):
    return {(r["buildingId"], r["mode"]): r for r in data["routes"]}


def enters(a, b, polygon):
    """独立采点检查凸片内部，允许贴边，不借用求解器的相交函数。"""
    if not meets(bounds([a, b]), bounds(polygon)):
        return False
    n = max(2, math.ceil(math.dist(a, b)/30))
    for i in range(1, n):
        point = [a[j]+(b[j]-a[j])*i/n for j in (0, 1)]
        if all(turn(c, d, point) > .02*math.dist(c, d) for c, d in pe.edges(polygon)):
            return True
    return False


class CityAccess(unittest.TestCase):
    passage = "b-b93a614fca792-2-2"
    neighbor = "b-b93a614fca792-2-3"
    corner = "b-b4dac6ee9779a-0-0"

    @classmethod
    def setUpClass(cls):
        cls.geometry = district_geometry("grid")
        cls.default = access.solve(cls.geometry)

    def test_walk_only_shortcut_and_closing(self):
        original = routes(self.default)
        opened = routes(access.solve(self.geometry, {"corridors": {self.passage: "walk"}}))
        changed = [k for k in original if original[k] != opened[k]]
        self.assertIn((self.neighbor, "walk"), changed)
        self.assertTrue(all(k[1] == "walk" and opened[k]["via"] == [self.passage] for k in changed))
        self.assertEqual(original[self.neighbor, "walk"]["lengthM"], 132.64)
        self.assertEqual(opened[self.neighbor, "walk"]["lengthM"], 91.79)
        self.assertEqual(original[self.neighbor, "service"]["lengthM"], 60.13)
        self.assertEqual(access.solve(self.geometry, {"corridors": {self.passage: "closed"}}), self.default)

    def test_service_only_reaches_a_previously_blocked_back_door(self):
        before = routes(self.default)
        after = routes(access.solve(self.geometry, {"corridors": {self.corner: "service"}}))
        old, new = before[self.corner, "service"], after[self.corner, "service"]
        self.assertFalse(old["reachable"])
        self.assertIsNone(old["lengthCm"])
        self.assertEqual(old["pointsCm"], [])
        self.assertTrue(new["reachable"])
        self.assertEqual(new["via"], [self.corner])
        self.assertEqual(new["lengthM"], 38.60)
        self.assertTrue(all(r == after[k] for k, r in before.items() if k[1] == "walk"))

    def test_distances_and_entrance_alignment(self):
        houses = {b["id"]: b for b in self.geometry["frontage"]["buildings"]}
        starts = {r["blockId"]: r["startCm"] for r in self.default["blocks"]}
        data = access.solve(self.geometry, {"walkLimitM": 60, "serviceLimitM": 40})
        self.assertEqual(len(starts), 6)
        self.assertEqual(len(houses), 92)
        self.assertEqual(len(data["routes"]), 184)
        self.assertEqual(len(data["unreachable"]), data["stats"]["unreachableCount"])
        self.assertEqual(sum(r["overLimit"] for r in data["routes"]), data["stats"]["overLimitCount"])
        self.assertGreater(data["stats"]["overLimitCount"], 0)
        for r in data["routes"]:
            if not r["reachable"]:
                self.assertTrue(r["reason"])
                self.assertFalse(r["overLimit"])
                continue
            b = houses[r["buildingId"]]
            p = r["pointsCm"]
            self.assertEqual(p[0], starts[b["blockId"]])
            self.assertAlmostEqual(sum(math.dist(a, c) for a, c in zip(p, p[1:])), r["lengthCm"], delta=.001)
            if r["mode"] == "walk":
                self.assertEqual(p[-1], b["doorCm"])
            else:
                c, d = b["footprintCm"][2:]
                self.assertLess(math.dist(p[-1][:2], [(c[i]+d[i])/2 for i in (0, 1)]), .001)
            self.assertEqual(r["overLimit"], r["lengthCm"] > (6000 if r["mode"] == "walk" else 4000))

    def test_routes_never_use_other_private_lots(self):
        data = access.solve(self.geometry, {"corridors": {self.passage: "both"}})
        lots = self.geometry["frontage"]["parcels"]
        for r in data["routes"]:
            permitted = {"p-"+k[2:] for k in [r["buildingId"], *r["via"]]}
            remaining = [part for lot in lots if lot["blockId"] == r["blockId"] and lot["id"] not in permitted
                         for part in pe.parts(lot["polygonCm"])]
            for a, b in zip(r["pointsCm"], r["pointsCm"][1:]):
                self.assertFalse(any(enters(a[:2], b[:2], p) for p in remaining), (r["buildingId"], a, b))

    def test_real_angled_and_curved_streets(self):
        for pattern in ("skew", "curve"):
            geometry = district_geometry(pattern)
            data = access.solve(geometry)
            count = len(geometry["frontage"]["buildings"])
            self.assertEqual(data["stats"]["walkReachable"], count)
            self.assertGreater(data["stats"]["serviceReachable"], count/2)

    def test_courtyard_detour_barrier_and_elevation(self):
        g = single()
        direct = routes(access.solve(g))["shop", "service"]
        self.assertAlmostEqual(direct["lengthM"], 66, delta=.02)
        obstacle = dict(polygonCm=[[4300, 2600], [5900, 2600], [5900, 3900], [4300, 3900]], zCm=0)
        g["accessObstacles"] = [obstacle]
        detour = routes(access.solve(g))["shop", "service"]
        self.assertGreater(detour["lengthM"], direct["lengthM"])
        for a, b in zip(detour["pointsCm"], detour["pointsCm"][1:]):
            self.assertFalse(enters(a[:2], b[:2], obstacle["polygonCm"]))
        obstacle["polygonCm"] = [[0, 2600], [10000, 2600], [10000, 3900], [0, 3900]]
        self.assertFalse(routes(access.solve(g))["shop", "service"]["reachable"])
        obstacle["zCm"] = 600
        self.assertEqual(routes(access.solve(g))["shop", "service"], direct)

    def test_no_lane_uses_corner_no_service_shortcut_without_permission(self):
        g = single()
        g["frontage"]["lanes"] = []
        result = access.solve(g)
        self.assertIsNone(result["blocks"][0]["laneId"])
        self.assertTrue(routes(result)["shop", "walk"]["reachable"])
        self.assertFalse(routes(result)["shop", "service"]["reachable"])
        after = routes(access.solve(g, {"corridors": {"shop": "both"}}))
        self.assertEqual(after["shop", "service"]["via"], ["shop"])

    def test_moved_doors_invalidate_only_geometry_cache(self):
        g = single()
        door = g["frontage"]["buildings"][0]
        door.update(doorCm=[4700, 7800, 0], streetCm=[4700, 8000, 0], serviceCm=[5300, 6600, 0])
        data = routes(access.solve(g))
        self.assertEqual(data["shop", "walk"]["pointsCm"][-1], door["doorCm"])
        self.assertEqual(data["shop", "service"]["pointsCm"][-1], door["serviceCm"])
        with patch.object(access, "_build", wraps=access._build) as build:
            access.solve(g, {"corridors": {"shop": "both"}, "serviceLimitM": 80})
            self.assertEqual(build.call_count, 0)
            door["serviceCm"] = [5300, 7000, 0]
            self.assertFalse(routes(access.solve(g))["shop", "service"]["reachable"])
            self.assertEqual(build.call_count, 1)
            door["doorCm"][2] = 900
            self.assertFalse(routes(access.solve(g))["shop", "walk"]["reachable"])

    def test_immutable_json_and_empty(self):
        g = single()
        original = deepcopy(g)
        result = access.solve(g)
        self.assertEqual(result, json.loads(json.dumps(result, allow_nan=False)))
        self.assertEqual(g, original)
        result["routes"][0]["pointsCm"][0][0] += 40
        self.assertNotEqual(result, access.solve(g))
        self.assertFalse(access.solve({})["routes"])

    def test_invalid_settings_rejected(self):
        for option in ({"walkLimitM": math.nan}, {"walkLimitM": True}, {"serviceLimitM": -1},
                       {"corridors": []}, {"corridors": {"shop": "all"}}, {"streetCm": []}):
            with self.assertRaises(ValueError):
                access.solve(single(), option)


if __name__ == "__main__":
    unittest.main()
