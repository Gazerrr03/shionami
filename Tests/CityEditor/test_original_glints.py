"""原路灯晕的隔离编译测试。只读取发布样例，不执行提交或写入工作区。"""
from copy import deepcopy
import json
from pathlib import Path
import sys
import unittest

PROJECT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(PROJECT / "Scripts/LevelControl"))
import live_layout as ll
import street_original as road


class RainGlints(unittest.TestCase):
    def setUp(self):
        rows = json.loads((PROJECT / "Examples/RainCrossing.json").read_text("utf-8-sig"))["components"]
        self.weather = {c["id"]: c for c in rows if c["id"].startswith("rain/weather/")}
        self.street = [c for c in rows if c["id"].startswith("rain/street/")]
        self.sky, self.glints = self.weather[road.SKY], self.weather[road.GLINTS]
        self.deck = next(c for c in self.street if c["id"] == road.ROAD)
        self.original = deepcopy(list(self.weather.values()) + self.street)
        # 按 original_roads.js 的 v1 归档格式移交环境宿主。
        self.sky["liveEnvironment"] = self.deck.pop("liveEnvironment")
        self.archive = dict(version=1, rows=self.street, environmentId=road.ROAD)
        self.sky["rainRoadArchive"] = self.archive
        self.converted = list(self.weather.values())

    def test_compile_and_restore(self):
        saved = json.dumps(self.converted)
        original = ll.compile_scene(dict(components=self.original))
        self.assertIn(road.GLINTS, [p["id"] for p in original["parts"]])
        for mode in ({}, {"preview": True}, {"preview": True, "detail": True}):
            with self.subTest(mode=mode):
                rebuilt = json.loads(saved)
                compiled = ll.compile_scene(dict(components=rebuilt), **mode)
                baseline = ll.compile_scene(dict(components=self.original), **mode)
                self.assertEqual(compiled["parts"], [p for p in baseline["parts"]
                                 if not p["id"].startswith(("rain/street/", road.GLINTS))])
                self.assertEqual(rebuilt, self.converted)
                if not mode:
                    self.assertEqual(len(compiled["localLights"]), 63)
                    self.assertEqual(compiled["localLights"], original["localLights"])
                    self.assertEqual(compiled["liveEnvironment"], original["liveEnvironment"])
        self.deck["liveEnvironment"] = self.sky.pop("liveEnvironment")
        restored = self.converted + self.sky.pop("rainRoadArchive")["rows"]
        self.assertEqual(ll.compile_scene(dict(components=restored))["parts"], original["parts"])

    def test_unrelated_and_incomplete_archives(self):
        clone = dict(self.glints, id="custom/glow")
        result = ll.compile_scene(dict(components=self.converted + [clone]))
        self.assertIn(clone["id"], [p["id"] for p in result["parts"]])
        self.assertNotIn(road.GLINTS, [p["id"] for p in result["parts"]])
        self.assertFalse(road.archived_glints(self.glints, self.converted + [self.deck]))
        for change in (dict(assetPath=self.sky["assetPath"]), dict(collision=True)):
            self.assertFalse(road.archived_glints(dict(self.glints, **change), self.converted))
        for archive in (None, {}, "v1", dict(self.archive, version=True), dict(self.archive, version=2),
                        dict(version=1, rows=[None]), dict(version=1, rows=[self.deck]),
                        dict(version=1, rows=[c for c in self.street if c != self.deck])):
            self.sky["rainRoadArchive"] = archive
            self.assertFalse(road.archived_glints(self.glints, self.converted))

    def test_archived_glints_are_still_validated(self):
        self.glints["sourceSizeCm"] = [10, 0, 10]
        for preview in (True, False):
            with self.assertRaisesRegex(ValueError, "网格源尺寸"):
                ll.compile_scene(dict(components=self.converted), preview=preview)


if __name__ == "__main__":
    unittest.main()
