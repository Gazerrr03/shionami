"""离线验证矩形片区和原道路规则的衔接。无需工程服务或 UE。"""
from copy import deepcopy
import json
import math
from pathlib import Path
import sys
import unittest

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "Scripts/LevelControl"))
from CityPlanning import district_network as network, frontage, road_editor, roads
from site_terrain import world_ring
from street_curve import bounds


SAMPLE = dict(id="d_1234abcd", boundsCm=[-9800, -21800, 20600, -3000], blockWidthCm=9600, blockDepthCm=8200,
              pattern="grid", branches=True, exit="north", seed=19)


def create(existing=None, **updates):
    options = dict(SAMPLE, **updates)
    grid = network.prepare(options)
    return network.generate(options, grid, network.lines(grid), existing or [])


class DistrictNetwork(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        path = ROOT/"Docs/城市形态/河岸街坊协议样例.json"
        cls.project = json.loads(path.read_text(encoding="utf-8-sig"))["project"]
        cls.project.update(results={})
        cls.base = roads.initial_rules(cls.project)

    def test_pcgrid_contract_and_negative_midpoint(self):
        grid = network.prepare(SAMPLE)
        self.assertEqual(grid, dict(boundsCm=[-9200, -21200, 20000, -3600], cols=3, rows=2))
        actual = network.lines(grid)
        expected = [[[-9200, y, 0], [20000, y, 0]] for y in (-21200, -12400, -3600)]
        expected.extend([[x, -21200, 0], [x, -3600, 0]] for x in (-9200, 533, 10267, 20000))
        self.assertEqual(actual, expected)
        odd = network.lines(dict(boundsCm=[-5525, -12006, 4100, -2403], cols=2, rows=3))
        self.assertEqual(odd[5][0], [-712, -12006, 0])
        self.assertEqual([line[0][1] for line in odd[:4]], [-12006, -8805, -5604, -2403])

    def test_live_river_fixture_all_patterns(self):
        for pattern in ("grid", "skew", "curve"):
            with self.subTest(pattern=pattern):
                old = deepcopy(self.base)
                generated = create(old["roads"], pattern=pattern)
                self.assertEqual(len(generated), 10)
                self.assertEqual(old, self.base)
                self.assertTrue(all(row["id"].startswith(SAMPLE["id"]+"_") for row in generated))
                self.assertEqual(generated[-1]["b"][1], -800)
                self.assertIs(type(generated[-1]["b"][1]), int)
                combined = dict(old, roads=old["roads"]+generated, frontage=frontage.DEFAULTS)
                review = road_editor.review(self.project, dict(rules=combined))
                self.assertFalse(review["issues"])
                geometry = review["geometry"]
                self.assertEqual((len(geometry["junctions"]), len(geometry["blocks"])), (15, 6))
                self.assertEqual(len(geometry["connections"]), 1)
                self.assertIn("edge-main", geometry["connections"][0]["roadIds"])
                self.assertLess(len(geometry["components"]), 8000)
                self.assertGreater(len(geometry["frontage"]["buildings"]), 80)
                self.assertEqual(review["rules"]["roads"][0], old["roads"][0])

    def test_pavement_and_fixtures_within_outer_frame(self):
        for style in ("grid", "skew", "curve"):
            roads = create(pattern=style, exit="none")
            rules = dict(self.base, roads=roads)
            g = road_editor.solve(self.project, rules, {})[1]
            self.assertEqual(len(g["blocks"]), 6)
            points = [p for component in g["components"] for p in world_ring(component)]
            for v, expected in zip(bounds(points), SAMPLE["boundsCm"]):
                self.assertAlmostEqual(v, expected, delta=.01)
            self.assertTrue(all(row["id"] != SAMPLE["id"]+"_out" for row in roads))

    def test_centers_are_immutable_and_use_grid_order(self):
        options = dict(SAMPLE, pattern="skew")
        grid = network.prepare(options)
        centers = network.lines(grid)
        frozen = deepcopy(centers)
        first = network.generate(options, grid, centers, [])
        self.assertEqual(centers, frozen)
        self.assertEqual(first, network.generate(options, grid, centers, []))
        self.assertEqual(len({r["id"] for r in first}), len(first))
        changed = create(pattern="skew", seed=21)
        self.assertEqual([r["id"] for r in first], [r["id"] for r in changed])
        self.assertNotEqual(first, changed)
        self.assertEqual(json.loads(json.dumps(changed, allow_nan=False)), changed)

    def test_disallow_mismatched_pcg_response(self):
        grid = network.prepare(SAMPLE)
        centers = network.lines(grid)
        for bad in (centers[:-1], list(reversed(centers)), None, ["line"]*len(centers)):
            with self.assertRaises(ValueError):
                network.generate(SAMPLE, grid, bad, [])
        for value in (False, math.nan, -1, 1):
            wrong = deepcopy(centers)
            wrong[1][1][2] = value
            with self.assertRaises(ValueError):
                network.generate(SAMPLE, grid, wrong, [])
        with self.assertRaises(ValueError):
            network.generate(SAMPLE, dict(grid, rows=1), centers, [])

    def test_exits_are_explicit_and_limited(self):
        for name, axis, value in (("north", 1, -1000), ("south", 1, -23800),
                                  ("west", 0, -11800), ("east", 0, 22600)):
            roads = create(exit=name)
            road = roads[-1]
            self.assertTrue(road["id"].endswith("_out"))
            self.assertEqual(road["b"][axis], value)
            self.assertEqual(road["a"][1-axis], road["b"][1-axis])
            self.assertEqual(math.dist(road["a"], road["b"]), 2600)
            self.assertEqual(roads[:-1], create(exit="none"))
        self.assertEqual(create(self.base["roads"], exit="none"), create(exit="none"))
        self.assertEqual(create(self.base["roads"], exit="east"), create(exit="east"))

    def test_routes_connect_to_nearest_street_without_modifying_it(self):
        old = [dict(id="far", a=[-16000, 5000, 0], b=[39000, 5000, 0]),
               dict(id="bridge", a=[-16000, -2300, 600], b=[39000, -2300, 600]),
               dict(id="near", a=[-16000, -1500, 0], b=[39000, -1500, 0], locked=True)]
        copy = deepcopy(old)
        self.assertEqual(create(old)[-1]["b"][1], -1500)
        self.assertEqual(create(old), create(old[::-1]))
        self.assertEqual(copy, old)
        # 双斜街恰巧错开很短的沿河路时，还应能通过街坊侧边接入。
        for seed in range(100):
            out = create(self.base["roads"], seed=seed, pattern="skew")[-1]
            self.assertEqual(out["b"][1], -800)
            self.assertTrue(0 <= out["b"][0] <= 10800)

    def test_preserve_existing_road_and_reject_overlap(self):
        for old in ([dict(id="cross", a=[500, -30000, 0], b=[500, 2200, 0])],
                    [dict(id="arc", a=[-20000, 0, 0], b=[28000, 0, 0],
                          c1=[-5000, -15000, 0], c2=[6000, -15000, 0])],
                    [dict(id="walk", a=[400, -2600, 0], b=[9000, -2600, 0])]):
            original = deepcopy(old)
            with self.assertRaisesRegex(ValueError, "重叠"):
                create(old)
            self.assertEqual(original, old)
        self.assertEqual(create([dict(id="over", a=[500, -30000, 550], b=[500, 2200, 550])]), create())
        duplicate = dict(self.base["roads"][0], id=SAMPLE["id"]+"_h0")
        with self.assertRaisesRegex(ValueError, "重复"):
            create([duplicate])

    def test_explicit_outlet_must_clear_river_and_preserved_parcels(self):
        river = (-7100, 3550, 17900, 11875)
        preserved = (1800, 0, 5400, 2800)
        water = create(boundsCm=[0, 12500, 9000, 22500], exit="south")
        self.assertEqual(water[-1]["b"], [4500, 10500, 0])
        with self.assertRaisesRegex(ValueError, "出口占用"):
            network.validate_outlet(water, [river])
        above = create(boundsCm=[0, -22000, 9000, -900], exit="north")
        with self.assertRaisesRegex(ValueError, "出口占用"):
            network.validate_outlet(above, [preserved])
        self.assertIsNone(network.validate_outlet(create(self.base["roads"]), [river, preserved]))
        self.assertIsNone(network.validate_outlet(create(exit="none"), [river, preserved]))

    def test_full_outlet_width_and_boundary_contact(self):
        roads = create(exit="east")
        x, y, z = roads[-1]["b"]
        # 东出口半幅含 3 米车行和 3 米人行，保护范围只进入人行道也须拒绝。
        with self.assertRaisesRegex(ValueError, "出口占用"):
            network.validate_outlet(roads, [(x-1200, y+500, x-500, y+950)])
        self.assertIsNone(network.validate_outlet(roads, [(x-1200, y+600, x-500, y+950)]))
        self.assertIsNone(network.validate_outlet(roads, [(x, y-300, x+800, y+300)]))
        with self.assertRaises(ValueError):
            network.validate_outlet(roads, [(x, y, x+1, math.nan)])

    def test_branches_do_not_change_base_network_or_add_blocks(self):
        plain = create(branches=False, exit="none")
        full = create(exit="none")
        self.assertEqual(full[:-2], plain)
        for roads in [plain, full]:
            geometry = road_editor.solve(self.project, dict(self.base, roads=roads), {})[1]
            self.assertEqual(len(geometry["blocks"]), 6)
        tiny = create(boundsCm=[0, 0, 6000, 6000], branches=False, exit="none")
        self.assertEqual(len(tiny), 4)
        geometry = road_editor.solve(dict(areas=[]), dict(self.base, roads=tiny), {})[1]
        self.assertEqual(len(geometry["blocks"]), 1)

    def test_limits_and_untrusted_json(self):
        for change in (dict(id="bad"), dict(id="d_abc1234/"), dict(boundsCm=[0, 0, 5000, 5000]),
                       dict(boundsCm=[0, 0, 100001, 100000]), dict(boundsCm=[100, 200, 0, 100]),
                       dict(boundsCm=[False, 0, 20000, 20000]), dict(blockDepthCm=4500),
                       dict(blockWidthCm=32000), dict(blockWidthCm=math.inf), dict(branches=1),
                       dict(exit="up"), dict(pattern="unknown"), dict(seed=True), dict(seed=-1),
                       dict(seed=2147483648), dict(extra=[]), dict(boundsCm=[0, 0, 90000, 10000], blockWidthCm=5000)):
            with self.subTest(change=change), self.assertRaises(ValueError):
                create(**change)
        old = [dict(id=f"old_{i}", a=[0, 30000+i*1000, 0], b=[1000, 30000+i*1000, 0]) for i in range(39)]
        with self.assertRaisesRegex(ValueError, "48"):
            create(old)
        with self.assertRaisesRegex(ValueError, "出口"):
            create(boundsCm=[0, 980000, 12000, 1000000])


if __name__ == "__main__":
    unittest.main()
