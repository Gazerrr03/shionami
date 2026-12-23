"""街坊事务与真实 UE 回执的边界。仅使用独立临时工程。"""
from copy import deepcopy
import unittest
from test_city_phase1 import Isolated, MAP_NAME, Project, QADisplay, Rejected
from CityPlanning import frontage


class BlockTransactions(Isolated):
    def setUp(self):
        super().setUp()
        self.project = Project(self.root)
        self.call = self.project.dispatch
        self.rules = self.call("blockexample", {})["rules"]

    def preview(self, rev=12):
        return self.call("roadpreview", self.request(rev, rules=self.rules))

    def commit(self, p):
        return self.call("commit", self.request(p["baseRevision"], previewId=p["previewId"]))

    def test_preview_rollback_and_reopen(self):
        before = self.project.path.read_bytes()
        trial = self.preview()
        plan = trial["geometry"]["frontage"]
        self.assertEqual(len(plan["buildings"]), 64)
        self.assertFalse(trial["issues"])
        self.assertEqual(self.project.path.read_bytes(), before)
        self.call("cancel", self.request(previewId=trial["previewId"]))
        with self.assertRaises(Rejected):
            self.commit(trial)
        self.assertEqual(self.project.path.read_bytes(), before)
        again = self.preview()
        changed = self.commit(again)
        saved = changed["project"]
        self.assertEqual(changed["undoStepsAdded"], 1)
        self.assertNotIn("geometry", saved)
        self.assertEqual(saved["frontageIndex"], frontage.inventory(plan))
        self.assertEqual(len(saved["frontageIndex"]), 132)
        self.assertTrue(all(saved["versions"][k] == 13 for k in saved["frontageIndex"]))
        reopened = Project(self.root)
        self.assertEqual(reopened.dispatch("roadread", {})["geometry"]["frontage"], plan)
        self.assertNotIn("street", self.call("undo", self.request(13))["project"])
        self.assertEqual(self.call("redo", self.request(14))["project"]["frontageIndex"], saved["frontageIndex"])

    def test_one_building_preserved_and_released(self):
        p = self.preview()
        self.commit(p)
        key = p["geometry"]["frontage"]["buildings"][7]["id"]
        self.rules["frontage"]["overrides"] = {key:{"floors":12}}
        single = self.preview(13)
        self.assertEqual(set(single["changedIds"]), {"street/rules","frontage/"+key})
        self.assertEqual(self.commit(single)["project"]["versions"]["frontage/"+key], 14)
        self.rules["frontage"].update(floors=6, variation=0, seed=201)
        updated = self.preview(14)["geometry"]["frontage"]
        for b in updated["buildings"]:
            self.assertEqual(b["floors"], 12 if b["id"] == key else 6)
        self.rules["frontage"]["overrides"][key]["omit"] = True
        vacant = self.preview(14)
        self.assertEqual(vacant["removedIds"], ["frontage/"+key])
        self.assertEqual(len(vacant["geometry"]["frontage"]["parcels"]),64)
        self.assertEqual(self.commit(vacant)["project"]["deleted"]["frontage/"+key],15)

    def test_select_one_parcels_only_then_remove_network(self):
        p = self.preview()
        block = p["geometry"]["blocks"][0]["id"]
        self.rules["frontage"].update(blockIds=[block],mode="parcels")
        g = self.preview()["geometry"]
        plan = g["frontage"]
        self.assertEqual(plan["buildings"], [])
        self.assertEqual(len(plan["parcels"]), 16)
        rows = frontage.ground(g, self.rules["frontage"])
        self.assertEqual(len(rows), 18)
        self.assertEqual([r["id"] for r in rows if r["kind"] == "block"], [block])
        self.rules["roads"] = []
        blank = self.preview()
        self.assertEqual(blank["geometry"]["frontage"]["stats"]["buildingCount"], 0)
        self.assertIn("OPEN_BLOCK", [v["code"] for v in blank["warnings"]])

    def test_old_area_unchanged_and_untrusted_geometry_rejected(self):
        fixed = self.call("preview", self.trial())
        kept = self.commit(fixed)["project"]
        stored = self.commit(self.preview(13))["project"]
        self.assertEqual(stored["areas"], kept["areas"])
        self.assertEqual(stored["results"], kept["results"])
        opts = deepcopy(self.rules["frontage"])
        for inject in [dict(footprintCm=[]),dict(floors=True),dict(depthCm=-100),dict(blockIds=[[]]),
                       dict(overrides={"edge-main":dict(omit=True)}),dict(variation=4),dict(mode="publish")]:
            self.rules["frontage"] = {**opts, **inject}
            with self.subTest(inject=inject), self.assertRaises(Rejected):
                self.preview(14)

    def test_receipt_requires_ground_and_building_readback(self):
        g = self.preview()["geometry"]
        ids = dict(requestId="one", session="local", mapName=MAP_NAME, revision=12)
        packet = dict(ids, roadComponents=g["components"], frontageBuildings=g["frontage"]["buildings"],
                      frontageGround=frontage.ground(g, self.rules["frontage"]))
        reply = dict(ids, ok=True, roadCount=len(g["components"]), measured=[], buildingCount=0,
                     frontageCount=64, frontageInstances=4954, frontageBatches=13, frontageGroundCount=72,
                     frontageDigest="0123456789abcdef", frontageNode="CreatePoints → CityFrontage", frontageTaskId=0,
                     frontageBoundsCm=[[-4500,-17500,0],[15300,-700,1650]])
        self.assertEqual(QADisplay.verify(reply, packet, {})["frontageCount"],64)
        for k,v in (("frontageCount",63),("frontageTaskId",False),("frontageNode",""),("frontageDigest",""),
                    ("frontageBoundsCm",[[0,0,0],[1,2,3]]), ("frontageGroundCount",71),("frontageInstances",40)):
            with self.subTest(key=k), self.assertRaises(Rejected):
                QADisplay.verify({**reply,k:v},packet,{})


if __name__ == "__main__":
    unittest.main()

