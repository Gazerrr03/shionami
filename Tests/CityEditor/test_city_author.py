"""以原建筑工具真实求解表验证单栋存档。测试仅操作 Saved/Temp 内的隔离工程。"""

from copy import deepcopy
import json
import os
import subprocess
import unittest

from test_city_phase1 import CityServer, Isolated, Project, Rejected, ROOT
from test_city_phase4 import DEFAULT
from CityPlanning import refinement as ref
from phase1_ue_bridge import frontages, detail_readback
import city_plan


SOLVE = """
const F=require('./Scripts/LevelControl/Web/city_form.js'),R=require('./Scripts/LevelControl/Web/city_recipe.js'),Roof=require('./Scripts/LevelControl/Web/city_roof.js'),Skins=require('./Scripts/LevelControl/Web/city_skins.js');
const params=F.normalize({...F.defaults,widthCm:1136.8,depthCm:1200,floors:4,groundCm:330,floorCm:330,parapetCm:0,bays:3,corner:'square',annex:'none',priority:'P1',interior:'shop',use:'shop',window:'curtain',signType:'fascia',signText:'CAFE',entryOffsetCm:100,facadeFinish:'street'});
const state={name:'沿街建筑 36',params,nightPercent:52};
const front=Skins.list(state).find(x=>x.id==='front');
state.envelope={version:1,faces:[{...Skins.defaults(front),fromFloor:2,toFloor:3,kind:'plain',material:'brick',color:'#ABCDEF'}],roof:Roof.defaults('equipment')};
state.plan={version:1,levels:[{floor:1,walls:[{id:'wall1',a:[-300,120],b:[300,120],thicknessCm:10,finish:'oak',doors:[{id:'door1',widthCm:100,heightCm:210,offsetCm:200,hinge:'left',swing:1}]}],rooms:[]}]};
const solved=R.solve(state);state.params=solved.params;
const style=R.style('brick');const parts=solved.parts.map(row=>row.slice(1,10));
process.stdout.write(JSON.stringify({state,style,parts,original:solved.parts}));
"""


def authored(with_source=False):
    tmp = str(ROOT/"Saved/Temp")
    solved = subprocess.run(["node", "-e", SOLVE], cwd=ROOT, capture_output=True, check=True,
                            env=dict(os.environ, TMP=tmp, TEMP=tmp, TMPDIR=tmp), timeout=15)
    value = json.loads(solved.stdout)
    original = value.pop("original")
    return (value, original) if with_source else value


