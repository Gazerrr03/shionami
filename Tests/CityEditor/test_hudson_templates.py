"""Hudson 地块装配的离线检查。使用实际构件目录，无需连接 UE。"""
import itertools
from collections import Counter
import json
import math
from pathlib import Path
import sys
import unittest

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "Scripts/LevelControl"))
from CityPlanning.hudson_templates import templates


def _boxes(row, parts):
    for m in row["components"]:
        key = m["key"]
        pos = m["pivotCm"]
        center = parts[key]["sourceOriginCm"]
        size = parts[key]["sourceSizeCm"]
        a = math.radians(m["yawDegrees"])
        c, s = math.cos(a), math.sin(a)
        corners = []
        for signs in itertools.product((-1, 1), repeat=3):
            u,v,w = [p + k*d/2 for p,k,d in zip(center,signs,size)]
            corners.append((pos[0]+u*c-v*s, pos[1]+u*s+v*c, pos[2]+w))
        yield key, tuple(map(min,zip(*corners))), tuple(map(max,zip(*corners)))
    for cap in row["caps"]:
        pos, size = cap["pivotCm"], cap["sizeCm"]
        yield cap["kind"], tuple(p-d/2 for p,d in zip(pos,size)), tuple(p+d/2 for p,d in zip(pos,size))


def _floating(boxes, tol=2):
    """沿包围盒接触关系从地面扩展，找出未与主体/地面相连的装饰件。"""
    grounded = [box for box in boxes if box[1][2]<=tol]
    remaining = [box for box in boxes if box[1][2]>tol]
    while grounded and remaining:
        _, (x,y,z), (u,v,w) = grounded.pop()
        other = []
        for box in remaining:
            _, (a,b,c), (d,e,f) = box
            if x<=d+tol and y<=e+tol and z<=f+tol and a<=u+tol and b<=v+tol and c<=w+tol:
                grounded.append(box)
            else:
                other.append(box)
        remaining = other
    return remaining


def _walls(row):
    """每层主墙的开间，不含玻璃、雨篷、线脚与柱头等附加件。"""
    groups = {}
    for item in row["components"]:
        key = item["key"]
        if not (key.endswith("_core") or key.startswith(("shop_", "set_gable")) or key in {
                "spring_atelier", "spring_hall", "spring_window", "cafe_party", "cafe_brasserie", "cafe_door"}):
            continue
        x, y, z = item["pivotCm"]
        yaw = item["yawDegrees"]
        if key.startswith("set_gable"):
            yaw = 90 if key.endswith("_l") else -90
            start, end = -800, 0
        elif yaw == 0:
            start, end = x, x+400
        elif yaw == 180:
            start, end = x-400, x
        elif yaw == 90:
            start, end = y, y+400
        else:
            start, end = y-400, y
        groups.setdefault((z, yaw), []).append((start, end))
    return groups


