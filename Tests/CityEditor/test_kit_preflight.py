"""构件库离线预检的正反例。无需正在运行的工作台、UE 或 Blender。"""
import copy
from pathlib import Path
import sys
import unittest

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "Scripts/LevelControl"))
import kit_preflight as qa

KITS = ROOT / "library/kits"
LIBRARY = ROOT / "Content/LevelControl/BuildLibrary"
CORE = ROOT / "Examples/modern-core.zip"
FRONT = ROOT / "Examples/modern-frontage.zip"


class KitPreflight(unittest.TestCase):
    def setUp(self):
        self.metro = qa.read(KITS / "metro_facade/catalog.json")
        self.ports = {p["id"]: {v["id"]: v for v in p["ports"]} for p in self.metro["parts"]}
        self.line = next(e for e in self.metro["examples"] if e["id"] == "straight_run")

    def test_catalogs(self):
        a = qa.catalog(KITS / "metro_facade/catalog.json")
        self.assertGreater(a["observedJoints"], 0)
        b = qa.catalog(KITS / "aurelle/catalog.json", LIBRARY / "aurelle")
        self.assertEqual(b["masters"], b["socketModules"])
        self.assertGreater(b["itemReferencesOnly"], 0)

    def test_offset_and_direction(self):
        second = self.line["placements"][1]
        second["xyz"][0] += .01
        qa.check_sequence(self.line, self.ports)
        second["xyz"][0] += .001
        with self.assertRaisesRegex(ValueError, "错位"):
            qa.check_sequence(self.line, self.ports)
        second["xyz"][0] -= .011
        self.ports[second["id"]]["in"]["normal"] = [1, 0, 0]
        with self.assertRaisesRegex(ValueError, "方向|法向"):
            qa.check_sequence(self.line, self.ports)

    def test_end_and_closure(self):
        with self.assertRaisesRegex(ValueError, "末端"):
            qa.check_sequence(dict(self.line, closed=True), self.ports)
        loop = next(e for e in self.metro["examples"] if e["closed"])
        last = self.ports[loop["sequence"][-1]]["out"]
        last["xyz"][0] += 1
        with self.assertRaisesRegex(ValueError, "错位"):
            qa.check_sequence(loop, self.ports)

    def test_interface_and_axis(self):
        key = self.line["sequence"][1]
        port = self.ports[key]["in"]
        port["type"] = "wall_other"
        with self.assertRaisesRegex(ValueError, "类型"):
            qa.check_sequence(self.line, self.ports)
        port["up"] = port["normal"]
        with self.assertRaisesRegex(ValueError, "正交"):
            qa.port(port, "xyz", key)

    def test_source_to_bottom_center(self):
        p = qa.read(KITS / "aurelle/catalog.json")["parts"]["ArcClay"]
        sockets = {s["id"]: s for s in p["ports"]}
        recipe = qa.read(LIBRARY / "aurelle/arcclay.json")
        qa.check_sockets(p, sockets, recipe, "ArcClay")
        wrong = copy.deepcopy(recipe)
        wrong["sockets"]["in"]["positionCm"] = sockets["in"]["xyz"]
        with self.assertRaisesRegex(ValueError, "应为"):
            qa.check_sockets(p, sockets, wrong, "ArcClay")
        del recipe["sockets"]["out"]
        with self.assertRaisesRegex(ValueError, "名称不同"):
            qa.check_sockets(p, sockets, recipe, "ArcClay")

    def test_recipe_reference(self):
        result = qa.recipes(LIBRARY / "aurelle")
        self.assertGreater(result["componentRows"], result["uniqueAssetMeshPaths"])
        broken = qa.read(LIBRARY / "aurelle/arcclay.json")
        broken["components"][0]["assetPath"] = "/Game/AI_layout/Missing/SM_NoSuchMesh"
        with self.assertRaisesRegex(ValueError, "找不到"):
            qa.check_entry("aurelle/arcclay", broken, set(), set())

    def test_isolated_packages(self):
        before = (qa.ll.ROOT, qa.ll.SCENE, qa.ll.RECEIPT, qa.ll.COMMAND)
        with self.assertRaisesRegex(ValueError, "依赖"):
            qa.packages([FRONT])
        self.assertEqual(before, (qa.ll.ROOT, qa.ll.SCENE, qa.ll.RECEIPT, qa.ll.COMMAND))
        result = qa.packages([CORE, FRONT])
        self.assertEqual(result["installedAndRemoved"], ["modern-core", "modern-frontage"])
        self.assertEqual(before, (qa.ll.ROOT, qa.ll.SCENE, qa.ll.RECEIPT, qa.ll.COMMAND))


if __name__ == "__main__":
    unittest.main(verbosity=2)

