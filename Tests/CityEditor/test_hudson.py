"""复核 Hudson 临街总装的原位变换、接缝、排除和材质。只读现有资产。"""
from itertools import product
import json
import math
from pathlib import Path
import sys
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "Scripts/LevelControl"))
from CityPlanning import asset_library, hudson


class HudsonStreet(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.plan = hudson.build(ROOT)
        cls.buildings = cls.plan["buildings"]
        cls.objects = [obj for b in cls.buildings for obj in b["components"]]
        cls.catalog = json.loads((ROOT / "library/kits/hudson/catalog.json").read_bytes())

    def test_exact_assemblies_and_shared_meshes(self):
        self.assertEqual([(b["id"], b["meshCount"], b["instanceCount"]) for b in self.buildings],
                         [("bookshop", 57, 209), ("cafe", 40, 199), ("limestone", 52, 274), ("library", 25, 141)])
        self.assertEqual(len(self.objects), 823)
        self.assertEqual(len({o["id"] for o in self.objects}), 823)
        self.assertEqual(len({o["assetPath"] for o in self.objects}), 143)
        self.assertEqual({o["key"] for o in self.objects}, self.catalog["parts"].keys())
        self.assertEqual(sum(bool(o["collision"]) for o in self.objects), 374)
        self.assertEqual(len({s for o in self.objects for s in o["slots"]}), 14)
        self.assertEqual(self.plan["textureCount"], 36)
        self.assertEqual(self.plan, json.loads(json.dumps(self.plan, allow_nan=False)))

    def test_current_approvals_and_materials(self):
        # 完整核对 PBR 源、发布摘要、版本、审核结论和排除项，独立于运行时的轻量预检。
        rows = {r["key"]: r for r in asset_library.collect()["rows"]}
        excluded = set(json.loads((ROOT / "design/CityAssets/excluded.json").read_bytes()))
        self.assertEqual(len(excluded), self.plan["excludedCount"])
        self.assertEqual(len(excluded), 32)
        self.assertTrue(all(rows[k]["pbr"]["state"] == "已排除" for k in excluded))
        self.assertFalse({o["recipe"] for o in self.objects} & excluded)
        for b in self.buildings:
            self.assertEqual(rows[b["recipe"]]["pbr"]["state"], "仅引用")
        for o in self.objects:
            row = rows[o["recipe"]]
            self.assertEqual(row["pbr"]["state"], "已入库", o["recipe"])
            self.assertEqual(row["meshes"], [o["assetPath"]])
            self.assertEqual(row["slots"], o["slots"])

    def test_all_pivots_match_blender(self):
        # 按源 UID 直接从 Blender 厘米到 UE 世界，独立复算偏心和任意角实例。
        source = {ex["key"]: {p["uid"]: p for p in ex["items"]} for ex in self.catalog["examples"]}
        for b in self.buildings:
            dx, dy, dz = b["offsetCm"]
            for o in b["components"]:
                src = source[b["id"]][o["id"].split("/")[-1]]
                x, y, z = src["p"]
                self.assertLess(math.dist(o["pivotCm"], [dx+x, dy-y, dz+z]), .00001, o["id"])
                self.assertAlmostEqual(math.remainder(o["yawDegrees"] + src["angle"], 360), 0, places=6)
                part = self.catalog["parts"][src["key"]]
                self.assertEqual(o["sizeCm"], part["sourceSizeCm"])
                self.assertEqual(o["sourceOriginCm"], part["sourceOriginCm"])
                self.assertEqual(o["assetPath"], part["assetPath"])

    def test_rotated_mesh_corners_and_curb(self):
        # 重新投影 8 个角，不使用生成器的底心与半宽公式。
        previous = None
        for building in self.buildings:
            points = []
            for o in building["components"]:
                a = math.radians(o["yawDegrees"])
                cos, sin = math.cos(a), math.sin(a)
                px, py, pz = o["pivotCm"]
                for signs in product((-.5, .5), repeat=3):
                    x, y, z = [c+d*s for c, d, s in zip(o["sourceOriginCm"], o["sizeCm"], signs)]
                    points.append((px+x*cos-y*sin, py+x*sin+y*cos, pz+z))
            bounds = [[round(fn(axis), 4) for axis in zip(*points)] for fn in (min, max)]
            self.assertEqual(bounds, building["boundsCm"])
            self.assertEqual(bounds[1][1], 337.5)
            self.assertEqual(bounds[0][2], -18)
            if previous:
                self.assertAlmostEqual(bounds[0][0]-previous[1][0], 1)
            previous = bounds
        self.assertEqual(self.plan["boundsCm"], [[-4428, -1815.5, -18], [4428, 337.5, 1911.9988]])

    def rejected(self, filename, change):
        original = hudson._read

        def substitute(path):
            data = original(path)
            if path.name == filename:
                change(data)
            return data

        with patch.object(hudson, "_read", substitute), self.assertRaises(ValueError):
            hudson.build(ROOT)

    def test_exclusion_has_priority(self):
        self.rejected("excluded.json", lambda keys: keys.append("hudson/shop_books"))
        self.rejected("excluded.json", lambda keys: keys.append("hudson/cafe"))
        self.rejected("review.json", lambda review: review["accepted"].pop("hudson/shop_books"))

    def test_detect_bad_recipe_and_wrong_pivot(self):
        self.rejected("library.json", lambda spec: spec["components"].pop())
        self.rejected("bookshop.json", lambda spec: spec["components"][0].update(mirrorX=True))
        self.rejected("cafe.json", lambda spec: spec["components"][0].update(sizeCm=[50, 50, 50]))
        self.rejected("limestone.json", lambda spec: spec["components"][0].update(positionCm=[0, 0, 0]))
        self.rejected("ue_check.json", lambda doc: doc["meshes"]["shop_books"]["slots"].reverse())


if __name__ == "__main__":
    unittest.main()
