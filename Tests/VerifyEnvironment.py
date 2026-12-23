"""离线验证环境编译、草案历史和回放选择，只使用 Saved/Temp 临时工程。"""
from copy import deepcopy
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

PROJECT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(PROJECT / "Scripts/LevelControl"))
import draft_workspace
import live_layout as ll
import unified_layout


BASE = dict(id="night/floor", kind="floor", positionCm=[0, 0, -20], sizeCm=[4000, 4000, 20])
LAMP = dict(id="entry", positionCm=[300, 0, 250])


def scene(**options):
    return {"components": [dict(BASE, liveEnvironment={"version": 1, **options})]}


class Environment(unittest.TestCase):
    def setUp(self):
        scratch = PROJECT / "Saved/Temp"
        scratch.mkdir(parents=True, exist_ok=True)
        folder = tempfile.TemporaryDirectory(dir=scratch)
        self.addCleanup(folder.cleanup)
        project = Path(folder.name)
        root = project / "Saved/LiveLayout/NewMap"
        self.enterContext(patch.multiple(ll, PROJECT=project, ROOT=root, SCENE=root/"scene.json",
                                         COMMAND=root/"command.json", RECEIPT=root/"receipt.json"))
        self.profile = project / "Config/LiveLayoutCamera.json"
        ll.atomic(self.profile, dict(replayOnSubmit=False, meteringMode="Manual", exposureCompensation=11))
        self.result = root / "asset-material-result.json"
        self.source = root / "material-source.json"

    def test_protocol(self):
        raw = scene(localLights=[LAMP])
        before = deepcopy(raw)
        cmd = ll.compile_scene(raw)
        self.assertEqual(raw, before)
        self.assertEqual(cmd["liveEnvironment"]["exposure"], 0)
        self.assertEqual(cmd["liveEnvironment"]["moonRotation"], [-45, 35, 0])
        self.assertEqual(cmd["liveEnvironment"]["ssrQuality"], 100)
        self.assertEqual(cmd["localLights"], [dict(LAMP, intensity=1200, color=[1, 1, 1], radiusCm=700)])
        self.assertEqual(cmd["parts"], ll.compile_scene({"components": [BASE]})["parts"])
        self.assertEqual(cmd["localLights"], ll.compile_scene(dict(components=[], localLights=[LAMP]))["localLights"])
        self.assertTrue(ll.stage_material_restore(cmd))
        self.assertEqual(ll.read_json(self.source, {})["requestId"], cmd["requestId"])
        self.assertTrue(cmd["screenshotCommand"].startswith('py "'))
        self.assertTrue(ll.stage_material_restore(ll.compile_scene(scene())))

    def test_invalid(self):
        invalid = [scene(version=v) for v in (True, 1.0, 2, "1")]
        for key, values in dict(hideTemplate=[1, "true"], moon=["white", "#111", "#AAFFFG", 123],
                                ambientIntensity=[-1, True, float("inf")], moonRotation=[[1, 2], [0, 0, 361]],
                                exposure=[16, float("nan"), "0"], fogDensity=[-1], fogStartCm=[-1],
                                fogFalloff=[0], ssr=[101], ssrQuality=[-1], bloom=[9], typo=[0]).items():
            invalid.extend(scene(**{key: v}) for v in values)
        for lights in (None, {}, [None], [LAMP]*65, [LAMP, dict(LAMP, id="ENTRY")],
                       [dict(LAMP, positionCm=[0, 1])], [dict(LAMP, color=[2, 0, 0])],
                       [dict(LAMP, intensity=True)], [dict(LAMP, radiusCm=9)], [dict(LAMP, unknown=2)],
                       [dict(LAMP, id="bad\n")], [dict(LAMP, id="x"*97)]):
            invalid.append(scene(localLights=lights))
        host = scene()["components"][0]
        invalid += [dict(components=[dict(BASE, liveEnvironment=v)]) for v in (None, {}, [])]
        invalid += [dict(components=[host, dict(host, id="second")]), dict(scene(), localLights=[LAMP]),
                    dict(components=[BASE], liveEnvironment={"version": 1})]
        for item in invalid:
            for preview in (False, True):
                with self.subTest(item=item, preview=preview), self.assertRaises(ValueError):
                    ll.compile_scene(item, preview)
        with self.assertRaises(ValueError):
            ll.compile_scene(dict(components=[dict(host, excludedPartIds=[BASE["id"]])]))

    def test_preview_cleanup_and_legacy(self):
        plain = dict(components=[BASE])
        self.assertFalse(ll.stage_material_restore(ll.compile_scene(plain)))
        ll.atomic(self.profile, dict(replayOnSubmit=True, meteringMode="Manual", exposureCompensation=11))
        self.assertEqual(ll.compile_scene(plain)["screenshotCommand"], ll.EXPOSURE_COMMAND)
        self.assertEqual(ll.compile_scene(scene())["screenshotCommand"], "")
        ll.atomic(self.result, dict(liveEnvironment=True))
        for raw in (plain, scene(localLights=[LAMP]), dict(components=[])):
            cmd = ll.compile_scene(raw, preview=True)
            self.assertFalse({"liveEnvironment", "localLights", "clearLiveEnvironment"} & cmd.keys())
            self.assertEqual(cmd["screenshotCommand"], "")
            self.assertFalse(ll.stage_material_restore(cmd))
            self.assertFalse(self.source.exists())
        clear = ll.compile_scene(dict(components=[]))
        self.assertTrue(ll.stage_material_restore(clear))
        self.assertTrue(clear["clearLiveEnvironment"])
        ll.atomic(self.result, dict(liveEnvironment=False))
        self.assertFalse(ll.stage_material_restore(ll.compile_scene(plain)))
        self.assertTrue(ll.stage_material_restore(ll.compile_scene(dict(plain, localLights=[LAMP]))))

    def test_planar_reflection(self):
        self.assertNotIn("planarReflection", ll.compile_scene(scene())["liveEnvironment"])
        minimal = scene(planarReflection={"enabled": True})
        payload = ll.compile_scene(minimal)
        spec = payload["liveEnvironment"]["planarReflection"]
        self.assertEqual((spec["width"], spec["height"], spec["maxHz"]), (768, 432, 24))
        self.assertEqual((spec["planeZCm"], spec["liftCm"]), (0, .12))
        self.assertEqual(len(spec["rectsCm"]), 3)
        self.assertEqual(len(spec["excludePrefixes"]), 12)
        self.assertNotIn("walkwayFilm", spec)
        self.assertNotIn("liveEnvironment", ll.compile_scene(minimal, True))
        self.assertEqual(ll.compile_scene(scene())["parts"], payload["parts"])
        for raw in (None, 1, {"enabled": 1}, {"typo": True}, {"maxHz": 0}, {"width": 1024},
                    {"rectsCm": [[1, 2, 3, 4], [1, 2, 2, 2]]}, {"rectsCm": [[1, 2, -1, 1]]},
                    {"excludePrefixes": [""]}, {"strength": -1}, {"ripple": 1.1}, {"liftCm": False}):
            with self.subTest(raw=raw), self.assertRaises(ValueError):
                ll.compile_scene(scene(planarReflection=raw))

    def test_walkway_film(self):
        def compile_walk(raw, preview=False):
            return ll.compile_scene(scene(planarReflection=dict(enabled=True, walkwayFilm=raw)), preview)

        self.assertFalse(compile_walk({})["liveEnvironment"]["planarReflection"]["walkwayFilm"]["enabled"])
        areas = [[1500, 1280, 300, 640], [1500, 1920, 300, 640]]
        valid = dict(enabled=True, rectsCm=areas)
        spec = compile_walk(valid)["liveEnvironment"]["planarReflection"]
        self.assertEqual(spec["walkwayFilm"], dict(valid, planeZCm=15, liftCm=.12, strength=.16, ripple=1))
        self.assertEqual((spec["strength"], spec["planeZCm"]), (.26, 0))
        self.assertNotIn("liveEnvironment", compile_walk(valid, True))
        for raw in (None, [], {"typo": 1}, {"enabled": 1}, {"enabled": True}, {"rectsCm": []},
                    {"planeZCm": float("nan")}, {"strength": 1.1}, {"ripple": -1}, {"liftCm": .4},
                    {"liftCm": 0}, {"rectsCm": [[i, 2, 1, 1] for i in range(257)]},
                    {"rectsCm": [[1, 2, 3, 4], [1, 2, 2, 2]]}, {"rectsCm": [[0, 0, False, 3]]}):
            for preview in (False, True):
                with self.subTest(raw=raw, preview=preview), self.assertRaises(ValueError):
                    compile_walk(raw, preview)

    def test_draft_history_and_restart(self):
        walk = dict(enabled=True, strength=.17, rectsCm=[[1500, 1280, 300, 640]])
        raw = scene(localLights=[LAMP], exposure=1.75, planarReflection=dict(enabled=True, walkwayFilm=walk))
        w = draft_workspace.Workspace()
        draft = w.load()["draftId"]
        w.perform(dict(draftId=draft, versions={BASE["id"]: 0}, opId="put", put=raw["components"]))
        w.perform(dict(draftId=draft, revision=1, action="undo", opId="undo"))
        self.assertFalse(w.snapshot()["components"])
        w.perform(dict(draftId=draft, revision=2, action="redo", opId="redo"))
        self.assertEqual(draft_workspace.Workspace().snapshot()["components"], raw["components"])
        ll.atomic(ll.SCENE, raw)
        unified_layout.prepare_editor()
        source = ll.read_json(self.source, {})
        self.assertEqual(source["requestId"], ll.read_json(ll.COMMAND, {})["requestId"])
        self.assertEqual(source["liveEnvironment"]["exposure"], 1.75)
        self.assertEqual(source["liveEnvironment"]["planarReflection"]["walkwayFilm"]["strength"], .17)
        self.assertEqual(source["localLights"][0]["id"], LAMP["id"])


if __name__ == "__main__":
    unittest.main(verbosity=2)
