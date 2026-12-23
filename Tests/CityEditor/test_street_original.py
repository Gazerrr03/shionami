"""不通过服务器执行。检查雨街试算、楼体保护、方向、标线独立性和构件编译。"""
import json
from pathlib import Path
import sys
import unittest

PROJECT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(PROJECT/"Scripts/LevelControl"))
import live_layout as ll
import street_original
import street_rules


def sample():
    rows = json.loads((PROJECT/"Examples/RainCrossing.json").read_text("utf-8-sig"))["components"]
    rules = dict(version=1, network=True, roads=[
        dict(id="rain_ew", a=[-16800, 0, 15], b=[36000, 0, 15], widthCm=1920),
        dict(id="rain_ns", a=[0, -16800, 15], b=[0, 36000, 15], widthCm=2640)])
    for r in rules["roads"]:
        r.update(rainProfile="RainCrossing", radiusCm=220, walkCm=1500, bikeCm=0, frontCm=3200, depthCm=2400)
    return rules, rows


class RainRoads(unittest.TestCase):
    def test_original(self):
        rules, rows = sample()
        self.assertIs(street_original.preview({"rules": rules}, rows), rows)
        data = dict(previewOriginalRoads=True, rules=rules)
        manual = street_original.preview(data, rows)
        self.assertTrue(street_rules.generate(rules, rows)["issues"])
        self.assertEqual(len(rows)-len(manual), 345)
        result = street_rules.generate(rules, manual)
        self.assertFalse(result["issues"])
        self.assertEqual(result["junctions"][0]["type"], "cross")
        for c in result["components"]:
            if c["role"] in ("road", "walk") and c.get("streetPart") != "infill":
                self.assertAlmostEqual(c["positionCm"][2]+c["sizeCm"][2], 0 if c["role"] == "road" else 15)
        next(c for c in rows if c["id"] == street_original.ROAD)["locked"] = True
        with self.assertRaises(ValueError):
            street_original.preview(data, rows)

    def test_building(self):
        rules, rows = sample()
        manual = street_original.preview(dict(previewOriginalRoads=True, rules=rules), rows)
        blocker = dict(id="rain/architecture/check", kind="box", sizeCm=[100, 100, 500], positionCm=[7500, 0, 15])
        self.assertTrue(street_rules.generate(rules, manual+[blocker])["issues"])
        rules["roads"][0]["walkCm"] = 1800
        self.assertTrue(street_rules.generate(rules, manual)["issues"])

    def test_markings(self):
        rules, _ = sample()
        rules["markingStyle"] = {key:dict(enabled=True, scale=1.5) for key in ("arrow", "center", "stop", "zebra")}
        right = street_rules.generate(rules, [])["components"]
        left = street_rules.generate(dict(rules, trafficSide="left"), [])["components"]
        off = street_rules.generate(dict(rules, markings=False), [])["components"]
        self.assertEqual([c for c in right if c["role"] != "marking"], off)
        ll.compile_scene(dict(components=right))
        for group, sign in ((right,-1),(left,1)):
            incoming = [c for c in group if c["id"].startswith("street/rain_ew/") and c["positionCm"][0]>0
                        and c.get("streetPart") in ("arrow", "stop", "signal")]
            self.assertEqual({c["streetPart"] for c in incoming}, {"arrow", "stop", "signal"})
            self.assertTrue(all(sign*c["positionCm"][1] > 0 for c in incoming))
            self.assertFalse(any(c["collision"] for c in group if c["role"]=="marking"))
        for style in [{"arrow":{"scale":0}},{"any":{}},{"stop":{"enabled":1}}]:
            with self.assertRaises(ValueError):
                street_rules.generate(dict(rules, markingStyle=style), [])


if __name__=="__main__":
    unittest.main()
