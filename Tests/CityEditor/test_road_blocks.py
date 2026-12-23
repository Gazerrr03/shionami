"""只读路网数据验证混合路网围地，无需打开 UE、工作台或工程库。"""

from copy import deepcopy
import json
import math
from pathlib import Path
import sys
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "Scripts/LevelControl"))
from CityPlanning.road_blocks import enrich
from CityPlanning import road_editor
import block_planning
import parcel_edit
import street_network


def rectangle():
    points = [[0, 0, 0], [16000, 0, 0], [16000, 15000, 0], [0, 15000, 0]]
    return [dict(id=f"r{i}", a=p, b=points[(i+1) % 4]) for i, p in enumerate(points)]


def distant():
    return dict(id="far", a=[45000, 30000, 0], b=[61000, 30000, 0],
                c1=[48000, 30800, 0], c2=[59000, 30800, 0])


def rules(roads):
    return dict(version=1, network=True, fixtures=False, markings=False, roads=roads)


def solve(roads):
    source = rules(roads)
    before = deepcopy(source)
    geometry = street_network.solve(source, [])
    prior = deepcopy(geometry)
    enrich(source, geometry)
    assert before == source
    assert prior == {k: geometry[k] for k in prior}
    json.dumps(geometry.get("blocks", []), allow_nan=False)
    return geometry.get("blocks", [])


