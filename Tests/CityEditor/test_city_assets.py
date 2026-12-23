"""资产导入、写实审核和排除规则。所有写入限定在隔离目录。"""

import csv
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "Scripts/LevelControl"))
import city_assets
from CityPlanning import asset_library as assets
from CityPlanning import asset_pbr


class CityAssets(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.base = assets.collect()
        cls.rows = {r["key"]: r for r in cls.base["rows"]}
        cls.excluded = set(assets.read(asset_pbr.RULES / "excluded.json"))
        cls.approved = {k for k, r in cls.rows.items() if r["pbr"]["state"] == "已入库"}

    def setUp(self):
        folder = ROOT / "Saved/Temp"
        folder.mkdir(parents=True, exist_ok=True)
        tmp = tempfile.TemporaryDirectory(dir=folder)
        self.addCleanup(tmp.cleanup)
        self.path = Path(tmp.name)
        self.board = assets.AssetLibrary(self.path)
        self.enterContext(patch.object(assets, "collect", side_effect=lambda: json.loads(assets.encode(self.base))))

    def payload(self, key, **changes):
        r = self.rows[key]
        result = dict(key=key, pack=r.get("pack", ""), fingerprint=r["fingerprint"], revision=0,
                      stage="已验收", owner="", note="", checks=list(assets.CHECKS))
        result.update(changes)
        return result

    def blocked(self, code, payload):
        with self.assertRaises(assets.Rejected) as exc:
            self.board.dispatch("assetrecord", payload)
        self.assertEqual(exc.exception.info["code"], code)

    def test_index_and_exclusions(self):
        self.assertEqual(len(self.rows), self.base["stats"]["entries"])
        self.assertFalse(self.base["stats"]["missing"])
        self.assertEqual(sum(p["target"] for p in self.base["plan"]["packs"]), 215)
        self.assertTrue({"wuchang/leaf_l", "wuchang/canopy_1", "wuchang/arcade_recess",
                         "wuchang/return_loggia", "wuchang/shop_tea", "wuchang/tower_300"} <= self.excluded)
        self.assertNotIn("wuchang/leaf_r", self.excluded)
        self.assertEqual(len(self.excluded), 32)
        banned = {m for k in self.excluded for m in self.rows[k]["meshes"]}
        for pack in self.base["plan"]["packs"]:
            for k in pack["keys"] + pack.get("examples", []):
                self.assertFalse(banned.intersection(self.rows[k]["meshes"]), k)
        for k in self.excluded:
            self.assertEqual(self.rows[k]["pbr"]["state"], "已排除")
            self.assertFalse(assets.eligible(self.rows[k]))
        for row in self.rows.values():
            self.assertFalse({"reason", "proof", "evidence"} & set(row["pbr"]))
        self.assertEqual(self.approved, set(assets.read(asset_pbr.RULES / "review.json")["accepted"]))

    def test_no_stage_bypass(self):
        for k in ["wuchang/leaf_l", "wuchang/portico", "city/bush", "metro_facade/shop_400",
                  "street_props_v4/AvenueLamp"]:
            with self.subTest(key=k):
                self.blocked("PBR_BLOCKED", self.payload(k))
        key = "garden/p03_capital_l"
        self.blocked("PBR_BLOCKED", self.payload(key, checks=["material"]))
        self.blocked("PBR_BLOCKED", self.payload(key, checks=["model"]))
        self.blocked("STALE_ASSET", self.payload(key, fingerprint="old"))
        self.assertFalse(self.board.path.exists())

    def test_hudson_assembly_and_material_gate(self):
        base = "/Game/AI_layout/Hudson/"
        slot = "MI_HD_Brick"
        material, asset = base + "Materials/" + slot, base + "Meshes/SM_HD_pier"
        part = dict(master="SM_HD_pier", recipe="hudson/pier", sha256="source", slots=[slot],
                    triangles=140, sourceSizeCm=[50, 20, 330], sourceOriginCm=[0, 0, 165], ucx=1)
        row = dict(key=part["recipe"], master=part["master"], source="hudson", type="单件",
                   meshes=[asset], collision=True)
        mesh = dict(part, assetPath=asset, materials=[material], triangles=[140], fullUV=True, uv0=True, errorCm=0)
        binding = dict(textures=[], type="pbr", parent="/Game/SenseiMaterials/Materials/M_BlendMaster")
        report = dict(ok=True, stage="check", engine="5.9.0", meshes={"pier": mesh},
                      materials={material: binding}, textures={}, files={})
        channels = {}
        for tag, mode, compression in (("BC", "sRGB", "TC_BC7"), ("N", "DirectX", "TC_NORMALMAP"),
                                      ("ORM", "Occlusion,Roughness,Metallic", "TC_MASKS")):
            name = "T_HD_Brick_" + tag
            path = base + "Textures/" + name
            binding["textures"].append(path)
            channels[name] = dict(layout=mode, role=tag, size=[2048, 2048], sha256=tag,
                                  source="ArtSource/Hudson/UETextures/" + name + ".png")
            report["textures"][path] = dict(channels[name], srgb=tag == "BC", compression=compression)
        for ref in [material, asset, *binding["textures"]]:
            report["files"][asset_pbr.package(ref).relative_to(ROOT).as_posix()] = "digest"
        inspector = asset_pbr.Screening()
        inspector.cache = {asset_pbr.LIB/"hudson/catalog.json": {"parts": {"pier": part}},
                           asset_pbr.LIB/"hudson/ue_check.json": report,
                           asset_pbr.ART/"Hudson/UETextures/channels.json": channels}
        with patch.object(asset_pbr, "check_file"), patch.object(asset_pbr, "png"), patch.object(asset_pbr, "sha"):
            self.assertTrue(inspector.inspect(row))
            for record, field, bad in ((report, "stage", "install"), (mesh, "fullUV", False),
                                       (mesh, "sha256", "other"), (mesh, "materials", []),
                                       (binding, "parent", "other"), (binding, "textures", []),
                                       (report["textures"][base+"Textures/T_HD_Brick_N"], "srgb", True),
                                       (channels["T_HD_Brick_N"], "layout", "OpenGL")):
                with self.subTest(field=field), patch.dict(record, {field: bad}):
                    self.assertIsNone(inspector.inspect(row))
        building = dict(row, key="hudson/cafe", type="装配")
        asset_pbr.screen([building])
        self.assertEqual(building["pbr"]["state"], "仅引用")
        self.assertFalse(assets.eligible(building))

    def test_only_current_approved(self):
        formal = self.board.dispatch("approved", {})
        self.assertEqual({r["key"] for r in formal["rows"]}, self.approved)
        self.assertNotIn("records", formal)
        key = "garden/p03_capital_r"
        changed = self.board.save(self.payload(key, stage="未通过", checks=[]))
        self.assertNotIn(key, changed["approved"])
        self.blocked("STALE_BASE", self.payload(key))
        self.assertNotIn(key, assets.AssetLibrary(self.path).snapshot()["approved"])
        self.board.save(self.payload(key, revision=1))
        self.assertIn(key, self.board.snapshot()["approved"])
        original = self.rows[key]
        with patch.dict(original, fingerprint="new"):
            self.assertNotIn(key, self.board.snapshot()["approved"])
        with patch.object(asset_pbr.Screening, "inspect", return_value=None):
            candidate = dict(original)
            asset_pbr.screen([candidate])
            self.assertFalse(assets.eligible(candidate))

    def test_export_and_access(self):
        self.board.save(self.payload("garden/p03_capital_l", owner="private-owner", note="private-note"))
        snapshot = self.board.snapshot()
        self.assertTrue(self.board.preview("garden/p03_capital_l").startswith(b"\x89PNG"))
        with self.assertRaises(assets.Rejected):
            self.board.preview("../plan")
        with patch.object(city_assets, "ROOT", self.path):
            city_assets.export(snapshot)
        output = self.path / "Docs/城市资产"
        with (output / "构件清单.csv").open(encoding="utf-8-sig", newline="") as file:
            self.assertEqual({r["管理键"] for r in csv.DictReader(file)}, self.approved)
        text = (output / "inventory.js").read_text(encoding="utf8")
        self.assertNotIn("private-note", text)
        self.assertNotIn("private-owner", text)


if __name__ == "__main__":
    unittest.main()
