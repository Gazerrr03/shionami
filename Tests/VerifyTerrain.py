"""离线验证整城地形跟随。运行 py -3 -B Tests/VerifyTerrain.py。

真实读取 RainCrossing，调用网页的 scan / changes 和草案事务。所有可写路径均为临时工作区。
"""
from copy import deepcopy
import json
import math
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

PROJECT=Path(__file__).resolve().parents[1]
SOURCE=PROJECT/"Scripts/LevelControl"
sys.path.insert(0,str(SOURCE))
import live_layout as ll
import draft_workspace as workspace
import site_terrain as st
from VerifyStreetBatch import edit


def terrain(n=127,*,source="design",scope="city",z=None,step=1000):
    return st.normalize(dict(version=1,source=source,id=f"{source}_{n}",scope=scope,
        cols=n,rows=n,originCm=[-(n//2)*step]*2,stepCm=step,
        heightsCm=[z]*(n*n) if z is not None else
                   [round(3*i+1.5*j+40*math.sin(i*.2)*math.cos(j*.1),5) for j in range(n) for i in range(n)]))


def web(items,rebuild=False):
    script="""
    const R=require('./Scripts/LevelControl/Web/city_recipe.js');
    const F=require('./Scripts/LevelControl/Web/city_form.js');
    const items=JSON.parse(require('node:fs').readFileSync(0,'utf8'));
    const buildings=R.scan(items);
    if(process.argv[1]==='changes'){
      const b=buildings.find(x=>x.id==='rain/hub'),m=new Map(items.map(v=>[v.id,v]));
      const members=b.ids.map(id=>m.get(id)),s=R.init(b,members);
      s.mode='form';
      process.stdout.write(JSON.stringify(R.changes(b,members,s,F.build(s.params,s.fit))));
    }else{
      process.stdout.write(JSON.stringify(buildings.map(b=>({key:b.id,anchor:b.anchorId,ids:b.ids,
        source:b.source,position:b.positionCm,adjusted:b.adjustedIds,missing:b.missingIds}))));
    }
    """
    return json.loads(subprocess.check_output(["node","-e",script,"changes" if rebuild else "scan"],
        text=True,encoding="utf-8",input=json.dumps(list(items)),cwd=PROJECT))


class TerrainTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.original=json.loads((PROJECT/"Examples/RainCrossing.json").read_text(encoding="utf-8-sig"))["components"]
        cls.by_id=workspace.by_id(cls.original)
        cls.groups=json.loads((SOURCE/"terrain_groups.json").read_text(encoding="utf-8"))
        cls.hub=next(g for g in cls.groups if g["key"]=="rain/hub")
        cls.members=[cls.by_id[k] for k in cls.hub["ids"]]

    def setUp(self):
        scratch=PROJECT/"Saved/CityV3/BatchAudit"
        scratch.mkdir(parents=True,exist_ok=True)
        project=Path(self.enterContext(tempfile.TemporaryDirectory(dir=scratch)))
        root=project/"Saved/LiveLayout/NewMap"
        root.mkdir(parents=True)
        cfg=project/"Config/LiveLayoutCamera.json"
        cfg.parent.mkdir()
        cfg.write_bytes((PROJECT/"Config/LiveLayoutCamera.json").read_bytes())
        self.enterContext(patch.multiple(ll,PROJECT=project,ROOT=root,SCENE=root/"scene.json",
                          COMMAND=root/"command.json",RECEIPT=root/"receipt.json",
                          EXPOSURE_COMMAND=f'exec "{root.as_posix()}/CameraExposure11.txt"'))

    def test_web_source_groups_and_rigid_alignment(self):
        scanned=web(self.original)
        self.assertEqual(len(scanned),46)
        self.assertEqual([{k:b[k] for k in ("key","anchor","ids")} for b in scanned],self.groups)
        self.assertEqual({b["source"] for b in scanned},{"rain"})
        flat=[k for group in scanned for k in group["ids"]]
        self.assertEqual(len(flat),len(set(flat)))
        self.assertEqual(set(flat),set(st.catalog()))
        placed,stats=st.place(terrain(),self.original,{})
        self.assertEqual(stats["attached"],len(flat))
        self.assertEqual(stats["groups"],46)
        self.assertGreater(stats["graded"],0)
        updated=web(placed.values())
        self.assertEqual([b["key"] for b in scanned],[b["key"] for b in updated])
        for old,new in zip(scanned,updated):
            shifts={placed[k]["terrainShiftCm"] for k in new["ids"]}
            self.assertEqual(len(shifts),1,new["key"])
            self.assertEqual(old["position"][:2],new["position"][:2])
            self.assertAlmostEqual(new["position"][2]-old["position"][2],next(iter(shifts)),delta=.002)
            for field in ("ids","anchor","adjusted","missing"):
                self.assertEqual(old[field],new[field],new["key"])
        for key,item in placed.items():
            self.assertEqual(st.flatten(item),self.by_id[key])

    def test_scope_and_explicit_elevation(self):
        manual=[dict(id="custom/a",kind="box",groupId="pair",positionCm=[500,200,3],elevationCm=45),
                dict(id="custom/b",kind="box",groupId="pair",positionCm=[1200,200,8]),
                dict(id="custom/lot",kind="box",cityLotId="parcel_q",positionCm=[3000,0,0]),
                dict(id="custom/line",kind="line",positionCm=[0,0,0]),
                dict(id="street/generated",kind="box",positionCm=[0,0,0],generatedBy="street")]
        items=self.original+manual
        for scope in ("city","network","all"):
            with self.subTest(scope=scope):
                placed,stats=st.place(terrain(scope=scope),items,{})
                self.assertNotIn("street/generated",placed)
                self.assertNotIn("terrainShiftCm",placed["custom/line"])
                self.assertIn("terrainShiftCm",placed["custom/lot"])
                active={k for k,c in placed.items() if "terrainShiftCm" in c}
                expected={"custom/lot"}
                if scope=="city":
                    expected.update(st.catalog())
                if scope=="all":
                    expected.update(self.by_id)
                    expected.update(["custom/a","custom/b"])
                    self.assertEqual(placed["custom/a"]["positionCm"],manual[0]["positionCm"])
                    self.assertEqual(placed["custom/a"]["terrainShiftCm"],placed["custom/b"]["terrainShiftCm"])
                    self.assertEqual(st.flatten(placed["custom/a"]),manual[0])
                self.assertEqual(active,expected)
                self.assertEqual(stats["attached"],len(active))

    def test_locked_family_survives_scope_and_removal(self):
        d=workspace.new_draft()
        edit(d,put=self.members,terrain=terrain(z=200))
        key=self.hub["ids"][-1]
        edit(d,put=[dict(d["objects"][key],locked=True)])
        before=deepcopy(d["objects"])
        for t in (terrain(z=400),terrain(z=500,scope="network"),None):
            edit(d,terrain=t)
            self.assertEqual(d["objects"],before)
        edit(d,put=[dict(d["objects"][key],locked=False)],unlock=key)
        for c in self.members:
            self.assertEqual(st.bottom(d["objects"][c["id"]]),st.bottom(c))
            self.assertNotIn("terrainShiftCm",d["objects"][c["id"]])

    def test_design_sizes_and_reference_safety(self):
        for n in (64,127,253,505):
            with self.subTest(samples=n):
                t=terrain(n)
                original=list(t["heightsCm"])
                placed,stats=st.place(t,self.members,{})
                self.assertEqual(stats["groups"],1)
                self.assertGreater(stats["graded"],0)
                self.assertEqual(t["heightsCm"],original)
                baked=st.baked(t)
                self.assertEqual(len(baked["heightsCm"]),n*n)
                self.assertNotEqual(baked["heightsCm"],original)
                self.assertEqual(len(set(c["terrainShiftCm"] for c in placed.values())),1)
        t=terrain(80,source="ue")
        self.assertFalse(t["grade"])
        raw=deepcopy(t)
        placed,stats=st.place(t,self.members,{})
        self.assertEqual(stats["graded"],0)
        self.assertEqual(t,raw)
        self.assertNotIn("gradedCm",t)
        field=st.Field(t)
        for c in self.members:
            limit=max(field.sample(x,y) for x,y in st.world_ring(c))+st.DECK_CM
            self.assertGreaterEqual(placed[c["id"]]["terrainShiftCm"]+.001,limit)

    def test_recut_undo_redo_and_clear(self):
        d=workspace.new_draft()
        edit(d,put=self.original)
        before=deepcopy(d["objects"])
        edit(d,terrain=terrain(127))
        initial=deepcopy(d["objects"])
        edit(d,terrain=terrain(64,step=1800))
        other=deepcopy(d["objects"])
        self.assertNotEqual(initial,other)
        edit(d,"undo")
        self.assertEqual(initial,d["objects"])
        edit(d,"redo")
        self.assertEqual(other,d["objects"])
        edit(d,terrain=terrain(127))
        self.assertEqual(initial,d["objects"])
        edit(d,terrain=terrain(127))
        self.assertEqual(initial,d["objects"])
        edit(d,terrain=None)
        self.assertEqual(before,d["objects"])
        self.assertNotIn("terrain",workspace.candidate(d)[1])
        edit(d,"undo")
        self.assertEqual(initial,d["objects"])
        edit(d,"redo")
        self.assertEqual(before,d["objects"])

    def test_hub_backup_rebuild_restore(self):
        for next_height in (310,None):
            with self.subTest(next_height=next_height):
                d=workspace.new_draft()
                edit(d,put=self.original,terrain=terrain(z=200))
                before=deepcopy(d["objects"])
                changes=web(d["objects"].values(),True)
                edit(d,**changes)
                key=self.hub["anchor"]
                current=d["objects"][key]
                self.assertEqual(current["kind"],"city_building")
                self.assertEqual(current["terrainShiftCm"],209)
                self.assertAlmostEqual(st.bottom(current),224)
                self.assertEqual({c["id"] for c in current["citySource"]},set(self.hub["ids"]))
                ll.compile_scene(workspace.candidate(d)[1])
                edit(d,"undo")
                self.assertEqual(d["objects"],before)
                edit(d,"redo")
                edit(d,terrain=None if next_height is None else terrain(z=next_height))
                changed=deepcopy(d["objects"][key])
                edit(d,put=changed["citySource"])
                for c in self.members:
                    part=d["objects"][c["id"]]
                    self.assertEqual(st.flatten(part),c)
                    self.assertEqual(part.get("terrainShiftCm"),None if next_height is None else next_height+st.DECK_CM)
                edit(d,"undo")
                self.assertEqual(d["objects"][key],changed)
                edit(d,"redo")
                self.assertEqual(set(d["objects"]),set(self.by_id))

    def test_scene_json_export_reload_reimport(self):
        for preset in (terrain(127),terrain(80,source="ue",step=1200)):
            with self.subTest(source=preset["source"]):
                d=workspace.new_draft()
                edit(d,put=self.original,terrain=preset)
                export=workspace.candidate(d)[1]
                path=ll.ROOT/"NewMap-components.json"
                ll.atomic(path,export)
                imported=ll.read_json(path,None)
                baseline=ll.compile_scene(export)
                new=workspace.new_draft()
                edit(new,put=imported["components"],terrain=imported["terrain"])
                result=workspace.candidate(new)[1]
                loaded=workspace.by_id(result["components"])
                self.assertEqual(loaded,d["objects"])
                self.assertEqual(st.baked(result["terrain"]),st.baked(export["terrain"]))
                self.assertEqual(ll.compile_scene(result)["parts"],baseline["parts"])
                # 再次按同名 ID 导入，验证已落地的世界坐标不再抬升一次。
                edit(new,put=imported["components"],terrain=imported["terrain"])
                self.assertEqual(new["objects"],loaded)
                ll.atomic(ll.SCENE,result)
                reopened=workspace.new_draft()
                self.assertEqual(reopened["objects"],loaded)
                self.assertEqual(reopened["terrain"],result["terrain"])

    def test_bounds_and_manual_placement(self):
        t=terrain(64,step=100,z=220,scope="all")
        g=st.Field(t)
        self.assertTrue(g.contains(-3200,-3200) and g.contains(3100,3100))
        self.assertFalse(g.contains(-3201,-3200) or g.contains(3100,3100.1))
        outside=dict(id="manual",kind="box",positionCm=[3200,0,42],sizeCm=[100]*3)
        placed,stats=st.place(t,[outside],{})
        self.assertEqual(placed[outside["id"]],outside)
        self.assertEqual(stats["outside"],1)
        with self.assertRaisesRegex(ValueError,"超出地形"):
            st.place(t,[dict(outside,cityLotId="parcel_far")],{})
        # 地形边界外的原有整栋组合不应被局部抬升。
        far=max(self.groups,key=lambda b:abs(self.by_id[b["anchor"]]["positionCm"][0]))
        members=[self.by_id[key] for key in far["ids"]]
        placed,stats=st.place(t,members,{})
        self.assertEqual(placed,workspace.by_id(members))
        self.assertEqual(stats["outside"],len(members))
        self.assertEqual(stats["attached"],0)

    def test_invalid_fields_are_atomic(self):
        t=terrain(64,z=20)
        bad=[{},False,[],dict(t,version=True),dict(t,source="file"),dict(t,id="bad\nname"),
             dict(t,id="a"*161),dict(t,stepCm=True),dict(t,originCm=[0,0,0]),dict(t,originCm=[999900,0]),
             dict(t,stepCm=-1),dict(t,stepCm=math.inf),dict(t,rows=63),dict(t,cols=True),
             dict(t,rows=2049,cols=2049,source="ue"),dict(t,heightsCm=t["heightsCm"][:-1]),
             dict(t,scope="detail"),dict(t,grade=1),dict(t,terraces="yes"),dict(t,terraceStepCm=1001)]
        bad.extend(dict(t,heightsCm=[v,*t["heightsCm"][1:]]) for v in (None,True,math.nan,math.inf,900001))
        d=workspace.new_draft()
        edit(d,put=self.members,terrain=t)
        before=deepcopy(d)
        for n,invalid in enumerate(bad):
            with self.subTest(case=n):
                with self.assertRaises(ValueError):
                    edit(d,terrain=invalid)
                self.assertEqual(d,before)
        self.assertEqual(st.normalize(dict(t,gradedCm=[[0,900000]],buildingPads=[[1,-8]],external="ignored")),t)
        sample=dict(self.members[0],terrainShiftCm=float("nan"))
        with self.assertRaises(ValueError):
            edit(d,put=[sample])
        self.assertEqual(d,before)


if __name__=="__main__":
    unittest.main(verbosity=2)
