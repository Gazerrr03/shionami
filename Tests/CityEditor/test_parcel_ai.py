"""匿名地块接口和原生建筑装配回归。Node 仅执行纯函数，Codex 调用始终替换成本地样本。"""
from copy import deepcopy
import json
from pathlib import Path
import subprocess
import sys
import threading
import time
import unittest
from unittest.mock import patch

PROJECT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(PROJECT/"Scripts/LevelControl"))
import city_building
import parcel_ai
import street_rules


class ParcelPreview(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        raw = subprocess.check_output(["node", str(Path(__file__).with_suffix(".cjs")), "--json"], cwd=PROJECT)
        sample = json.loads(raw)
        cls.context = sample["ctx"]
        cls.answer = sample["answer"]
        cls.buildings = sample["buildings"]

    def setUp(self):
        self.ai = parcel_ai.ParcelAI()
        self.start = dict(action="start", context=deepcopy(self.context))
        invoke = patch.object(parcel_ai.plan_ai, "_invoke", return_value=deepcopy(self.answer))
        self.invoke = invoke.start()
        self.addCleanup(invoke.stop)

    def result(self, start):
        ticket = self.ai.handle(start)
        for _ in range(200):
            status = self.ai.handle(dict(action="poll", **ticket))
            if status["phase"] != "running":
                return status
            time.sleep(.01)
        self.fail("模拟 Codex 未返回。")

    def test_style_only_protects_grade_and_volume(self):
        lots = [dict(id='p01', priority='P2', usage='shop', widthCm=1800, depthCm=1200, heightCm=1420,
                     floors=4, material='brick', window='grid', color='#ABCCDE', accent='#ABC123', litPct=38, freeSides=3)]
        ctx = dict(locks={'operation': 'facade'}, lots=lots)
        self.start['context'] = ctx
        skin = dict(priority='P2', color='#8F8876', accent='#233355', litPct=64, rhythm='regular', pattern='fins')
        answer = dict(note='沿街格栅', rows=[dict(id='p01', window='ribbon', material='metal', facade=skin)])
        self.invoke.return_value = answer
        self.assertEqual(self.result(self.start)['phase'], 'done')
        for k, v in [('priority', 'P1'), ('priority', 'P3'), ('litPct', 101), ('pattern', 'roof'), ('color', 'red')]:
            invalid = deepcopy(answer)
            invalid['rows'][0]['facade'][k] = v
            self.invoke.return_value = invalid
            self.assertEqual(self.result(self.start)['phase'], 'failed')
        lots[0]['priority'] = 'P1'
        with self.assertRaises(ValueError):
            self.ai.handle(self.start)
        lots[0].update(priority='P3', positionCm=[20, 1, 88])
        with self.assertRaises(ValueError):
            self.ai.handle(self.start)

    def test_build_with_grade_and_total_volume(self):
        self.start['context']['locks'].update(priority='P3', totalVolumeM3=12500)
        for row in self.invoke.return_value['rows']:
            row.update(facade=dict(priority='P3', color='#AABBCC', accent='#ACEDFF',
                                   pattern='flat', rhythm='alternate', litPct=26))
        self.assertEqual(self.result(self.start)['phase'], 'done')
        self.invoke.return_value['rows'][0]['facade']['pattern'] = 'project'
        self.assertEqual(self.result(self.start)['phase'], 'failed')
        self.start['context']['locks']['priority'] = 'P1'
        with self.assertRaises(ValueError):
            self.ai.handle(self.start)

    def test_native_buildings(self):
        for c in self.buildings:
            self.assertEqual(c["kind"], "city_building")
            city_building.validate(c, c["sizeCm"])
        self.invoke.assert_not_called()

    def test_road_lots_round_trip(self):
        rules = json.loads((PROJECT/"Docs/Validation/CityEditor/V2/StreetPlan.json").read_text("utf-8"))
        curve = dict(version=1, network=True, roads=[dict(id="arc", a=[-5000, 0, 0], b=[5000, 0, 0],
                     widthCm=800, bikeCm=180, walkCm=380, c1=[-1500, 2000, 0], c2=[2000, 2900, 0])])
        script = """
const P=require('./Scripts/LevelControl/Web/parcel_ai.js'),R=require('./Scripts/LevelControl/Web/city_recipe.js');
const lots=JSON.parse(require('node:fs').readFileSync(0,'utf8')),ids=lots.map((_,i)=>'city/road'+i);
const {buildings}=P.preview(lots,{},null,ids),all=R.scan(buildings);
if(all.some(b=>R.overlaps(b,all).length))throw Error('overlap');
process.stdout.write(JSON.stringify({ctx:P.context(lots,{}),buildings}));
"""
        for network in (rules, curve):
            lots = street_rules.generate(network, [])["lots"]
            self.assertTrue(lots)
            sample = json.loads(subprocess.check_output(["node", "-e", script], input=json.dumps(lots).encode(),
                                                        cwd=PROJECT))
            parcel_ai._context(sample["ctx"])
            buildings = sample["buildings"]
            self.assertEqual(len(buildings), len(lots))
            for c in buildings:
                city_building.validate(c, c["sizeCm"])
            review = street_rules.generate(network, buildings)
            self.assertFalse(review["issues"])
            self.assertFalse(any(l.get("outOfBounds") for l in review["lots"]))
            self.assertEqual({l.get("buildingId") for l in review["lots"]}, {c["id"] for c in buildings})
        self.invoke.assert_not_called()

    def test_only_whitelisted_dimensions(self):
        with patch.object(parcel_ai.plan_ai, "_codex", return_value="codex"):
            self.assertEqual(self.ai.handle(dict(action="status")), {"codex": True})
        result = self.result(self.start)
        self.assertEqual(result, dict(phase="done", answer=self.answer))
        _, prompt, schema = self.invoke.call_args.args
        self.assertEqual(json.loads(prompt.splitlines()[-1]), dict(self.context, request=""))
        self.assertNotIn("private", prompt)
        self.assertNotIn("positionCm", prompt)
        fields = schema["properties"]["rows"]["items"]["properties"]
        self.assertEqual(fields["id"]["enum"], ["p01", "p02"])
        self.assertEqual(self.result(dict(self.start, request="商业在转角。"))["phase"], "done")
        self.assertFalse(self.ai.jobs)

    def test_reject_inputs_before_invocation(self):
        first, second = self.context["lots"]
        for change in (dict(lots=[first, first]), dict(lots=[second]), dict(lots=[]),
                       dict(lots=[dict(first, id="city/hidden")]), dict(lots=[dict(first, positionCm=[1, 2, 3])]),
                       dict(lots=[dict(first, widthCm=True)]), dict(lots=[dict(first, areaM2=float("nan"))]),
                       dict(lots=[dict(first, curved="yes")]), dict(lots=[dict(first, maxHeightCm=801)]),
                       dict(locks=dict(maxVolumeM3=False)), dict(locks=dict(usage="park")),
                       dict(locks=dict(minHeightCm=2000, maxHeightCm=500)), dict(locks=dict(coveragePct=0)),
                       dict(locks=dict(foo=1)), dict(scene={})):
            with self.assertRaises(ValueError):
                self.ai.handle(dict(self.start, context=dict(self.context, **change)))
        for bad in (dict(action="list"), dict(action="connect"), dict(action="cancel", job=[]),
                    dict(action="status", scene={}), dict(self.start, request="长"*801), dict(self.start, name="foo")):
            with self.assertRaises(ValueError):
                self.ai.handle(bad)
        self.invoke.assert_not_called()

    def test_bad_codex_cannot_produce_preview(self):
        home, office = self.answer["rows"]
        for change in (dict(id="p02"), dict(id="private"), dict(usage="other"), dict(material="invalid"),
                       dict(heightCm=True), dict(heightCm=4000), dict(coveragePct=80), dict(unknown=42)):
            self.invoke.return_value = dict(self.answer, rows=[home, dict(office, **change)])
            result = self.result(self.start)
            self.assertEqual(result["phase"], "failed")
            self.assertNotIn("answer", result)
        for answer in (dict(self.answer, rows=[]), dict(self.answer, note="<script>"), dict(self.answer, path="x")):
            self.invoke.return_value = answer
            self.assertEqual(self.result(self.start)["phase"], "failed")
        self.invoke.return_value = self.answer
        self.start["context"]["locks"]["usage"] = "office"
        self.assertEqual(self.result(self.start)["phase"], "failed")

    def test_cancel_and_throttle(self):
        stopped = threading.Event()

        def blocking(job, *unused):
            if job["stop"].wait(2):
                stopped.set()

        self.invoke.side_effect = blocking
        tickets = [self.ai.handle(self.start) for _ in range(2)]
        with self.assertRaises(ValueError):
            self.ai.handle(self.start)
        for ticket in tickets:
            self.assertEqual(self.ai.handle(dict(action="poll", **ticket))["phase"], "running")
            self.assertEqual(self.ai.handle(dict(action="cancel", **ticket))["phase"], "canceled")
            with self.assertRaises(ValueError):
                self.ai.handle(dict(action="poll", **ticket))
        self.assertTrue(stopped.wait(1))


if __name__ == "__main__":
    unittest.main(verbosity=2)
