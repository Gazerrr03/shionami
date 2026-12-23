"""第七阶段单栋精修。合成旋转楼核对物理尺寸，实际工程试排只写入 Saved/Temp。"""

from copy import deepcopy
import unittest

from test_city_phase1 import CityServer, Isolated, Project, Rejected
from test_city_phase4 import DEFAULT
from CityPlanning import refinement as ref


def prop(index=1, floor=1, kind="shelf", x=20, y=30, turn=0):
    return dict(id=f"p_{index:08x}", floor=floor, kind=kind, x=x, y=y, turn=turn)


def studio(**changes):
    return dict(deepcopy(ref.EMPTY_STUDIO), **changes)


def sample():
    return studio(sign="board", windows=[dict(floor=3, bay=2, kind="wide"), dict(floor=2, bay=1, kind="balcony")],
                  levels=[dict(floor=3, use="residential"), dict(floor=2, use="office")],
                  props=[prop(2, 1, "table", 24, 65, 2), prop(1, 0, "ac", 15, 25, 1), prop(3, 2, "bed", 75, 35, 3)])


def model(data, **changes):
    # 以 +Y 为临街边正向，楼深朝 -X，基底标高 1 m。
    b = dict(id="b-b123456789abc-1-2", parcelId="lot", roadId="street", floors=4, zCm=100,
             footprintCm=[[200,-300], [200,700], [-1000,700], [-1000,-300]])
    row = dict(dict(anchor=ref._anchor(b), bays=3, studio=data, corridor="both"), **changes)
    ref.validate(dict(ref.DEFAULT, edits={b["id"]:row}))
    ref._apply(b, dict(frontagePathCm=[[300,-300], [300,700]]), row, ref.DEFAULT["defaults"], {})
    return b


def receipt(b):
    row = dict(b["detail"], id=b["id"], instances=46, doorCm=b["doorCm"])
    if "studio" in row:
        row["studio"] = deepcopy(row["studio"])
        for group in ("windows", "levels", "props"):
            row["studio"][group].reverse()
        row["studioMeasured"] = [
            dict(id="p_00000003", positionCm=[-220,450,464], sizeCm=[160,210,58], yawDegrees=180),
            dict(id="p_00000001", positionCm=[-100,-150,1424], sizeCm=[140,90,90], yawDegrees=0),
            dict(id="p_00000002", positionCm=[-580,-60,139.5], sizeCm=[140,75,75], yawDegrees=-90)]
    result = dict(detailCount=1, serviceDoorCount=1, joinedRoofCount=0, p1Count=0, fallbackCount=0,
                  frontageInstances=46, detailReadback=[row])
    if "studio" in row:
        result["studioCount"] = 1
    return result


