"""城市第三阶段分宗与沿街体量。只用内存中的真实路面和街坊求解结果。"""
from copy import deepcopy
from itertools import combinations
import json
import math
from pathlib import Path
import sys
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "Scripts/LevelControl"))
from CityPlanning import block_frontage, frontage, road_editor
from CityPlanning.block_frontage import generate
from block_planning import hit
import parcel_edit as pe
from site_terrain import world_ring
from street_geometry import cross, dot, sub
import street_network


def network(points, z=0):
    roads = [dict(id=f"r{i}", a=[*a, z], b=[*b, z]) for i, (a, b) in enumerate(pe.edges(points))]
    return dict(version=1, network=True, fixtures=False, markings=False, roads=roads)


def square():
    return network([[0, 0], [16000, 0], [16000, 15000], [0, 15000]])


def solve(rules):
    return road_editor.solve(dict(areas=[]), rules, {})[1]


def run(geometry, obstacles=None, **options):
    return generate(geometry, {**frontage.DEFAULTS, **options}, obstacles or [])


class BlockFrontage(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.example = solve(frontage.example())
        cls.default = run(cls.example)

    def check_shapes(self, geometry, result):
        blocks = {b["id"]: b for b in geometry["blocks"]}
        parcels = {p["id"]: p for p in result["parcels"]}
        self.assertEqual(len(parcels), len(result["parcels"]))
        reserved = [*parcels.values(), *result["lanes"]]
        for p in reserved:
            ring = p["polygonCm"]
            self.assertTrue(pe.simple(ring))
            self.assertGreater(pe.signed(ring), 0)
            self.assertAlmostEqual(p["areaM2"], pe.signed(ring)/10000, delta=.001)
            for part in pe.parts(ring):
                self.assertTrue(pe.inside(part, blocks[p["blockId"]]["polygonCm"]))
        for a, b in combinations(reserved, 2):
            if a["zCm"] == b["zCm"]:
                self.assertFalse(hit(a["polygonCm"], b["polygonCm"]), (a["id"], b["id"]))
        for building in result["buildings"]:
            self.assertRegex(building["id"], r"^b-b[0-9a-f]{12}-[0-9]+-[0-9]+$")
            parcel = parcels[building["parcelId"]]
            self.assertEqual("p-"+building["id"][2:], parcel["id"])
            self.assertEqual(building["roadId"], parcel["roadId"])
            self.assertEqual(building["heightCm"], building["floors"]*330)
            self.assertTrue(1 <= building["floors"] <= 12)
            ring = building["footprintCm"]
            a, b, c, d = ring
            self.assertGreater(pe.signed(ring), 0)
            self.assertTrue(pe.inside(ring, parcel["polygonCm"]), building["id"])
            self.assertAlmostEqual(dot(sub(b, a), sub(c, b)), 0, delta=.1)
            self.assertAlmostEqual(math.dist(a, b), math.dist(c, d), delta=.001)
            self.assertAlmostEqual(math.dist(a, d), math.dist(c, b), delta=.001)
            door, street = building["doorCm"], building["streetCm"]
            self.assertEqual(door[2], building["zCm"])
            self.assertEqual(street[2], building["zCm"])
            self.assertLess(math.dist(door[:2], [(a[i]+b[i])/2 for i in (0, 1)]), .001)
            self.assertLessEqual(cross(sub(b, a), sub(street, door)), .1)
            self.assertAlmostEqual(dot(sub(b, a), sub(street, door)), 0, delta=.1)
            block = blocks[parcel["blockId"]]
            fronts = [edge for edge, k in zip(block["fronts"], block["roadIds"]) if k == parcel["roadId"]]
            self.assertTrue(any(pe.on_segment(street[:2], *edge) for edge in fronts), building["id"])
            path = parcel["frontagePathCm"]
            self.assertAlmostEqual(sum(math.dist(x, y) for x, y in zip(path, path[1:])), parcel["frontCm"], delta=.001)
        for lane in result["lanes"]:
            self.assertGreaterEqual(lane["widthCm"], 399.99)
            self.assertGreaterEqual(math.dist(*lane["polygonCm"][-2:]), 399.99)

    def test_four_blocks_actual_river_review(self):
        path = ROOT/"Docs/城市形态/河岸街坊协议样例.json"
        project = json.loads(path.read_text(encoding="utf-8-sig"))["project"]
        project.update(street=frontage.example(), revision=0, results={})
        with patch.object(street_network.ll, "read_json", side_effect=AssertionError("不得读取场景")), \
             patch.object(street_network.ll, "atomic", side_effect=AssertionError("不得改写场景")):
            review = road_editor.review(project)
        self.assertEqual(review["geometry"]["frontage"], self.default)
        self.assertEqual(review["issues"], [])
        self.assertEqual(review["warnings"], [])
        self.check_shapes(self.example, self.default)
        self.assertEqual(len(self.default["buildings"]), 64)
        self.assertEqual(len(self.default["lanes"]), 4)
        for block in self.example["blocks"]:
            inside = [p for p in self.default["parcels"] if p["blockId"] == block["id"]]
            self.assertEqual(len(inside), 16)
            self.assertEqual(set(block["roadIds"]), {p["roadId"] for p in inside})

    def test_metrics_shape_depth_setback_gap_and_yard(self):
        r = self.default
        stats = r["stats"]
        self.assertEqual(stats["blockCount"], 4)
        self.assertEqual(stats["parcelCount"], stats["buildingCount"])
        self.assertAlmostEqual(stats["blockAreaM2"], stats["parcelAreaM2"]+stats["unassignedM2"]+stats["laneAreaM2"], delta=.02)
        footprint = sum(pe.signed(b["footprintCm"])/10000 for b in r["buildings"])
        total = sum(pe.signed(b["footprintCm"])*b["floors"]/10000 for b in r["buildings"])
        self.assertAlmostEqual(stats["footprintM2"], footprint, delta=.01)
        self.assertAlmostEqual(stats["grossFloorAreaM2"], total, delta=.01)
        self.assertAlmostEqual(stats["coverage"], footprint/stats["blockAreaM2"], delta=.00001)
        self.assertAlmostEqual(stats["far"], total/stats["blockAreaM2"], delta=.00001)
        for p, b in zip(r["parcels"], r["buildings"]):
            a, q, c, _ = b["footprintCm"]
            self.assertAlmostEqual(math.dist(a, q), p["frontCm"]-100, delta=.001)
            self.assertAlmostEqual(math.dist(q, c), 1200, delta=.001)
            self.assertAlmostEqual(math.dist(b["doorCm"], b["streetCm"]), 200, delta=.001)
            self.assertAlmostEqual(p["depthCm"]-1200-200, 400, delta=.001)

    def test_parcels_only_and_selection(self):
        result = run(self.example, mode="parcels")
        self.assertEqual(result["parcels"], self.default["parcels"])
        self.assertEqual(result["lanes"], self.default["lanes"])
        self.assertEqual(result["buildings"], [])
        for key in ("coverage", "far", "footprintM2", "grossFloorAreaM2", "buildingCount"):
            self.assertEqual(result["stats"][key], 0)
        selected = self.example["blocks"][-1]["id"]
        single = run(self.example, blockIds=[selected])
        for name in ("parcels", "buildings", "lanes"):
            self.assertEqual(single[name], [p for p in self.default[name] if p["blockId"] == selected])

    def test_edit_one_building_or_leave_vacant(self):
        a, b, *others = self.default["buildings"]
        edits = {a["id"]: {"floors": 11}, b["id"]: {"omit": True}}
        result = run(self.example, overrides=edits)
        self.assertEqual(result["parcels"], self.default["parcels"])
        self.assertEqual(result["buildings"], [dict(a, floors=11, heightCm=3630), *others])
        self.assertEqual(result["stats"]["buildingCount"], 63)
        self.assertEqual(result["stats"]["parcelCount"], 64)

    def test_variation_clamped_and_repeatable(self):
        for floors in (1, 12):
            result = run(self.example, floors=floors, variation=3, seed=7)
            heights = {b["floors"] for b in result["buildings"]}
            self.assertGreater(len(heights), 1)
            self.assertTrue(all(1 <= value <= 12 for value in heights))
            self.assertEqual(result, run(self.example, floors=floors, variation=3, seed=7))
            self.assertEqual(result["parcels"], self.default["parcels"])
        self.assertEqual({b["floors"] for b in run(self.example, variation=0)["buildings"]}, {4})

    def test_json_round_trip_and_no_mutation(self):
        geometry = json.loads(json.dumps(self.example, allow_nan=False))
        geometry["blocks"].reverse()
        frozen = deepcopy(geometry)
        result = run(geometry)
        self.assertEqual(geometry, frozen)
        self.assertEqual(result, self.default)
        self.assertEqual(json.loads(json.dumps(result, allow_nan=False)), result)

    def test_fixed_obstacle_and_height_layers(self):
        p = self.default["parcels"][1]
        keep = dict(id="old-shop", zCm=0, polygonCm=p["polygonCm"][::-1])
        result = run(self.example, [keep])
        self.assertNotIn(p["id"], [q["id"] for q in result["parcels"]])
        for row in result["parcels"]+result["lanes"]:
            self.assertFalse(hit(row["polygonCm"], p["polygonCm"]))
        self.assertTrue(result["warnings"])
        self.assertEqual(run(self.example, [dict(keep, zCm=600)]), self.default)

    def test_t_junction_inside_block_and_bridge_projection(self):
        for z in (0, 600):
            rules = square()
            rules["roads"].append(dict(id="stub", a=[8000, 15000, z], b=[8000, 6500, z]))
            geometry = solve(rules)
            result = run(geometry)
            self.assertEqual(result["stats"]["blockCount"], 1)
            pavement = [world_ring(c) for c in geometry["components"]
                        if c["role"] in ("road", "walk") and c["id"].startswith("street/stub/")]
            self.assertTrue(pavement)
            self.assertTrue(result["buildings"])
            for p in result["parcels"]+result["lanes"]:
                self.assertFalse(any(hit(p["polygonCm"], mask) for mask in pavement))

    def test_curve_inward_and_outward(self):
        for d in (2800, -2800):
            rules = square()
            rules["roads"][0].update(c1=[4200, d, 0], c2=[11800, d, 0])
            geometry = solve(rules)
            result = run(geometry)
            self.check_shapes(geometry, result)
            self.assertTrue(any(len(p["frontagePathCm"]) > 2 for p in result["parcels"]))
            self.assertEqual(len(result["lanes"]), 1)

    def test_smooth_circle_no_lost_sides(self):
        rules = square()
        for i in range(4):
            def rotate(x, y):
                return [[x, y, 0], [-y, x, 0], [-x, -y, 0], [y, -x, 0]][i]
            rules["roads"][i].update(a=rotate(9000, 0), b=rotate(0, 9000), c1=rotate(9000, 4971), c2=rotate(4971, 9000))
        geometry = solve(rules)
        result = run(geometry)
        self.check_shapes(geometry, result)
        self.assertEqual({p["roadId"] for p in result["parcels"]}, {"r0", "r1", "r2", "r3"})
        self.assertEqual(len(result["lanes"]), 1)

    def test_skew_triangle_and_concave_polygon(self):
        for points in ([[0, 0], [13500, 0], [17500, 13000], [4000, 13000]],
                       [[0, 0], [18000, 0], [7500, 12000]],
                       [[0, 0], [16000, 0], [16000, 9000], [5000, 9000], [5000, 14000], [0, 14000]]):
            geometry = solve(network(points, z=300))
            result = run(geometry)
            self.check_shapes(geometry, result)
            self.assertGreater(len(result["buildings"]), 12)
            self.assertTrue(all(b["zCm"] == 300 for b in result["buildings"]))

    def test_empty_open_and_tiny_blocks(self):
        roads = square()
        roads["roads"].pop()
        result = run(solve(roads))
        self.assertFalse(result["parcels"])
        self.assertEqual(result["stats"]["coverage"], 0)
        geometry = solve(network([[0, 0], [3200, 0], [3200, 3200], [0, 3200]]))
        result = run(geometry, depthCm=3000)
        self.assertFalse(result["buildings"])
        self.assertFalse(result["lanes"])
        self.assertEqual(result["warnings"][0]["code"], "NO_FRONTAGE")

    def test_extreme_spacing_widens_lots_and_zero_margins_remain_valid(self):
        loose = run(self.example, frontCm=600, gapCm=1000)
        self.assertTrue(loose["buildings"])
        for parcel, building in zip(loose["parcels"], loose["buildings"]):
            width = math.dist(*building["footprintCm"][:2])
            self.assertGreaterEqual(width, 299.99)
            self.assertAlmostEqual(parcel["frontCm"]-width, 1000, delta=.001)
        row = run(self.example, gapCm=0, setbackCm=0, yardCm=0)
        self.assertTrue(row["buildings"])
        self.assertAlmostEqual(row["stats"]["parcelAreaM2"], row["stats"]["footprintM2"], delta=.01)
        self.assertTrue(all(b["doorCm"] == b["streetCm"] for b in row["buildings"]))

    def test_total_budget_refuses_entire_plan(self):
        geometry = solve(network([[0, 0], [84000, 0], [84000, 84000], [0, 84000]]))
        for mode in ("parcels", "buildings"):
            with self.assertRaisesRegex(ValueError, "240.*预算"):
                run(geometry, mode=mode)
        self.assertLess(run(geometry, frontCm=2400)["stats"]["parcelCount"], 240)

    def test_profiles_mix_parcels_buildings_and_skipped_blocks(self):
        a, b, c, d = [block["id"] for block in self.example["blocks"]]
        profiles = {a: dict(frontage.DEFAULTS, floors=9, variation=0),
                    b: dict(frontage.DEFAULTS, mode="parcels"), c: None}
        result = frontage.generate(dict(areas=[]), self.example, None, profiles)
        self.assertEqual(result["activeBlockIds"], [a, b])
        self.assertEqual(result["stats"]["blockCount"], 2)
        self.assertEqual({p["blockId"] for p in result["parcels"]}, {a, b})
        self.assertEqual({(p["blockId"], p["floors"]) for p in result["buildings"]}, {(a, 9)})
        geometry = dict(self.example, frontage=result)
        ground = frontage.ground(geometry, None)
        self.assertEqual(ground, frontage.ground(geometry, frontage.DEFAULTS, profiles))
        self.assertEqual([p["id"] for p in ground if p["kind"] == "block"], [a, b])
        self.assertEqual(len(ground), 36)
        empty = generate(self.example, frontage.DEFAULTS, [], {d: None})
        self.assertEqual(empty["stats"]["parcelCount"], 0)
        self.assertEqual(frontage.ground(dict(geometry, frontage=empty), frontage.DEFAULTS), [])
        with self.assertRaises(ValueError):
            generate(self.example, None, [], {a: dict(frontage.DEFAULTS, floors=99)})

    def test_local_cache_isolated_values_and_precise_invalidation(self):
        g = self.example
        first = g["blocks"][0]["id"]
        cfg = dict(frontage.DEFAULTS, seed=171919)
        profiles = {row["id"]: cfg for row in g["blocks"]}
        original = generate(g, None, [], profiles)
        with patch.object(block_frontage, "_fill", wraps=block_frontage._fill) as fill:
            cached = generate(g, None, [], profiles)
            self.assertEqual(cached, original)
            cached["parcels"][0]["polygonCm"][0][0] += 200
            self.assertEqual(generate(g, None, [], profiles), original)
            self.assertEqual(fill.call_count, 0)
            profiles[first] = dict(cfg, floors=10)
            changed = generate(g, None, [], profiles)
            self.assertEqual(fill.call_count, 1)
            self.assertEqual(fill.call_args.args[0]["id"], first)
            self.assertEqual(changed["parcels"], original["parcels"])
            mask = dict(id="protected", zCm=0, polygonCm=original["parcels"][0]["polygonCm"])
            blocked = generate(g, None, [mask], profiles)
            self.assertEqual(fill.call_count, 2)
            self.assertNotIn(original["parcels"][0]["id"], {r["id"] for r in blocked["parcels"]})
            shifted = deepcopy(g)
            shifted["blocks"][0]["fronts"][0][0] = list(shifted["blocks"][0]["fronts"][0][0])
            shifted["blocks"][0]["fronts"][0][0][0] += 5
            generate(shifted, None, [mask], profiles)
            self.assertEqual(fill.call_count, 3)
        self.assertLessEqual(len(block_frontage._CACHE), 64)

    def test_profile_budget_is_global(self):
        geometry = solve(network([[0, 0], [45000, 0], [45000, 42000], [0, 42000]]))
        other = deepcopy(geometry["blocks"][0])
        other.update(id="babcde0123456", zCm=4600)
        geometry["blocks"].append(other)
        profiles = {block["id"]: frontage.DEFAULTS for block in geometry["blocks"]}
        with self.assertRaisesRegex(ValueError, "240"):
            generate(geometry, None, [], profiles)

    def test_untrusted_fields_and_invalid_polygons(self):
        for option in (dict(frontCm=True), dict(floors=13), dict(seed=math.inf), dict(depthCm=0), dict(mode="unknown"),
                       dict(footprintCm=[]), dict(overrides={"bad": {"floors": 2}}), dict(blockIds=[{}])):
            with self.assertRaises(ValueError):
                run(self.example, **option)
        for ring in ([[0, 0], [0, 1], [math.nan, 2]], [[0, 0], [0, 5], [0, 3]],
                     [[0, 0], [100, 100], [0, 100], [100, 0]], [[0, 0]]*513):
            with self.assertRaises(ValueError):
                run(self.example, [dict(id="bad", zCm=0, polygonCm=ring)])


if __name__ == "__main__":
    unittest.main()
