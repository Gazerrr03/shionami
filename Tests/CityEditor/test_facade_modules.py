"""四面模块拆分和 PCG 回执。使用真实街坊试排，工程隔离在 Saved/Temp。"""
from copy import deepcopy
import hashlib
import json
import math
import unittest

from test_city_phase1 import CityServer, Isolated, Project, Rejected
from test_city_phase4 import DEFAULT
from test_city_studio import model, receipt, studio
from test_city_author import authored
from CityPlanning import facade_modules as modules, refinement as ref


def example(overrides=None, **changes):
    values = dict(bays=4, doorPct=25, servicePct=25)
    values.update(changes)
    b = model(studio(), **values)
    modules.configure(b, overrides or {})
    return b


class FacadeSlots(unittest.TestCase):
    def test_world_frame_and_continuous_ports(self):
        # 标高 100 cm，临街边推进方向 +Y，建筑向 -X 进深。
        b = example({"front/f2/b1":"balcony", "right/f1/b4":"solid", "left/f2/b1":"shop"})
        result = modules.manifest([b])
        self.assertEqual((result["version"], result["unit"], result["buildingCount"]), (1, "cm", 1))
        entry, = result["buildings"]
        self.assertEqual(entry["columns"], [4,4,4,4])
        self.assertEqual([f["moduleCount"] for f in entry["faces"]], [16]*4)
        values = {s["key"]: s for s in entry["slots"]}
        self.assertEqual(len(values), 64)
        self.assertEqual(len({s["id"] for s in entry["slots"]}), 64)
        self.assertEqual([values[k]["kind"] for k in ("front/f1/b1","front/f1/b2","rear/f1/b4","rear/f1/b1",
                         "front/f2/b1","right/f1/b4","left/f2/b1")],
                         ["shop","door","service","window","balcony","solid","shop"])
        first = values["front/f1/b1"]
        self.assertEqual(first["centerCm"], [190,-175,265])
        self.assertEqual(first["sizeCm"], [250,20,330])
        self.assertEqual(first["yawDegrees"], 90)
        self.assertEqual(first["normal"], [1,0,0])
        self.assertNotIn("doorCm", first)
        self.assertNotIn("doorOffsetCm", first)
        self.assertEqual(values["front/f1/b2"]["doorCm"], [200,-50,100])
        self.assertEqual(values["rear/f1/b4"]["doorCm"], [-1000,-50,100])
        self.assertEqual(values["front/f1/b2"]["doorOffsetCm"], 0)
        self.assertEqual(values["rear/f1/b4"]["doorOffsetCm"], 0)
        self.assertEqual(first["inCm"], [190,-300,100])
        self.assertEqual(first["outCm"], [190,-50,100])
        self.assertEqual(values["front/f4/b4"]["outCm"], [190,700,1090])
        self.assertEqual(values["right/f1/b1"]["sizeCm"], [300,20,330])
        for current, following in zip(entry["slots"], entry["slots"][1:]):
            if current["bay"] < 4:
                self.assertEqual(current["outCm"], following["inCm"])
        self.assertEqual(sum(r["count"] for r in result["types"]), 64)

    def test_fabrication_rounding_and_noncentral_doors(self):
        a = example(doorPct=35, servicePct=68, corridor="closed")
        b = example()
        b["id"] += "-x"
        b["footprintCm"][1][1] += .000008
        b["footprintCm"][2][1] += .000008
        c = example()
        c["id"] += "-y"
        c["footprintCm"][1][1] += .02
        c["footprintCm"][2][1] += .02
        table = modules.manifest([a,b,c])
        slots = {s["id"]: s for row in table["buildings"] for s in row["slots"]}
        door, service = slots[a["id"]+"/front/f1/b2"], slots[a["id"]+"/rear/f1/b2"]
        self.assertEqual((door["doorOffsetCm"], service["doorOffsetCm"]), (100,70))
        self.assertEqual(service["doorCm"], a["detail"]["serviceDoorCm"])
        groups = table["fabricationTypes"]
        self.assertEqual(sum(t["count"] for t in groups), len(slots))
        self.assertEqual([g["count"] for g in groups], sorted((g["count"] for g in groups), reverse=True))
        self.assertEqual([g["sizeCm"][0] for g in table["types"] if g["kind"]=="door"], [250,250.000002,250.005])
        self.assertEqual([(g["sizeCm"][0],g["count"]) for g in groups if g["kind"]=="door"], [(250,2),(250.01,1)])
        for g in groups:
            self.assertEqual(slots[g["sampleId"]]["kind"], g["kind"])
            self.assertLessEqual(abs(slots[g["sampleId"]]["sizeCm"][0]-g["sizeCm"][0]), .005001)

    def test_rotated_slots_and_manual_mass(self):
        mass = dict(format="obj", digest="a"*24, widthCm=760, depthCm=315, heightCm=660)
        b = example(bays=3, floors=2, p1=mass)
        def rotate(p):
            return [p[0]*.6-p[1]*.8+1100, p[0]*.8+p[1]*.6-9800, *p[2:]]
        b["footprintCm"] = [rotate(p) for p in b["footprintCm"]]
        b["doorCm"] = rotate(b["doorCm"])
        b["detail"]["serviceDoorCm"] = rotate(b["detail"]["serviceDoorCm"])
        row, = modules.manifest([b])["buildings"]
        self.assertEqual(row["columns"], [3,1,3,1])
        self.assertEqual(row["moduleCount"], 16)
        for slot in row["slots"]:
            i = modules.FACES.index(slot["face"])
            a = b["footprintCm"][i]
            z = slot["centerCm"][2]
            self.assertEqual(z, 100+(slot["floor"]-.5)*330)
            angle = math.radians(slot["yawDegrees"])
            normal = slot["normal"]
            self.assertAlmostEqual(normal[0], math.sin(angle))
            self.assertAlmostEqual(normal[1], -math.cos(angle))
            self.assertAlmostEqual(sum((slot["centerCm"][j]-a[j])*normal[j] for j in (0,1)), -10, places=5)
            self.assertAlmostEqual(math.dist(slot["inCm"], slot["outCm"]), slot["sizeCm"][0], places=5)

    def test_door_boundaries_and_override_limits(self):
        for pct, front, rear in ((10,1,4),(25,2,4),(50,3,3),(75,4,2),(90,4,1)):
            b = example(doorPct=pct, servicePct=pct)
            slots = modules.manifest([b])["buildings"][0]["slots"]
            doors = {slot["kind"]: slot["key"] for slot in slots if slot["kind"] in ("door","service")}
            self.assertEqual(doors, dict(door=f"front/f1/b{front}", service=f"rear/f1/b{rear}"))
        for slot in ("front/f1/b2", "rear/f1/b4", "right/f5/b1", "left/f1/b5"):
            with self.subTest(slot=slot), self.assertRaises(Rejected):
                example({slot: "window"})
        for value in (True, [], None, {"front/f1/b3":"balcony"}, {"left/f1/b1":"door"},
                      {"rear/f1/b2":"service"}, {"left/f2/b1":{}}, {"left/f1/b0":"shop"},
                      {"front/f01/b1":"window"}, {"front/f13/b1":"window"}, {"right/f1/b7":"window"},
                      {"side/f1/b1":"window"}, {"../path":"window"}, {"front/f1/b1":"asset/path"}):
            with self.subTest(value=value), self.assertRaises(Rejected):
                modules.validate(value, "building")
        for bad in (None, 0, 1, "true", {}):
            with self.subTest(value=bad), self.assertRaises(Rejected):
                ref.validate(dict(ref.DEFAULT, modular=bad))
        b = example({"rear/f12/b6":"solid"}, bays=6, floors=12)
        slots = modules.manifest([b])["buildings"][0]["slots"]
        self.assertEqual(len(slots), 240)
        self.assertEqual(next(x for x in slots if x["key"]=="rear/f12/b6")["kind"], "solid")

    def test_receipt_order_counts_and_changed_kinds(self):
        def digest(rows):
            return hashlib.sha256("\n".join(rows).encode()).hexdigest()[:16]
        first = example({"rear/f3/b2":"shop"})
        second = example({"left/f2/b1":"balcony"}, bays=2)
        second["id"] = "b-b123456789abc-1-1"
        buildings = [first,second]
        rows, signatures = [], []
        for b in buildings:
            row = receipt(b)["detailReadback"][0]
            slots = modules.manifest([b])["buildings"][0]["slots"]
            sig = digest([s["key"]+"="+s["kind"] for s in slots])
            row.update(instances=2*len(slots)+4, moduleCount=len(slots), moduleInstances=2*len(slots), moduleDigest=sig)
            rows.append(row)
            signatures.append(b["id"]+"="+sig)
        answer = dict(detailCount=2, serviceDoorCount=2, joinedRoofCount=0, p1Count=0, fallbackCount=0,
                      frontageInstances=232, detailReadback=rows, moduleCount=112, moduleInstances=224,
                      moduleDigest=digest(sorted(signatures)))
        self.assertEqual(ref.verify_detail(answer, buildings)["moduleCount"], 112)
        for patch in (dict(moduleCount=True), dict(moduleInstances=222), dict(moduleDigest=digest(signatures))):
            with self.assertRaises(Rejected):
                ref.verify_detail(dict(answer, **patch), buildings)
        for patch in (dict(moduleCount=63), dict(moduleInstances=133), dict(moduleInstances=True), dict(moduleDigest=None)):
            with self.assertRaises(Rejected):
                ref.verify_detail(dict(answer, detailReadback=[dict(rows[0], **patch), rows[1]]), buildings)
        first["detail"]["modules"]["overrides"]["rear/f3/b2"] = "window"
        with self.assertRaises(Rejected):
            ref.verify_detail(answer, buildings)