class RoadBlocks(unittest.TestCase):
    def test_road_review_keeps_old_straight_block_without_scene_io(self):
        source = rules(rectangle())
        project = dict(areas=[], nodes=[], street=source, results={}, revision=1)
        desired = street_network.solve(source, [])["blocks"]
        with patch.object(street_network.ll, "read_json", side_effect=AssertionError("禁止读取场景")), \
             patch.object(street_network.ll, "atomic", side_effect=AssertionError("禁止改写场景")):
            result = road_editor.review(project, dict(rules=rules(rectangle()+[distant()])))
        self.assertEqual(result["issues"], [])
        self.assertEqual(result["geometry"]["blocks"], desired)
        self.assertEqual(source, rules(rectangle()))

    def test_straight_is_noop(self):
        roads = rules(rectangle())
        geometry = street_network.solve(roads, [])
        original = deepcopy(geometry)
        with patch.object(street_network, "layout", side_effect=AssertionError("直路网无需重算")):
            enrich(roads, geometry)
        self.assertEqual(geometry, original)
        self.assertEqual(geometry["blocks"][0]["id"], "b4375d5b8ac6c")

    def test_remote_curve_keeps_entire_original_block(self):
        roads = rectangle()
        for mixed in [False, True]:
            if mixed:
                roads[0].update(widthCm=2100)
                roads[1].update(bikeCm=180)
                roads[2].update(walkCm=525, radiusCm=0)
            before = solve(roads)
            self.assertEqual(len(before), 1)
            self.assertEqual(solve(roads+[distant()]), before)

    def test_remote_curve_preserves_four_grid_faces(self):
        roads = rectangle()+[
            dict(id="vertical", a=[8000, -8000, 0], b=[8000, 19000, 0]),
            dict(id="horizontal", a=[-5000, 7200, 0], b=[21000, 7200, 0]),
        ]
        straight = solve(roads)
        self.assertEqual(len(straight), 4)
        self.assertEqual(solve(roads+[distant()]), straight)

    def test_curved_frontage_uses_paved_edge_and_keeps_identity(self):
        roads = rectangle()
        straight = solve(roads)[0]
        roads[0].update(c1=[4200, -2800, 0], c2=[11800, -2800, 0])
        block, = solve(roads)
        self.assertEqual(straight["id"], block["id"])
        self.assertGreater(block["areaM2"], straight["areaM2"])
        self.assertEqual(len(block["roadIds"]), len(block["fronts"]))
        self.assertTrue(parcel_edit.simple(block["polygonCm"]))
        self.assertEqual(round(parcel_edit.signed(block["polygonCm"])/10000, 2), block["areaM2"])
        records, _, _ = street_network.layout(rules(roads))
        path = records[0]["ribbon"]
        regular = [block_planning.point(path.at(i, records[0]["edge"])) for i in range(len(path.ss))]
        self.assertGreater(len(set(regular) & set(block["polygonCm"])), 6)
        self.assertEqual(solve(list(reversed(roads))), [block])
        roads[0].update(c1=[4200, -3700, 0], c2=[11800, -3700, 0])
        altered, = solve(roads)
        self.assertEqual(altered["id"], block["id"])
        self.assertGreater(altered["areaM2"], block["areaM2"])

    def test_curved_through_road_splits_only_on_same_level(self):
        roads = rectangle()
        original = solve(roads)
        def crossing(z):
            return dict(id="cut", a=[-5000, 7200, z], b=[21000, 7200, z],
                        c1=[2500, 12000, z], c2=[17000, 12000, z])
        self.assertEqual(solve(roads+[crossing(600)]), original)
        a, b = solve(roads+[crossing(0)])
        self.assertNotEqual(a["id"], b["id"])
        self.assertLess(a["areaM2"]+b["areaM2"], original[0]["areaM2"])
        for face in (a, b):
            self.assertIn("cut", face["roadIds"])
            self.assertTrue(parcel_edit.simple(face["polygonCm"]))

    def test_crossing_cuts_an_existing_curve(self):
        roads = rectangle()
        roads[0].update(c1=[4200, -2800, 0], c2=[11800, -2800, 0])
        roads.append(dict(id="cut", a=[8000, -8000, 0], b=[8000, 19000, 0]))
        a, b = solve(roads)
        self.assertAlmostEqual(a["areaM2"], b["areaM2"], delta=.10)
        self.assertFalse(block_planning.hit(a["polygonCm"], b["polygonCm"]))

    def test_unrounded_curve_end_does_not_cross_next_sidewalk(self):
        # 两条相邻曲线的车行宽度不同。原先按中心里程剔除采样后，
        # 弯道尽头的步道外缘仍有一个点越过下一边，形成很小的自交。
        cases = [
            (-2021, [(600, 0), (1200, 0), (600, 300), (800, 600)]),
            (-2788, [(800, 300), (800, 0), (800, 0), (600, 0)]),
            (-2492, [(800, 0), (800, 0), (600, 600), (1200, 0)]),
            (-462, [(600, 0), (800, 0), (800, 600), (800, 0)]),
            (-1387, [(800, 300), (1200, 0), (800, 0), (600, 0)]),
            (-2763, [(1200, 0), (800, 300), (600, 600), (600, 600)]),
        ]
        for offset, styles in cases:
            with self.subTest(offset=offset):
                roads = rectangle()
                for row, (width, radius) in zip(roads, styles):
                    row.update(widthCm=width, radiusCm=radius)
                roads[0].update(c1=[4200, offset, 0], c2=[11800, round(.8*offset), 0])
                roads[1].update(c1=[16000+offset, 4200, 0], c2=[16000-round(.3*offset), 12200, 0])
                block, = solve(roads)
                self.assertEqual(block["id"], "b4375d5b8ac6c")
                self.assertTrue(parcel_edit.simple(block["polygonCm"]))
                self.assertEqual(set(block["roadIds"]), {r["id"] for r in roads})
                self.assertTrue(all(y <= 15000-styles[2][0]/2-350+.01 for x, y in block["polygonCm"]))

    def test_dead_end_never_makes_a_face(self):
        road = dict(id="stub", a=[8000, 0, 0], b=[8000, 12300, 0],
                    c1=[8000, 3800, 0], c2=[9800, 8200, 0])
        self.assertEqual(solve(rectangle()[:3]+[road]), [])
        result, = solve(rectangle()+[road])
        self.assertNotIn("stub", result["roadIds"])

    def test_lens_uses_both_edges_between_same_nodes(self):
        roads = rectangle()[:1]+[
            dict(id="above", a=[0, 0, 0], b=[16000, 0, 0], c1=[4000, 9000, 0], c2=[11000, 9000, 0])]
        block, = solve(roads)
        self.assertEqual(set(block["roadIds"]), {"above", "r0"})
        self.assertGreater(block["areaM2"], 4000)

    def test_smooth_circle_has_no_crossings_but_encloses_one_face(self):
        roads = []
        for i in range(4):
            def rotate(x, y):
                return [[x, y, 0], [-y, x, 0], [-x, -y, 0], [y, -x, 0]][i]
            roads.append(dict(id="circle"+str(i), a=rotate(9000, 0), b=rotate(0, 9000),
                              c1=rotate(9000, 4971), c2=rotate(4971, 9000)))
        result, = solve(roads)
        # 半径 90 米，扣掉 4 米车行半宽和单侧 3.5 米人行道。
        self.assertAlmostEqual(result["areaM2"], math.pi*82.5**2, delta=25)

    def test_preserve_originals_when_id_or_geometry_conflicts(self):
        roads = rules(rectangle()+[distant()])
        original, = solve(rectangle())
        for key in [original["id"], "manual-block"]:
            chosen = dict(original, id=key, manual=True)
            geometry = dict(blocks=[chosen], lots=[dict(id="preserve")])
            before = deepcopy(geometry)
            enrich(roads, geometry)
            self.assertEqual(geometry, before)
            self.assertIs(geometry["blocks"][0], chosen)

    def test_repeated_enrichment_and_other_elevation(self):
        roads = rules(rectangle()+[distant()])
        other = dict(solve(rectangle())[0], id="upper", zCm=600)
        geometry = dict(blocks=[other])
        enrich(roads, geometry)
        self.assertEqual(len(geometry["blocks"]), 2)
        before = deepcopy(geometry)
        enrich(roads, geometry)
        self.assertEqual(geometry, before)


if __name__ == "__main__":
    unittest.main()