class Author(Isolated):
    template = source = None

    def setUp(self):
        super().setUp()
        self.server = CityServer(self.root)
        self.addCleanup(self.server.server_close)
        self.call = self.server.dispatch
        if type(self).source is None:
            type(self).source, type(self).original = authored(with_source=True)
            roads = self.call("roadread", {})["rules"]
            layer = self.call("districtplan", self.request(rules=roads, options=DEFAULT))
            type(self).template = self.call("refineexample", self.request(rules=layer["rules"]))
        self.rules = deepcopy(self.template["rules"])
        self.key = self.template["selected"]
        self.config = self.rules["refine"]
        self.row = self.config["edits"][self.key]
        self.data = deepcopy(self.source)
        self.row.update(author=self.data, floors=4, bays=3,
                        studio=dict(sign="awning", windows=[], levels=[], props=[]))

    def preview(self, revision=12, **fields):
        return self.call("roadpreview", self.request(revision, rules=self.rules, **fields))

    def commit(self, pending):
        return self.call("commit", self.request(pending["baseRevision"], previewId=pending["previewId"]))

    def building(self, trial):
        return next(b for b in trial["geometry"]["frontage"]["buildings"] if b["id"] == self.key)

    def invalid(self, data):
        self.row["author"] = data
        with self.assertRaises(Rejected) as ctx:
            ref.validate(self.config)
        self.assertEqual(ctx.exception.info["code"], "INVALID_REFINEMENT")

    def test_original_materials_and_derived_geometry(self):
        state = self.source["state"]
        self.assertGreater(len(self.data["parts"]), 200)
        roles = {p[0] for p in self.data["parts"]}
        self.assertTrue({"glass", "roof", "ip_trim", "ip_oak_B78255", "env_brick_ABCDEF"} <= roles)
        for material in ("brick", "metal", "stone", "concrete"):
            self.data["style"]["material"] = material
            ref.validate(self.config)
        response = self.call("refineread", self.request(rules=self.rules))
        b = self.building(response)
        self.assertEqual(b["detail"]["author"], dict(style=self.data["style"], parts=self.data["parts"],
                                                    nightPercent=52, use="shop"))
        self.assertNotIn("studio", b["detail"])
        self.assertFalse(b["detail"]["corridor"])
        self.assertEqual(b["doorCm"][0], 5250-state["params"]["entryOffsetCm"])
        self.assertEqual(response["rules"]["refine"]["edits"][self.key]["author"]["state"], state)
        self.assertEqual(response["rules"]["refine"]["edits"][self.key]["studio"]["sign"], "awning")
        self.row["part"] = "missing/NoWall"
        b = self.building(self.preview())
        self.assertTrue(b["detail"]["fallback"])
        self.assertNotIn("author", b["detail"])
        self.assertNotIn("studio", b["detail"])

    def test_adoption_reopen_release_and_undo(self):
        before = self.server.project.path.read_bytes()
        pending = self.preview()
        self.assertEqual(before, self.server.project.path.read_bytes())
        saved = self.commit(pending)
        self.assertEqual(saved["project"]["street"]["refine"]["edits"][self.key]["author"], self.source)
        reopened = Project(self.root)
        self.assertEqual(self.building(reopened.dispatch("roadread", {})), self.building(pending))
        self.config["defaults"]["facade"] = "mixed"
        self.assertEqual(self.building(self.preview(13))["detail"]["author"], self.building(pending)["detail"]["author"])
        del self.row["author"]
        with self.assertRaises(Rejected) as exc:
            self.preview(13)
        self.assertEqual(exc.exception.info["code"], "PROTECTED_BUILDING")
        quick = self.preview(13, releaseIds=[self.key])
        self.assertEqual(self.building(quick)["detail"]["studio"]["sign"], "awning")
        self.commit(quick)
        reopened.dispatch("undo", self.request(14))
        self.assertEqual(self.building(reopened.dispatch("roadread", {})), self.building(pending))
        reopened.dispatch("redo", self.request(15))
        self.assertNotIn("author", self.building(reopened.dispatch("roadread", {}))["detail"])

    def test_reject_unsupported_reference_and_fields(self):
        state, style = self.data["state"], self.data["style"]
        for change in (dict(material="original"), dict(color="#0000"), dict(accent=123),
                       dict(path="file:///etc"), dict(material="/Game/Wall")):
            self.invalid(dict(self.data, style=dict(style, **change)))
        for change in (dict(name="../other"), dict(name="<script>"), dict(positionCm=[0,0,0]),
                       dict(assetPath="/Game"), dict(yawDegrees=90), dict(nightPercent=True), dict(nightPercent=101),
                       dict(cityModules="[]"), dict(command="apply"), dict(plan={}), dict(envelope={"link":"game"})):
            self.invalid(dict(self.data, state=dict(state, **change)))
        for change in (dict(annex="back"), dict(corner="round"), dict(groundCm=340), dict(floors=13),
                       dict(annexFloors=True), dict(bays=7), dict(unknown=True), dict(signText="x/y"),
                       dict(use="new"), dict(periodRoof="asset"), dict(entryOffsetCm=5000)):
            self.invalid(dict(self.data, state=dict(state, params=dict(state["params"], **change))))
        for k in ("rooms", "walls"):
            bad = deepcopy(self.data)
            bad["state"]["plan"]["levels"][0][k].append(dict(cmd="apply"))
            self.invalid(bad)
        self.invalid(dict(self.data, op="commit"))
        self.invalid(None)

    def test_invalid_parts_and_budgets(self):
        part = self.data["parts"][0]
        for index, bad in [(0, "arbitrary"), (0, "env_bad_000000"), (0, "/Game/SomeAsset"),
                           (1, "mesh"), (1, []), (2, 10000), (3, None), (4, 4000), (5, False),
                           (6, -1), (7, float("inf")), (8, 721), (8, float("nan"))]:
            with self.subTest(index=index, bad=bad):
                changed = list(part)
                changed[index] = bad
                self.invalid(dict(self.data, parts=[changed]))
        for bad in ([], None, [part[:8]], [part+["external"]], [part]*(ref.AUTHOR_PART_LIMIT+1)):
            self.invalid(dict(self.data, parts=bad))
        self.row["author"] = dict(self.data, parts=[part]*ref.AUTHOR_PART_LIMIT)
        ref.validate(self.config)
        for index in range(5):
            self.config["edits"][f"b-b123456789abc-1-{index}"] = self.row
        with self.assertRaisesRegex(Rejected, "合计"):
            ref.validate(self.config)

    def test_anchor_and_physical_dimensions(self):
        self.data["state"]["params"]["depthCm"] -= 1
        with self.assertRaisesRegex(Rejected, "基底"):
            self.preview()
        self.data["state"]["params"]["depthCm"] += 1
        self.row["floors"] = 5
        with self.assertRaisesRegex(Rejected, "楼层或开间"):
            self.preview()
        self.row["floors"] = 4
        joined = next(edit for edit in self.config["edits"].values() if edit.get("partner"))
        joined["author"] = self.data
        with self.assertRaisesRegex(Rejected, "拆分"):
            self.preview()

    def test_receipt_checks_materials_night_windows_and_rotated_bounds(self):
        b = dict(id=self.key, zCm=100, footprintCm=[[100,200], [100,1200], [-1100,1200], [-1100,200]],
                 detail=dict(author=dict(parts=[["glass", "box", 100,200,150,80,120,300,90]],
                                         style=self.data["style"], nightPercent=52, use="shop")))
        row = dict(id=self.key, instances=2, authorParts=1, authorStyle=self.data["style"],
                   authorNightPercent=52, authorNightInstances=1, authorBoundsCm=[[-740,740,100], [-660,860,400]])
        answer = dict(detailCount=1, serviceDoorCount=0, joinedRoofCount=0, p1Count=0, fallbackCount=0,
                      frontageInstances=2, authorCount=1, detailReadback=[row])
        self.assertEqual(ref.verify_detail(answer, [b])["authorCount"], 1)
        for patch in (dict(authorCount=True), dict(serviceDoorCount=1), dict(frontageInstances=3), dict(authorCount=0)):
            with self.assertRaises(Rejected):
                ref.verify_detail(dict(answer, **patch), [b])
        for change in (dict(authorStyle={}), dict(authorParts=True), dict(authorNightPercent=42),
                       dict(instances=1), dict(authorNightInstances=-1), dict(authorBoundsCm=None),
                       dict(authorBoundsCm=[[-730,740,100], [-660,860,400]])):
            with self.assertRaises(Rejected):
                ref.verify_detail(dict(answer, detailReadback=[dict(row, **change)]), [b])

    def test_original_modules_round_trip_through_qa_bridge(self):
        b = self.building(self.preview())
        packet = {k:b[k] for k in ("id", "parcelId", "blockId", "roadId", "footprintCm", "zCm", "doorCm",
                                  "streetCm", "heightCm", "floors", "detail")}
        planned, = frontages([packet])
        art = planned["author"]
        self.assertGreater(art["night"], 0)
        self.assertEqual(art["parts"], len(self.source["parts"]))
        rows = json.loads(art["modules"])
        # 用带原始墙段键的 CityPlan 编译结果独立核对九列回传转码，含端盖朝向与四个 UV 参数。
        state = self.source["state"]
        expected = json.loads(city_plan.compile_panels(dict(cityForm=state["params"], cityPlan=state["plan"]),
                                                       json.dumps(self.original)))
        body = rows[:art["parts"]]
        self.assertEqual({r[2] for r in body if city_plan.panel_role(r[1])}, {"panel", "cap", "jamb"})
        self.assertEqual([r[1:11]+r[12:] for r in body], [r[1:11]+r[12:] for r in expected])
        self.assertTrue(all(row[1] == "room" for row in rows[art["parts"]:]))
        counts = [art["parts"], art["night"]] + [0]*30
        answer = detail_readback([planned], counts, [None], [None], author_bounds=ref._author_bounds(packet))
        answer["frontageInstances"] = sum(counts)
        checked = ref.verify_detail(answer, [packet])
        self.assertEqual(checked["authorCount"], 1)
        self.assertEqual(checked["serviceDoorCount"], 0)
        self.assertEqual(checked["detailReadback"][0]["authorStyle"], self.data["style"])


if __name__ == "__main__":
    unittest.main()
