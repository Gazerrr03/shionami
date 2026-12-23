"""第五阶段后端联测。只使用 Saved/Temp 内的临时工程，真实求解和解析，不连接 UE。"""
from base64 import b64encode
from concurrent.futures import ThreadPoolExecutor
from copy import deepcopy
import hashlib
import json
import math
from statistics import median
import time
import unittest
from unittest.mock import patch

from test_city_phase1 import CityServer, Isolated, Project, Rejected
from test_city_phase4 import DEFAULT
from CityPlanning import access


def box_obj(width=7, depth=8, height=9.9):
    """Z 朝上、米制，首尾闭合的六面 OBJ；使用与文件上传相同的编码。"""
    vertices = [(x, y, z) for z in (0, height) for x, y in ((0, 0), (width, 0), (width, depth), (0, depth))]
    faces = ["4 3 2 1", "5 6 7 8", "1 2 6 5", "2 3 7 6", "3 4 8 7", "4 1 5 8"]
    lines = ["o Shop"]+[f"v {x} {y} {z}" for x, y, z in vertices]+["f "+face for face in faces]
    return ("\n".join(lines)+"\n").encode("ascii")


def buildings(trial):
    return {b["id"]: b for b in trial["geometry"]["frontage"]["buildings"]}


def paths(trial):
    return {(r["buildingId"], r["mode"]): r for r in trial["geometry"]["inspection"]["routes"]}


