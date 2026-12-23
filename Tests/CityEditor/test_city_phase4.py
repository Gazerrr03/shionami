"""片区生成、跨工具草案和 UE 中心线回执。全部测试使用临时工程。"""
from copy import deepcopy
import json
import unittest
from unittest.mock import patch

from test_city_phase1 import Isolated, CityServer, Project, Rejected
from CityPlanning import district_network, frontage


DEFAULT = dict(id="d_12345678", boundsCm=[-9800, -21800, 20600, -3000],
               blockWidthCm=9600, blockDepthCm=8200, pattern="grid", branches=True,
               exit="north", seed=19, form="mixed", through="buildings", floors=4)


class DistrictTests(Isolated):
    def setUp(self):
        super().setUp()
        self.server = CityServer(self.root)
        self.addCleanup(self.server.server_close)
        self.call = self.server.dispatch
        self.rules = self.call("roadread", {})["rules"]

    def generate(self, rules=None, **options):
        return self.call("districtplan", self.request(rules=rules or self.rules, options={**DEFAULT, **options}))

    def preview(self, rules):
        return self.call("roadpreview", self.request(rules=rules))

    def test_layers_and_single_history_entry(self):
        before = self.server.project.path.read_bytes()
        roads = self.generate(through="roads")
        rules = roads["rules"]
        self.assertEqual(roads["source"], "local")
        self.assertEqual(len(rules["roads"]), 11)
        self.assertEqual(rules["roads"][0], self.rules["roads"][0])
        geometry = self.preview(rules)["geometry"]
        self.assertEqual(len(geometry["connections"]), 1)
        self.assertEqual(len(geometry["blocks"]), 6)
        self.assertFalse(geometry["frontage"]["parcels"])
        self.assertEqual(frontage.ground(geometry, rules["frontage"]), [])
        lots = self.generate(rules, through="parcels")
        self.assertEqual(lots["summary"]["buildingCount"], 0)
        self.assertEqual(lots["summary"]["parcelCount"], 92)
        buildings = self.generate(lots["rules"])
        self.assertEqual(buildings["rules"]["roads"], rules["roads"])
        trial = self.preview(buildings["rules"])
        self.assertFalse(trial["issues"])
        self.assertEqual(len(trial["geometry"]["frontage"]["buildings"]), 92)
        self.assertEqual(before, self.server.project.path.read_bytes())
        saved = self.call("commit", self.request(previewId=trial["previewId"]))
        self.assertEqual(saved["undoStepsAdded"], 1)
        restored = Project(self.root).dispatch("roadread", {})
        self.assertEqual(restored["geometry"]["districts"], [buildings["summary"]])
        self.assertEqual(restored["geometry"]["frontage"], trial["geometry"]["frontage"])
        self.assertNotIn("street", self.call("undo", self.request(13))["project"])
        self.assertEqual(self.call("redo", self.request(14))["project"]["street"], trial["rules"])

    def test_three_adjacent_blocks_exit_and_browser_roundtrip(self):
        bounds = [-9800, -12600, 20600, -3000]
        generated = self.generate(boundsCm=bounds, branches=False)
        self.assertEqual(len(generated["summary"]["blockIds"]), 3)
        roads = generated["rules"]["roads"]
        self.assertEqual(roads[-1]["b"][1], -800)
        roads[-1]["b"][1] = -800.0
        normalized = json.loads(json.dumps(generated["rules"]), parse_float=lambda n: int(float(n)) if float(n).is_integer() else float(n))
        new = self.generate(normalized, boundsCm=bounds, branches=False, exit="east")
        self.assertGreater(new["rules"]["roads"][-1]["b"][0], bounds[2])
        self.assertEqual(new["summary"]["blockIds"], generated["summary"]["blockIds"])

    def test_new_district_keeps_other_ownership_and_scope(self):
        first = self.generate()
        second = self.generate(first["rules"], id="d_87654321", boundsCm=[25000, -19800, 44800, -3000],
                               through="parcels", branches=False, exit="none")
        self.assertEqual(second["summary"]["buildingCount"], 0)
        self.assertGreater(second["summary"]["parcelCount"], 0)
        scene = self.preview(second["rules"])["geometry"]
        self.assertEqual(scene["districts"], [first["summary"], second["summary"]])
        self.assertEqual(len(scene["frontage"]["buildings"]), first["summary"]["buildingCount"])
        self.assertEqual(second["rules"]["roads"][:11], first["rules"]["roads"])
        with self.assertRaises(Rejected):
            self.generate(second["rules"], id="d_11111111")

    def test_rejection_keeps_prior_preview_and_hand_changes(self):
        rules = self.generate()["rules"]
        trial = self.preview(rules)
        for changes in [dict(floors=True), dict(through="invalid"), dict(boundsCm=[0,0,9000,9000]),
                        dict(boundsCm=[0,12500,9000,22500], exit="south"), dict(seed=-1), dict(extra=True)]:
            with self.subTest(changes=changes), self.assertRaises(Rejected):
                self.generate(rules, **changes)
        custom = deepcopy(rules)
        custom["roads"][1]["name"] = "南门街"
        self.assertEqual(self.generate(custom, floors=8)["rules"]["roads"], custom["roads"])
        with self.assertRaises(Rejected) as denied:
            self.generate(custom, pattern="curve")
        self.assertEqual(denied.exception.info["code"], "MANUAL_ROADS")
        custom["roads"][1]["locked"] = True
        with self.assertRaises(Rejected) as denied:
            self.generate(custom, pattern="curve")
        self.assertEqual(denied.exception.info["code"], "LOCKED")
        saved = self.call("commit", self.request(previewId=trial["previewId"]))
        self.assertEqual(saved["project"]["revision"], 13)
        with self.assertRaises(Rejected) as denied:
            self.generate()
        self.assertEqual(denied.exception.info["code"], "STALE_BASE")

    def test_design_options_and_manual_floor_override(self):
        row = self.generate(form="row")
        other = self.generate(form="detached")
        self.assertGreater(row["summary"]["buildingCount"], other["summary"]["buildingCount"])
        rules = other["rules"]
        plan = self.preview(rules)["geometry"]["frontage"]
        key = plan["buildings"][0]["id"]
        rules["frontage"]["overrides"] = {key: {"floors": 12}}
        new = self.generate(rules, form="detached", floors=7)
        buildings = self.preview(new["rules"])["geometry"]["frontage"]["buildings"]
        self.assertEqual(buildings[0]["floors"], 12)
        self.assertTrue(all(6 <= b["floors"] <= 8 for b in buildings[1:]))

    def test_engine_output_and_wrong_receipts(self):
        display = self.server.display
        change = {}
        def receipt(packet):
            return dict({**packet, "ok":True, "districtTaskId":7, "districtNode":"CreatePoints → CityDistrict",
                         "districtLines":district_network.lines(packet["district"])}, **change)
        with (patch.object(display, "ready", return_value="a"*32),
              patch.object(display, "read", return_value={"districtEditing":True}),
              patch.object(display, "send_packet"), patch.object(display, "receive", side_effect=receipt)):
            result = self.generate()
            self.assertEqual(result["source"], "pcg")
            self.assertEqual(result["districtTaskId"], 7)
            for update in (dict(revision=99), dict(session="wrong"), dict(districtTaskId=True),
                           dict(districtLines=[]), dict(districtNode="bad"), dict(ok=False)):
                change = update
                with self.subTest(update=update), self.assertRaises(Rejected):
                    self.generate()


if __name__ == "__main__":
    unittest.main()
