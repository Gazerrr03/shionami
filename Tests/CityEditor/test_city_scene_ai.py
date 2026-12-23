"""模型翻译的封闭测试。所有用例都在 CLI 启动前截获调用。"""
import json
from pathlib import Path
import sys
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "Scripts/LevelControl"))
import plan_ai
from CityPlanning.scene_ai import suggest
from CityPlanning.project import Rejected


class SceneAI(unittest.TestCase):
    def setUp(self):
        self.district = dict(target="district",request="弧形街道，五层联排",allowCodex=True)
        self.building = dict(target="building",request="四开间石材立面，主入口 40%",allowCodex=True)
        invoke = patch.object(plan_ai,"_invoke",side_effect=self.translator)
        self.invoke = invoke.start()
        self.addCleanup(invoke.stop)
        self.reply = {}

    def translator(self, job, prompt, schema):
        self.assertEqual(set(job), {"stop"})
        self.assertFalse(job["stop"].is_set())
        self.assertFalse(schema["additionalProperties"])
        self.assertEqual(set(schema["required"]),set(schema["properties"]))
        self.assertFalse({"id","scope","boundsCm","roadIds","projectId","path","code","opId"} & set(schema["properties"]))
        return dict.fromkeys(schema["required"]) | self.reply

    def test_district(self):
        self.reply = dict(pattern="curve",form="row",floors=5,branches=False)
        self.assertEqual(suggest(self.district),dict(target="district",patch=dict(self.reply,through="buildings")))
        _,prompt,_ = self.invoke.call_args.args
        self.assertEqual(json.loads(prompt.splitlines()[-1]),dict(target="district",request=self.district["request"]))

    def test_building(self):
        self.reply = dict(bays=4,doorPct=40,facade="stone")
        self.assertEqual(suggest(self.building),dict(target="building",patch=self.reply))
        self.assertNotIn("exit",self.invoke.call_args.args[-1]["required"])

    def test_consent_and_privacy(self):
        for data in (None,{},dict(self.building,allowCodex=False),dict(self.building,allowCodex=1),
                     dict(self.building,target="city"),dict(self.building,scope="city"),dict(self.building,id="any"),
                     dict(self.district,request="改动 123,456"),dict(self.district,request="上传 E:/foo.obj"),
                     dict(self.district,request="调整d_12345678"),dict(self.district,request="密钥"),
                     dict(self.district,request="一"*301),dict(self.district,request=" ")):
            with self.subTest(data=data), self.assertRaises(Rejected):
                suggest(data)
        self.invoke.assert_not_called()

    def test_fail_closed(self):
        for reply in ({},dict(id="any"),dict(floors=True),dict(floors=13),dict(doorPct=9),dict(roof="joined"),
                      dict(facade=["brick"]),dict(bays=2.5),dict(servicePct=80,doorPct=50,corridor="both")):
            self.reply = reply
            with self.subTest(reply=reply),self.assertRaises(Rejected):
                suggest(self.building)
        for reply in (dict(through="roads",form="row"),dict(branches=1),dict(blockWidthCm=4999)):
            self.reply = reply
            with self.assertRaises(Rejected):
                suggest(self.district)
        self.invoke.side_effect=RuntimeError("Codex 响应超时。")
        with self.assertRaises(Rejected):
            suggest(self.district)


if __name__ == "__main__":
    unittest.main()