class RefinementTests(Isolated):
    template = None

    def setUp(self):
        super().setUp()
        self.server = CityServer(self.root)
        self.addCleanup(self.server.server_close)
        self.call = self.server.dispatch
        if type(self).template is None:
            base = self.call("roadread", {})["rules"]
            district = self.call("districtplan", self.request(rules=base, options=deepcopy(DEFAULT)))
            type(self).template = self.call("refineexample", self.request(rules=district["rules"]))
        self.rules = deepcopy(self.template["rules"])
        self.key = self.template["selected"]
        self.config = self.rules["refine"]
        self.edits = self.config["edits"]
        self.row = self.edits[self.key]

    def preview(self, revision=12, **fields):
        return self.call("roadpreview", self.request(revision, rules=self.rules, **fields))

    def commit(self, trial):
        return self.call("commit", self.request(trial["baseRevision"], previewId=trial["previewId"]))

    def rejected(self, code, func, *args, **kwargs):
        with self.assertRaises(Rejected) as error:
            func(*args, **kwargs)
        self.assertEqual(error.exception.info["code"], code)

    def test_empty_and_parcel_only_examples_rejected_without_writes(self):
        initial = self.call("roadread", {})["rules"]
        before = self.server.project.path.read_bytes()
        layer = self.call("districtplan", self.request(rules=initial, options=dict(DEFAULT, through="parcels")))
        self.assertGreater(layer["summary"]["parcelCount"], 0)
        self.assertEqual(layer["summary"]["buildingCount"], 0)
        for rules in (initial, layer["rules"]):
            self.rejected("INVALID_REFINEMENT", self.call, "refineexample", self.request(rules=rules))
        self.assertEqual(before, self.server.project.path.read_bytes())

    def test_example_read_and_protocol_parameters(self):
        before = self.server.project.path.read_bytes()
        result = self.call("refineread", self.request(rules=self.rules, includeRoutes=True))
        self.assertIs(result["geometry"]["inspection"]["includeRoutes"], True)
        self.assertEqual(len(buildings(result)), 92)
        self.assertEqual(len(paths(result)), 184)
        self.assertEqual(buildings(result)[self.key]["detail"]["interior"], "shop")
        self.assertEqual(result["geometry"]["inspection"]["protectedCount"], len(self.edits))
        self.rejected("INVALID_INPUT", self.call, "refineread", self.request(rules=self.rules, unexpected=[]))
        self.rejected("STALE_BASE", self.call, "refineread", self.request(11, rules=self.rules))
        self.rejected("INVALID_REFINEMENT", self.call, "refineexample", self.request(rules=self.rules))
        valid = deepcopy(self.row)
        for fields in [dict(anchor="bad"), dict(floors=True), dict(floors=13), dict(bays=7), dict(doorPct=9),
                       dict(servicePct=91), dict(doorPct=20, servicePct=50), dict(part="无效路径?"),
                       dict(locked=True), dict(roof="joined"), dict(interior="garage"), dict(corridor="invalid"),
                       dict(footprintCm=[]), dict(p1={"format": "obj", "assetPath": "/Game/Any"})]:
            with self.subTest(fields=fields):
                self.edits[self.key] = dict(valid, **fields)
                self.rejected("INVALID_REFINEMENT", self.preview)
        self.edits[self.key] = valid
        for name, bad in (("heightM", True), ("heightM", 101), ("walkLimitM", -1), ("serviceLimitM", 3001)):
            old = self.config["limits"][name]
            self.config["limits"][name] = bad
            self.rejected("INVALID_REFINEMENT", self.preview)
            self.config["limits"][name] = old
        self.assertEqual(self.server.project.path.read_bytes(), before)

    def test_routes_opt_in_preserves_indoor_corridors_and_checks(self):
        self.row.update(doorPct=20, servicePct=20, corridor="both")
        enabled = self.preview(includeRoutes=True)
        actual = enabled["geometry"]["inspection"]
        self.assertIs(actual["includeRoutes"], True)
        self.assertEqual(len(actual["routes"]), 184)
        with patch.object(access, "solve", side_effect=AssertionError("默认检查不应求路")):
            read = self.call("refineread", self.request(rules=self.rules))
            off = self.preview(includeRoutes=False)
            trial = self.preview()
            self.commit(trial)
            reopened = Project(self.root).dispatch("roadread", {})
            for result in (read, off, trial, reopened):
                info = result["geometry"]["inspection"]
                self.assertIs(info["includeRoutes"], False)
                self.assertEqual(info["limits"], self.config["limits"])
                self.assertEqual(info["protectedCount"], len(self.edits))
                for name in ("routes", "blocks", "unreachable"):
                    self.assertEqual(info[name], [])
                self.assertEqual(info["stats"], {})
                self.assertFalse(any(i["code"] in ("DISTANCE", "NO_ACCESS") for i in info["issues"]))
                self.assertEqual(info["corridors"], actual["corridors"])
                path = next(c for c in info["corridors"] if c["buildingId"] == self.key)
                b = buildings(result)[self.key]
                self.assertEqual(path["mode"], "both")
                self.assertEqual(path["pointsCm"], [b["doorCm"], b["serviceCm"]])
            self.row["part"] = "missing_local_kit/NoSuchWall"
            missing = self.preview(13)["geometry"]["inspection"]
            self.assertTrue(any(i["code"] == "MISSING_PART" for i in missing["issues"]))
            self.assertEqual(next(c["mode"] for c in missing["corridors"] if c["buildingId"] == self.key), "closed")

    def test_route_options_are_strict(self):
        for value in [None, 0, 1, "false", [], {}]:
            with self.subTest(value=value):
                self.rejected("INVALID_INPUT", self.preview, includeRoutes=value)
                self.rejected("INVALID_INPUT", self.call, "refineread", self.request(rules=self.rules, includeRoutes=value))
        self.rejected("INVALID_REFINEMENT", self.call, "refineread", self.request(rules=self.rules, releaseIds=self.key))
        self.rejected("INVALID_INPUT", self.call, "refineexample", self.request(rules=self.rules, includeRoutes=True))

    def test_height_blocks_commit_distance_is_advisory(self):
        before = self.server.project.path.read_bytes()
        self.row["floors"] = 9
        self.config["limits"].update(walkLimitM=20, serviceLimitM=15)
        blocked = self.preview()
        self.assertFalse(blocked["commitAllowed"])
        self.assertEqual([r["code"] for r in blocked["issues"]], ["HEIGHT_LIMIT"])
        self.assertEqual(blocked["issues"][0]["objectIds"], [self.key])
        self.rejected("HEIGHT_LIMIT", self.commit, blocked)
        self.assertEqual(self.server.project.path.read_bytes(), before)
        self.config["limits"]["heightM"] = 29.7
        allowed = self.preview(includeRoutes=True)
        self.assertTrue(allowed["commitAllowed"])
        findings = allowed["geometry"]["inspection"]["issues"]
        self.assertTrue(any(r["code"] == "DISTANCE" for r in findings))
        self.assertTrue(any(r["code"] == "NO_ACCESS" for r in findings))
        self.assertFalse(any(r["blocking"] for r in findings))
        self.assertEqual(self.commit(allowed)["project"]["revision"], 13)

    def test_corridor_and_independent_door_positions(self):
        target = "b-b93a614fca792-2-3"
        opened = paths(self.preview(includeRoutes=True))
        self.assertIn(self.key, opened[target, "walk"]["via"])
        self.row["corridor"] = "closed"
        closed = paths(self.preview(includeRoutes=True))
        self.assertLess(opened[target, "walk"]["lengthM"], closed[target, "walk"]["lengthM"])
        for key, route in closed.items():
            if key[1] == "service" or self.key not in opened[key]["via"]:
                self.assertEqual(opened[key], route)
        self.row.update(doorPct=20, servicePct=80)
        trial = self.preview(includeRoutes=True)
        b = buildings(trial)[self.key]
        a, c, d, e = b["footprintCm"]
        self.assertAlmostEqual(math.dist(a, b["doorCm"][:2])/math.dist(a, c), .2, delta=.0001)
        self.assertAlmostEqual(math.dist(e, b["serviceCm"][:2])/math.dist(e, d), .8, delta=.0001)
        self.assertEqual(paths(trial)[self.key, "walk"]["pointsCm"][-1], b["doorCm"])
        self.assertEqual(paths(trial)[self.key, "service"]["pointsCm"][-1], b["serviceCm"])

    def test_bulk_keeps_manual_facade_and_joined_roof(self):
        first, second = next((k, v["partner"]) for k, v in self.edits.items() if "partner" in v)
        manual = next(k for k, v in self.edits.items() if set(v) == {"anchor", "facade"})
        original = buildings(self.preview())
        automatic = next(k for k in original if k not in self.edits)
        self.config["defaults"].update(facade="modern", roof="equipment", interior="office")
        changed = buildings(self.preview())
        self.assertEqual(changed[automatic]["detail"]["facade"], "modern")
        self.assertEqual(changed[automatic]["detail"]["interior"], "office")
        self.assertEqual(changed[manual]["detail"]["facade"], original[manual]["detail"]["facade"])
        self.assertEqual(changed[self.key]["detail"]["interior"], "shop")
        group = original[first]["detail"]["roofGroup"]
        self.assertTrue(group)
        for key in (first, second):
            self.assertEqual(changed[key]["detail"]["roofGroup"], group)
            self.assertEqual(changed[key]["detail"]["roof"], "joined")
        self.edits[first]["floors"] = self.edits[second]["floors"]+1
        self.rejected("INVALID_ROOF", self.preview)
        del self.edits[second]["partner"]
        self.rejected("INVALID_REFINEMENT", self.preview)

    def test_missing_part_retains_mass_and_disables_passage(self):
        base = buildings(self.preview())[self.key]
        self.row["part"] = "missing_local_kit/NoSuchWall"
        pending = self.preview(includeRoutes=True)
        b = buildings(pending)[self.key]
        self.assertTrue(pending["commitAllowed"])
        self.assertTrue(b["detail"]["fallback"])
        self.assertFalse(b["detail"]["corridor"])
        self.assertEqual(b["footprintCm"], base["footprintCm"])
        inspection = pending["geometry"]["inspection"]
        self.assertTrue(any(i["code"] == "MISSING_PART" and i["buildingId"] == self.key for i in inspection["issues"]))
        self.assertFalse(any(self.key in r["via"] for r in inspection["routes"]))

    def test_p1_real_obj_and_bulk_retention(self):
        model = self.root/"shop.obj"
        model.write_bytes(box_obj())
        def upload(raw):
            return self.call("p1mass", self.request(format="obj", data=b64encode(raw).decode("ascii")))["p1"]
        p1 = upload(model.read_bytes())
        self.assertEqual(p1, dict(format="obj", widthCm=700, depthCm=800, heightCm=990,
                                  digest=hashlib.sha256(model.read_bytes()).hexdigest()[:24]))
        self.row.update(p1=p1, floors=3)
        original = buildings(self.preview())[self.key]
        self.assertTrue(original["detail"]["p1"])
        a, b, c, d = original["footprintCm"]
        self.assertAlmostEqual(math.dist(a, b), 700, delta=.01)
        self.assertAlmostEqual(math.dist(a, d), 800, delta=.01)
        self.assertEqual(original["heightCm"], 990)
        self.config["defaults"].update(facade="stone", roof="flat", interior="office")
        updated = self.preview()
        self.assertEqual(buildings(updated)[self.key], original)
        self.assertEqual(self.commit(updated)["project"]["street"]["refine"]["edits"][self.key]["p1"], p1)
        reopened = Project(self.root).dispatch("roadread", {})
        self.assertEqual(buildings(reopened)[self.key], original)
        self.row["floors"] = 5
        self.rejected("INVALID_REFINEMENT", self.preview, 13)
        self.row.update(floors=3, p1=dict(p1, widthCm=3900))
        self.rejected("P1_OUTSIDE", self.preview, 13)

    def test_p1_reject_malformed_upload(self):
        self.rejected("INVALID_P1", self.call, "p1mass", self.request(format="obj", data="%%%"))
        self.rejected("INVALID_P1", self.call, "p1mass", self.request(format="fbx", data="aQ=="))
        self.rejected("INVALID_P1", self.call, "p1mass", self.request(format="obj", data=b64encode(b"v 1 1 1\n").decode()))

    def test_locking_and_explicit_release_are_separate_transactions(self):
        self.row.update(locked=True, floors=4)
        self.commit(self.preview())
        self.row.update(locked=False, floors=5)
        self.rejected("LOCKED", self.preview, 13)
        self.row["floors"] = 4
        self.commit(self.preview(13))
        del self.edits[self.key]
        self.rejected("PROTECTED_BUILDING", self.preview, 14)
        self.rejected("PROTECTED_BUILDING", self.call, "refineread", self.request(14, rules=self.rules))
        released = self.call("refineread", self.request(14, rules=self.rules, releaseIds=[self.key]))
        preview = self.preview(14, releaseIds=[self.key])
        self.assertEqual(released["geometry"]["inspection"], preview["geometry"]["inspection"])
        self.assertNotIn(self.key, self.commit(preview)["project"]["street"]["refine"]["edits"])

    def test_network_move_and_delete_cannot_replace_edited_buildings(self):
        self.commit(self.preview())
        before = self.server.project.path.read_bytes()
        original = deepcopy(self.rules["roads"])
        for road in self.rules["roads"]:
            for k in ("a", "b"):
                road[k][1] -= 400
        self.rejected("PROTECTED_BUILDING", self.preview, 13)
        self.rules["roads"] = original
        self.rules["frontage"]["overrides"] = {self.key: {"omit": True}}
        self.rejected("PROTECTED_BUILDING", self.preview, 13)
        self.assertEqual(self.server.project.path.read_bytes(), before)

    def test_preview_commit_reopen_undo_redo(self):
        before = self.server.project.path.read_bytes()
        pending = self.preview()
        self.assertEqual(before, self.server.project.path.read_bytes())
        self.call("cancel", self.request(previewId=pending["previewId"]))
        with self.assertRaises(Rejected):
            self.commit(pending)
        trial = self.preview(includeRoutes=True)
        saved = self.commit(trial)
        self.assertEqual(saved["undoStepsAdded"], 1)
        self.assertNotIn("geometry", saved["project"])
        self.assertNotIn("inspection", saved["project"]["street"])
        self.assertNotIn("includeRoutes", saved["project"]["street"])
        reopened = Project(self.root).dispatch("roadread", {})
        self.assertEqual(buildings(reopened), buildings(trial))
        self.assertEqual(paths(reopened), {})
        checked = self.call("refineread", self.request(13, rules=reopened["rules"], includeRoutes=True))
        self.assertEqual(paths(checked), paths(trial))
        self.assertNotIn("street", self.call("undo", self.request(13))["project"])
        restored = self.call("redo", self.request(14))["project"]
        self.assertEqual(restored["street"], saved["project"]["street"])
        self.assertEqual(restored["frontageIndex"], saved["project"]["frontageIndex"])
        self.rejected("STALE_BASE", self.call, "refineread", self.request(12, rules=self.rules))

    def test_concurrent_inspections_and_preview_retries(self):
        before = self.server.project.path.read_bytes()
        def inspect(index):
            local = deepcopy(self.rules)
            local["refine"]["edits"][self.key]["corridor"] = "walk" if index%2 else "closed"
            started = time.perf_counter()
            reply = self.call("refineread", self.request(rules=local, includeRoutes=True))
            elapsed = time.perf_counter()-started
            result = paths(reply)
            self.assertEqual(len(result), 184)
            used = result["b-b93a614fca792-2-3", "walk"]["via"]
            self.assertEqual(self.key in used, bool(index%2))
            return elapsed
        started = time.perf_counter()
        with ThreadPoolExecutor(max_workers=3) as pool:
            elapsed = list(pool.map(inspect, range(12)))
        print(f"临时工程 92 栋 · 3 并发 12 次检查 · 共 {time.perf_counter()-started:.2f} s"
              f" · 中位 {median(elapsed):.3f} s · 最慢 {max(elapsed):.3f} s")
        request = self.request(rules=self.rules)
        first = self.call("roadpreview", request)
        for _ in range(3):
            retried = self.call("roadpreview", json.loads(json.dumps(request)))
            self.assertEqual(retried["previewId"], first["previewId"])
            self.assertEqual(retried["geometry"]["inspection"], first["geometry"]["inspection"])
        self.assertEqual(before, self.server.project.path.read_bytes())
        self.assertEqual(len(self.server.project.tickets), 1)


if __name__ == "__main__":
    unittest.main()