class DistrictModules(Isolated):
    template = None

    def setUp(self):
        super().setUp()
        server = CityServer(self.root)
        self.addCleanup(server.server_close)
        self.call = server.dispatch
        if type(self).template is None:
            roads = self.call("roadread", {})["rules"]
            layer = self.call("districtplan", self.request(rules=roads, options=DEFAULT))
            type(self).template = self.call("refineexample", self.request(rules=layer["rules"]))
        self.rules = deepcopy(self.template["rules"])
        self.key = self.template["selected"]
        self.config = self.rules["refine"]
        self.config["modular"] = True
        self.row = self.config["edits"][self.key]
        self.row["modules"] = {"right/f2/b1":"balcony"}

    def preview(self, revision=12):
        return self.call("roadpreview", self.request(revision, rules=self.rules))

    def test_city_manifest_persists_with_undo_and_preserves_ticket(self):
        trial = self.preview()
        frontage = trial["geometry"]["frontage"]
        summary = frontage["moduleSummary"]
        self.assertEqual(summary["buildingCount"], 92)
        self.assertEqual(summary["preserved"], [])
        data = self.call("modulemanifest", self.request(rules=self.rules))
        self.assertEqual(data, modules.manifest(reversed(frontage["buildings"])))
        self.assertEqual(data["moduleCount"], summary["moduleCount"])
        self.assertEqual(sum(b["moduleCount"] for b in data["buildings"]), data["moduleCount"])
        self.assertEqual(sum(t["count"] for t in data["types"]), data["moduleCount"])
        slots = [s for b in data["buildings"] for s in b["slots"]]
        self.assertEqual(len({s["id"] for s in slots}), len(slots))
        self.assertEqual(sum(s["kind"] in ("door", "service") for s in slots), 184)
        self.assertEqual(next(s for s in slots if s["id"]==self.key+"/right/f2/b1")["kind"], "balcony")
        print(f"街坊 92 栋 · {len(slots)} 槽 · {len(data['fabricationTypes'])} 种制作规格 · 清单 {len(json.dumps(data))} 字节")
        with self.assertRaises(Rejected):
            self.call("modulemanifest", self.request(rules=self.rules, path="outside"))
        self.call("commit", self.request(previewId=trial["previewId"]))
        saved = Project(self.root).dispatch("roadread", {})
        self.assertEqual(saved["geometry"]["frontage"], frontage)
        self.assertEqual(saved["rules"]["refine"], self.config)
        self.assertNotIn("street", self.call("undo", self.request(13))["project"])
        self.assertEqual(self.call("redo", self.request(14))["project"]["street"]["refine"], self.config)
        del self.row["modules"]
        with self.assertRaises(Rejected) as exc:
            self.preview(15)
        self.assertEqual(exc.exception.info["code"], "PROTECTED_BUILDING")
        self.row["modules"] = {}
        self.assertFalse(self.preview(15)["issues"])

    def test_manual_facades_take_priority_and_toggling_preserves_edits(self):
        self.config["modular"] = False
        disabled = self.preview()["geometry"]["frontage"]
        self.assertNotIn("moduleSummary", disabled)
        self.assertFalse(any("modules" in b["detail"] for b in disabled["buildings"]))
        with self.assertRaises(Rejected):
            self.call("modulemanifest", self.request(rules=self.rules))
        self.config["modular"] = True
        self.row.update(author=authored(), floors=4, bays=3)
        plain = [b for b in disabled["buildings"] if b["id"] not in self.config["edits"]]
        for b, change in zip(plain, [dict(studio=studio(sign="board")), dict(part="missing/example"), dict(studio=studio())]):
            self.config["edits"][b["id"]] = dict(change, anchor=b["anchor"])
        trial = self.preview()
        frontage = trial["geometry"]["frontage"]
        self.assertEqual(frontage["moduleSummary"]["buildingCount"], 89)
        kept = {r["id"]: r["reason"] for r in frontage["moduleSummary"]["preserved"]}
        self.assertEqual(kept, {self.key:"author", plain[0]["id"]:"studio", plain[1]["id"]:"fallback"})
        for b in frontage["buildings"]:
            self.assertEqual("modules" in b["detail"], b["id"] not in kept)
        self.assertEqual(trial["rules"]["refine"]["edits"][self.key]["modules"], {"right/f2/b1":"balcony"})
        self.assertEqual(modules.manifest(frontage["buildings"])["preserved"], frontage["moduleSummary"]["preserved"])


if __name__ == "__main__":
    unittest.main()