class HudsonTemplates(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.catalog = json.loads((ROOT / "library/kits/hudson/catalog.json").read_bytes())
        cls.parts = cls.catalog["parts"]
        cls.rows = templates(ROOT)
        cls.small = [row for row in cls.rows if not row["id"].endswith("_original")]

    def test_catalog_and_stability(self):
        self.assertEqual(self.rows, templates(ROOT))
        self.assertEqual(len(self.rows), len({row["id"] for row in self.rows}))
        self.assertEqual(len(self.parts), 143)
        self.assertEqual({m["key"] for row in self.rows for m in row["components"]}, set(self.parts))
        for row in self.rows:
            self.assertRegex(row["id"], r"^[a-z0-9_]+$")
            frames = set()
            for m in row["components"]:
                self.assertEqual(set(m), {"key", "pivotCm", "yawDegrees"})
                frame = (m["key"], tuple(m["pivotCm"]), m["yawDegrees"])
                self.assertNotIn(frame, frames)
                frames.add(frame)
            for m in row["caps"]:
                self.assertIn(m["kind"], {"trim", "roof", "floor"})
                self.assertGreater(min(m["sizeCm"]), 0)

    def test_wide_lots_preserve_original_parts_and_move_only_stairs(self):
        wide = {t["style"]: t for t in self.rows if t["id"].endswith("_original")}
        self.assertEqual(len(wide), 4)
        for example in self.catalog["examples"]:
            row = wide[example["key"]]
            lo, hi = row["boundsCm"]
            self.assertGreater(hi[0]-lo[0], 1650)
            self.assertTrue(all(c["kind"] == "trim" for c in row["caps"]))
            self.assertEqual(Counter(m["key"] for m in row["components"]),
                             Counter(m["key"] for m in example["items"]))
            original = [m for m in example["items"] if not m["key"].startswith("escape_")]
            regular = [m for m in row["components"] if not m["key"].startswith("escape_")]
            for item, m in zip(original, regular):
                x, y, z = item["p"]
                self.assertEqual(m["key"], item["key"])
                self.assertEqual(m["pivotCm"], [x if row["style"] == "library" else x-800, -y, z])
                self.assertEqual(m["yawDegrees"], -item["angle"])

    def test_escape_groups_clear_the_entrance_and_walls(self):
        directions = set()
        no_stairs = set()
        with_stairs = set()
        for row in self.rows:
            stairs = [m for m in row["components"] if m["key"].startswith("escape_")]
            size = (row["style"], row["floors"], row["bays"], row["depthBays"])
            if not stairs:
                no_stairs.add(size)
                continue
            with self.subTest(name=row["id"]):
                if not row["id"].endswith("_original"):
                    with_stairs.add(size)
                yaw = stairs[0]["yawDegrees"]
                directions.add(yaw)
                self.assertIn(yaw, (-90, 90))
                side = -yaw//90
                self.assertEqual({m["yawDegrees"] for m in stairs}, {yaw})
                self.assertEqual(Counter(m["key"] for m in stairs), Counter(
                    escape_landing_open_l_base=1, escape_landing_open_r_base=1,
                    escape_landing_open_r=row["floors"]-2, escape_rise=row["floors"]-2))
                back = -400*row["depthBays"]
                front = back+800
                boxes = list(_boxes(row, self.parts))
                outer = [b for b in boxes if b[0].startswith("escape_")]
                start = min(min(side*lo[0], side*hi[0]) for _, lo, hi in outer)
                self.assertGreater(start, 200*row["bays"])
                self.assertAlmostEqual(min(lo[1] for _, lo, _ in outer), back, delta=.02)
                self.assertAlmostEqual(max(hi[1] for _, _, hi in outer), front, delta=.02)
                # 以完整梯组包围检测侧向外挑物。托座可以接触，窗台、管线和挑檐须分离。
                for key, lo, hi in boxes:
                    if (key.startswith("escape_") or hi[1] <= back+.01 or lo[1] >= front-.01
                            or hi[2] <= 300 or lo[2] >= row["floors"]*360-200):
                        continue
                    gap = start-max(side*lo[0], side*hi[0])
                    self.assertGreaterEqual(gap, -.001 if key == "trim" else 1.99, key)
        self.assertEqual(directions, {-90, 90})
        self.assertTrue(with_stairs <= no_stairs)

    def test_bounds_and_contact(self):
        # 直接变换每件八个角点，独立覆盖斜放道具、负枢轴和补板。
        for row in self.rows:
            with self.subTest(name=row["id"]):
                boxes = list(_boxes(row, self.parts))
                for side, extreme in enumerate((min, max)):
                    for i, actual in enumerate(row["boundsCm"][side]):
                        self.assertAlmostEqual(actual, extreme(b[side+1][i] for b in boxes), places=5)
                self.assertEqual(_floating(boxes), [])

    def test_narrow_lots(self):
        choices = {}
        for row in self.small:
            lo, hi = row["boundsCm"]
            self.assertLessEqual(hi[0]-lo[0], 1650)
            self.assertLessEqual(hi[1]-lo[1], 1800)
            self.assertEqual(sum(m["kind"] == "roof" for m in row["caps"]), 1)
            self.assertTrue(any(m["key"] in {"shop_portal", "spring_atelier", "spring_hall",
                                             "hd_civic_fan", "cafe_door"} and m["yawDegrees"] == 0
                                for m in row["components"]))
            if hi[0]-lo[0] <= 1233:
                bucket = (row["style"], row["floors"], row["bays"], row["depthBays"])
                choices[bucket] = choices.get(bucket, 0)+1
        for spec in itertools.product(("cafe", "bookshop", "limestone"), (3, 4, 5), (2, 3), (2, 3)):
            self.assertGreaterEqual(choices.get(spec, 0), 2, spec)
        civic = {m["key"] for t in self.small if t["style"] == "library" and t["bays"] == 3
                 for m in t["components"]}
        self.assertTrue({"hd_lib_arcade_330", "hd_lib_study_330", "hd_lib_arcade_300", "hd_lib_study_300"} <= civic)

    def test_shop_wall_continuity(self):
        for row in self.small:
            if row["style"] == "library":
                continue
            with self.subTest(name=row["id"]):
                groups = _walls(row)
                self.assertEqual(set(groups), set(itertools.product(range(0, row["floors"]*360, 360),
                                                                    (0, 90, -90, 180))))
                for (_, yaw), spans in groups.items():
                    half = 200*row["bays"]
                    start, end = (-400*row["depthBays"], 0) if abs(yaw) == 90 else (-half, half)
                    for a, b in sorted(spans):
                        self.assertEqual(start, a)
                        start = b
                    self.assertEqual(start, end)


if __name__ == "__main__":
    unittest.main()