class Studio(unittest.TestCase):
    def invalid(self, message, data, **changes):
        with self.assertRaises(Rejected) as ctx:
            model(data, **changes)
        self.assertEqual(ctx.exception.info["code"], "INVALID_REFINEMENT")
        self.assertIn(message, ctx.exception.info["message"])

    def test_input_shape_is_strict(self):
        for data, reason in [(None, "sign"), ([], "sign"), ({"sign":"board"}, "windows"),
                             (studio(extra=1), "props"), (studio(sign="marquee"), "招牌"),
                             (studio(levels={}), "清单"), (studio(props=[None]), "编号"),
                             (studio(windows=[{}]*67), "66"), (studio(levels=[{}]*12), "11"),
                             (studio(props=[{}]*25), "24")]:
            with self.subTest(reason=reason):
                self.invalid(reason, data)
        for patch, reason in [(dict(id="bad"), "编号"), (dict(id=[]), "编号"), (dict(floor=True), "屋顶"),
                              (dict(floor=-1), "屋顶"), (dict(floor=5), "4 层"), (dict(kind=[]), "种类"),
                              (dict(kind="ac"), "屋面"), (dict(floor=0), "室内"), (dict(turn=True), "朝向"),
                              (dict(turn=4), "朝向"), (dict(turn=1.0), "朝向"), (dict(x=False), "中心"),
                              (dict(x=50.5), "中心"), (dict(y=101), "中心"), (dict(path="/Game/"), "编号")]:
            with self.subTest(patch=patch):
                self.invalid(reason, studio(props=[dict(prop(), **patch)]))
        self.invalid("重复", studio(props=[prop(), prop(floor=2)]))

    def test_effective_floor_and_bay_limits_and_duplicates(self):
        win = dict(floor=2, bay=1, kind="solid")
        for patch, reason in [(dict(bay=True), "开间"), (dict(floor=1), "二层"), (dict(floor=5), "4 层"),
                              (dict(bay=4), "开间"), (dict(kind="wall"), "窗型"), (dict(extra=True), "窗格")]:
            with self.subTest(patch=patch):
                self.invalid(reason, studio(windows=[dict(win, **patch)]))
        self.invalid("重复", studio(windows=[win, dict(win, kind="narrow")]))
        for level, reason in [(dict(floor=1, use="shop"), "二层"), (dict(floor=5, use="shop"), "4 层"),
                              (dict(floor=2, use="hotel"), "用途"), (dict(floor=True, use="shop"), "二层")]:
            self.invalid(reason, studio(levels=[level]))
        self.invalid("重复", studio(levels=[dict(floor=2, use="shop"), dict(floor=2, use="none")]))
        self.invalid("开间", sample(), bays=1)
        self.invalid("二层", sample(), floors=2)
        dense = studio(sign="blade", windows=[dict(floor=f, bay=i, kind="narrow")
                                            for f in range(2, 13) for i in range(1, 7)],
                       levels=[dict(floor=f, use="none") for f in range(2, 13)],
                       props=[prop(i, i//2+1, "shelf", 20 if i%2 else 80) for i in range(24)])
        self.assertEqual(model(dense, floors=12, bays=6)["detail"]["studio"], dense)

    def test_placement_wall_rotation_touching_and_passage(self):
        def place(*items):
            return model(studio(props=list(items)))
        place(prop(x=9))
        self.invalid("35", studio(props=[prop(x=8)]))
        place(prop(x=6, turn=1))
        self.invalid("35", studio(props=[prop(x=5, turn=1)]))
        place(prop(x=20), prop(2, x=31))
        self.invalid("重叠", studio(props=[prop(), prop(2, x=30)]))
        place(prop(), prop(2, floor=2), prop(3, floor=0, kind="tank"))
        self.invalid("穿廊", studio(props=[prop(x=64)]))
        place(prop(x=65))
        place(prop(x=64, turn=1))
        self.invalid("穿廊", studio(props=[prop(x=25)]), doorPct=25, servicePct=25)
        model(studio(props=[prop(x=50)]), corridor="closed")
        place(prop(floor=0, kind="vent", x=50), prop(2, floor=2, kind="sofa", x=50))
        p1 = dict(digest="1"*24, widthCm=500, depthCm=500, heightCm=990, format="obj")
        self.invalid("35", studio(props=[prop(x=14)]), p1=p1, floors=3)
        self.invalid("35", studio(props=[prop(y=11)]), p1=p1, floors=3)

    def test_order_normalized_without_mutating_input(self):
        data = sample()
        result = model(data)["detail"]["studio"]
        self.assertEqual([p["floor"] for p in result["props"]], [0,1,2])
        self.assertEqual([w["floor"] for w in result["windows"]], [2,3])
        self.assertEqual([v["floor"] for v in result["levels"]], [2,3])
        self.assertEqual(data, sample())
        self.assertNotIn("studio", model(studio())["detail"])
        self.assertNotIn("studio", model(data, part="not_found")["detail"])

    def test_verify_real_dimensions_and_legacy(self):
        ordinary = model(studio())
        self.assertNotIn("studioCount", ref.verify_detail(receipt(ordinary), [ordinary]))
        b = model(sample())
        result = ref.verify_detail(receipt(b), [b])
        self.assertEqual(result["studioCount"], 1)
        def invalid(answer):
            with self.assertRaises(Rejected) as exc:
                ref.verify_detail(answer, [b])
            self.assertEqual(exc.exception.info["code"], "RECEIPT_MISMATCH")
        for value in (0, True, None, 1.0):
            invalid(dict(receipt(b), studioCount=value))
        missing = receipt(b)
        del missing["studioCount"]
        invalid(missing)
        missing = receipt(b)
        del missing["detailReadback"][0]["studioMeasured"]
        invalid(missing)
        for change in (dict(studio=None), dict(studio=studio()), dict(studioMeasured=[]),
                       dict(studio=studio(sign="awning")), dict(studio=studio(windows=[None]))):
            answer = receipt(b)
            answer["detailReadback"][0].update(change)
            invalid(answer)
        for change in (dict(id="p_00000001"), dict(positionCm=[-220,450,466]), dict(sizeCm=[210,160,58]),
                       dict(yawDegrees=179), dict(yawDegrees=False), dict(positionCm=[None,0,0])):
            answer = receipt(b)
            answer["detailReadback"][0]["studioMeasured"][0].update(change)
            invalid(answer)


class StudioHistory(Isolated):
    def setUp(self):
        super().setUp()
        server = CityServer(self.root)
        self.addCleanup(server.server_close)
        self.call = server.dispatch
        initial = self.call("roadread", {})["rules"]
        layer = self.call("districtplan", self.request(rules=initial, options=DEFAULT))
        template = self.call("refineexample", self.request(rules=layer["rules"]))
        self.rules, self.key = template["rules"], template["selected"]
        self.edits = self.rules["refine"]["edits"]
        self.row = self.edits[self.key]
        self.row.update(studio=sample(), floors=4)

    def trial(self, revision=12, **fields):
        return self.call("roadpreview", self.request(revision, rules=self.rules, **fields))

    def commit(self, trial):
        return self.call("commit", self.request(trial["baseRevision"], previewId=trial["previewId"]))

    def detail(self, response):
        rows = response["geometry"]["frontage"]["buildings"]
        return next(r["detail"] for r in rows if r["id"] == self.key)

    def test_commit_preserves_studio_across_bulk_clear_reopen_and_undo(self):
        first = self.trial()
        expected = self.detail(first)["studio"]
        saved = self.commit(first)
        self.assertEqual(saved["project"]["street"]["refine"]["edits"][self.key]["studio"], sample())
        self.rules["refine"]["defaults"].update(facade="mixed", roof="flat", interior="residential")
        self.assertEqual(self.detail(self.trial(13))["studio"], expected)
        del self.row["studio"]
        with self.assertRaises(Rejected) as exc:
            self.trial(13)
        self.assertEqual(exc.exception.info["code"], "PROTECTED_BUILDING")
        self.assertNotIn("studio", self.detail(self.trial(13, releaseIds=[self.key])))
        self.row["studio"] = studio()
        self.commit(self.trial(13))
        reopened = Project(self.root)
        self.assertNotIn("studio", self.detail(reopened.dispatch("roadread", {})))
        reopened.dispatch("undo", self.request(14))
        self.assertEqual(self.detail(reopened.dispatch("roadread", {}))["studio"], expected)
        reopened.dispatch("redo", self.request(15))
        self.assertNotIn("studio", self.detail(reopened.dispatch("roadread", {})))

    def test_shared_roof_rejects_equipment_preserves_fallback(self):
        partner = next(row for row in self.edits.values() if "partner" in row)
        partner["studio"] = studio(props=[prop(1, 0, "tank")])
        with self.assertRaisesRegex(Rejected, "共用屋顶"):
            self.trial()
        partner["studio"] = studio(sign="awning", props=[prop(1, 2)])
        self.row["part"] = "missing/NoSuchWall"
        trial = self.trial()
        self.assertNotIn("studio", self.detail(trial))
        self.assertEqual(trial["rules"]["refine"]["edits"][self.key]["studio"], sample())
        self.commit(trial)
        del self.row["part"]
        self.assertEqual(self.detail(self.trial(13))["studio"]["sign"], "board")


if __name__ == "__main__":
    unittest.main()
