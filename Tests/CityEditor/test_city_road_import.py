"""在新入口重跑原有真实图纸用例，并检查新工作台的额度、来源和数据隔离。"""
import base64
import json
from pathlib import Path
import sys
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "Tests"))
import test_road_vector as original
from CityPlanning import road_import


class CityImport(original.TestImport):
    @classmethod
    def setUpClass(cls):
        # 共用原适配层的真实格式测试。仅替换测试夹具中的入口，原服务保持不变。
        worker = patch.object(original, "road_vector", road_import)
        worker.start()
        cls.addClassCleanup(worker.stop)

    def test_sixteen_per_batch(self):
        result = original.local([[(n*30, 0), (n*30, 50)] for n in range(17)], limit=48)
        self.assertEqual(result["count"], 17)
        self.assertEqual(result["limit"], 16)
        self.assertTrue(result["overLimit"])
        self.assertFalse(result["roads"])
        self.assertTrue(original.run("Boulevard.svg", limit=1)["overLimit"])

    def test_only_drawing_bytes(self):
        raw = (original.SAMPLES / "Boulevard.svg").read_bytes()
        payload = dict(action="build", file=base64.b64encode(raw).decode(), name="new.SVG")
        saved = json.dumps(payload)
        result = road_import.dispatch(payload)
        self.assertEqual(json.dumps(payload), saved)
        self.assertTrue(all(not r.get("rainProfile") for r in result["roads"]))
        self.assertNotIn("file", result)
        for extra in (dict(path="no-file"), dict(limit=49), dict(limit=True), dict(kind="obj"),
                      dict(action="apply"), dict(file=""), dict(file=None)):
            with self.subTest(extra=extra), self.assertRaises(ValueError):
                road_import.dispatch(dict(payload, **extra))


if __name__ == "__main__":
    unittest.main(verbosity=2)
