"""UE Python 3.13 -I -B Tests/CityEditor/test_detail_bridge.py。真实 FBX、隔离草案、模拟 UE 编辑器回执。"""
from contextlib import ExitStack
import base64
import importlib.util
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import time
from types import SimpleNamespace
import unittest
from unittest.mock import Mock,patch

ROOT=Path(__file__).resolve().parents[2]
sys.path[:0]=[str(ROOT/"Scripts/LevelControl"),str(ROOT/"Saved/Tools/Massing/py313"),str(ROOT/"Examples/P1Detail")]
import city_building as cb
import city_detail as cd
import detail_import as di
import fixtures
import live_layout as ll
import ue_export as ex


class Bridge(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        base=ROOT/"Saved/CityV4/Detail"
        base.mkdir(parents=True,exist_ok=True)
        env=ExitStack()
        cls.addClassCleanup(env.close)
        cls.tmp=t=Path(env.enter_context(tempfile.TemporaryDirectory(dir=base,prefix="contract_")))
        for module,field,value in [(cd,"PROJECT",t),(ll,"PROJECT",t),(ll,"ROOT",t/"Saved/LiveLayout/NewMap")]:
            env.enter_context(patch.object(module,field,value))
        env.enter_context(patch.object(ll,"ensure_camera_profile",return_value=False))
        cls.packages={}
        for name in ("CornerShop","CanopyOverlay","Glass"):
            sample=t/name
            fmt="glb" if name=="Glass" else "obj"
            source=fixtures.glb() if fmt=="glb" else (ROOT/"Examples/P1Detail"/(name+".obj")).read_bytes()
            d=di.build(source,fmt,{},sample)
            (sample/("source."+fmt)).write_bytes(source)
            dest=t/"ArtSource/P1Detail"/d["digest"]
            dest.parent.mkdir(exist_ok=True,parents=True)
            sample.rename(dest)
            cls.packages[name]=d,dest
        script='console.log(JSON.stringify(require("./Scripts/LevelControl/Web/city_form.js").normalize('+(
            '{widthCm:1200,depthCm:1050,floors:2,groundCm:380,floorCm:380,parapetCm:0,priority:"P1"})))')
        cls.form=json.loads(subprocess.check_output(["node","-e",script],cwd=ROOT))
        path=ROOT/"Content/Python/live_export_editor.py"
        module=importlib.util.spec_from_file_location("mock_ue",path)
        cls.ue=importlib.util.module_from_spec(module)
        with patch.dict(sys.modules,unreal=Mock()):
            module.loader.exec_module(cls.ue)
        file=t/"ArtSource/CityEditor/P1Detail/import_ue.py"
        file.parent.mkdir(parents=True)
        file.write_text("raise AssertionError('测试不会调用真实编辑器')",encoding="utf8")

    def obj(self,name="CornerShop"):
        d,_=self.packages[name]
        return dict(id="demo",kind="city_building",cityVersion=1,cityForm=self.form,
                cityStyle=dict(material="metal",color="#FFFFFF",accent="#BBAA44"),
                cityDetail=dict(version=1,digest=d["digest"],mode=d["mode"]),
                cityModules='[["marker","wall","box",0,0,0.5,1,1,1,0,0,false]]',
                positionCm=[10,20,30],yawDegrees=90,planFootprintsCm=[[[-600,-525],[600,-525],[600,525],[-600,525]]],
                sizeCm=[1200,1050,760],cityShapeKey=cb.signature(self.form)+"|detail="+d["digest"])

    def stub_publish(self,d):
        def package(path):
            file=self.tmp/"Content"/(path.split(".")[0][6:]+".uasset")
            file.parent.mkdir(parents=True,exist_ok=True)
            file.write_bytes(b"test only")
        digest=d["digest"]
        receipt=dict(version=1,ok=True,digest=digest,engine="5.9.0-test",assetsAdded=len(d["assets"]),
            sourceSha256=d["sourceSha256"],assets={},textures={},materials={},instances=len(d["instances"]))
        for a in d["assets"]:
            uid=a["id"]
            path=cd.DEST+"Meshes/"+uid+"."+uid
            package(path)
            b=receipt["assets"][uid]=dict(assetPath=path,sourceHash=a["fbxSha256"],convexCount=a["convexCount"],
                collision=bool(a["convexCount"]),errorCm=.001,fullUV=True,slots=[],materials=[])
            for s in a["slots"]:
                key=cd._digest(s)
                mid="MI_P1D_"+key[:16]
                path=cd.DEST+"Materials/"+mid+"."+mid
                package(path)
                receipt["materials"][key]=dict(path=path,parent=s["parent"])
                b["slots"].append(s["name"])
                b["materials"].append(path)
        p=self.tmp/"Saved/CityV4/P1Detail"/(digest+".json")
        ll.atomic(p,receipt)
        return p,receipt

    def test_preview_complete(self):
        c=self.obj()
        preview=ll.compile_scene(dict(components=[c]),preview=True)
        self.assertNotIn("cityBuildings",preview)
        data=ll.compile_scene(dict(components=[c]))
        self.assertEqual(data["cityInstances"],101)
        spec=data["cityBuildings"]["demo"]
        rows=json.loads(spec["modules"])
        self.assertTrue(all(r[2].startswith("detail:") and r[6:9]==[100,100,100] for r in rows))
        self.assertEqual(spec["roles"],[])
        self.assertEqual(len(set(r[2] for r in rows)),25)
        self.assertEqual(spec["cityDetail"]["offsetCm"],[0,-75,0])
        self.assertEqual((spec["origin"],spec["yaw"]),([10,20,30],90))

    def test_overlay(self):
        c=self.obj("CanopyOverlay")
        with self.assertRaisesRegex(ValueError,"MASS"):
            cb.validate(c,c["sizeCm"])
        c.update(cityMassing=dict(offsetCm=[0,0]))
        spec=cd.assemble(c,cb.assembled(c,c["cityModules"],"shop"))
        rows=json.loads(spec["modules"])
        self.assertEqual((len(rows),rows[0][0],rows[1][3:6]),(9,"marker",[0,-525,294]))
        with self.assertRaisesRegex(ValueError,"MASS"):
            di.build((ROOT/"Examples/P1Detail/CornerShop.obj").read_bytes(),"obj",
                     {"mode":"overlay","fbx":False},self.tmp/"no_mass")

    def test_reject_modified_package(self):
        d,p=self.packages["Glass"]
        targets=["recipe.json","source.glb",d["assets"][0]["fbx"],d["assets"][0]["geometry"],*d["textureSha256"]]
        for f in targets:
            path=p/f
            saved=path.read_bytes()
            try:
                path.write_bytes(saved+b"x")
                with self.subTest(f=f),self.assertRaises(ValueError):
                    cd.read(d["digest"])
            finally:
                path.write_bytes(saved)
        with self.assertRaises(ValueError):
            cd.read("../other")
        c=self.obj()
        c["cityDetail"]["path"]="E:/tmp"
        with self.assertRaises(ValueError):
            cb.validate(c,c["sizeCm"])
        c=self.obj()
        with self.assertRaises(ValueError):
            cb.validate(dict(c,cityShapeKey=c["cityShapeKey"][:-1]),c["sizeCm"])
        with self.assertRaises(ValueError):
            cd.signature(c,{"priority":"P2"})

    def test_receipt_and_instance_integrity(self):
        d,_=self.packages["CornerShop"]
        c=self.obj()
        spec=cb.validate(c,c["sizeCm"])
        path,r=self.stub_publish(d)
        try:
            self.assertTrue(cd.verify(spec)["ok"])
            with self.assertRaises(ValueError):
                cd.verify(dict(spec,modules=spec["modules"].replace("detail:","detail:0",1)))
            a=next(iter(r["assets"].values()))
            a["sourceHash"]="1"*64
            ll.atomic(path,r)
            with self.assertRaises(ValueError):
                cd.verify(spec)
        finally:
            path.unlink()

    def test_export_handshake(self):
        d,_=self.packages["CornerShop"]
        c=self.obj()
        menu=Mock(registered=True,pending=None)
        menu.is_new_map.return_value=True
        menu.level.is_in_play_in_editor.return_value=True
        menu.editor.get_editor_world.return_value.get_path_name.return_value="/Game/AI_layout/level/NewMap"
        menu.editor.get_game_world.return_value.get_path_name.return_value="/Game/AI_layout/level/UEDPIE_0_NewMap"
        draft=dict(draftId="sample",revision=2,base=ex.state.revisions(),objects={"demo":c})
        ll.atomic(ll.ROOT/"draft.json",draft)
        job=ll.ROOT/"ue-export-detail.json"
        reply=ll.ROOT/"ue-export-detail-result.json"
        report=self.tmp/"Saved/CityV4/P1Detail"/(d["digest"]+".json")
        report.unlink(missing_ok=True)
        def launch():
            self.assertTrue(self.ue._detail(menu,ll))
            menu.level.editor_request_end_play.assert_called_once()
            menu.editor.get_editor_world.assert_not_called()
            menu.level.is_in_play_in_editor.return_value=False
            menu.editor.get_game_world.return_value=None
            self.assertTrue(self.ue._detail(menu,ll))
            return SimpleNamespace(poll=lambda:None)
        try:
            with patch("runpy.run_path",return_value={"run":lambda *a:self.stub_publish(d)}) as run,patch.object(
                    ex,"_launch",side_effect=launch) as start:
                for _ in range(2):
                    ex._ensure_details(dict(components=[c,c]),Mock(),lambda:draft,timeout=5)
                start.assert_called_once()
                run.assert_called_once()
                self.assertTrue(ll.read_json(reply,{})["ok"])
                self.assertFalse(job.exists())
                base=dict(id="a"*32,digest=d["digest"],draftId="sample",revision=1,expires=time.time()+7)
                for request in [dict(base,path="../"),dict(base,expires=time.time()-1),dict(base,digest="../")]:
                    ll.atomic(job,request)
                    self.assertFalse(self.ue._detail(menu,ll))
                ll.atomic(job,base)
                self.assertTrue(self.ue._detail(menu,ll))
                self.assertFalse(ll.read_json(reply,{})["ok"])
                run.assert_called_once()
        finally:
            report.unlink(missing_ok=True)
            job.unlink(missing_ok=True)

    def test_size_budget(self):
        with self.assertRaisesRegex(ValueError,"km|范围"):
            di.build((ROOT/"Examples/P1Detail/CornerShop.obj").read_bytes(),"obj",
                     {"scale":1000,"fbx":False},self.tmp/"huge")

    def test_web_to_assembly(self):
        import detail_exchange
        (self.tmp/"Saved/Temp").mkdir(exist_ok=True,parents=True)
        site=dict(id="building/demo",stamp="f"*24,originCm=[1200,450,18],yawDegrees=90,
                  boundaryCm=[[-2500,-2500],[2500,-2500],[2500,2500],[-2500,2500]],setbackCm=100)
        script="""const R=require('./Scripts/LevelControl/Web/city_recipe.js');
        const r=JSON.parse(require('fs').readFileSync(0,'utf8'));
        const b=R.create('demo',[0,0,0],[]),s=R.init(b,[]);
        Object.assign(s.params,{priority:'P1',interior:'lobby'});
        const next=R.fromMass(b,s,r);
        const c=R.compose(b,[],next.state,next.model);R.validate(c);
        process.stdout.write(JSON.stringify(c));"""
        with patch.object(detail_exchange,"PROJECT",self.tmp):
            for example in ("CanopyOverlay","CornerShop"):
                d,folder=self.packages[example]
                data=base64.b64encode((folder/"source.obj").read_bytes()).decode()
                r=detail_exchange.process(dict(site=site,format="obj",options={},data=data))
                obj=json.loads(subprocess.check_output(["node","-e",script],cwd=ROOT,input=json.dumps(r).encode()))
                spec=cb.validate(obj,obj["sizeCm"])
                rows=json.loads(spec["modules"])
                self.assertEqual(spec["cityDetail"]["count"],d["stats"]["instances"])
                self.assertEqual(spec["origin"],[1275,450,18] if example=="CornerShop" else [1200,450,18])
                if example=="CanopyOverlay":
                    self.assertEqual(rows[-8][3:6],[0,-525,294])
                    self.assertGreater(spec["count"],8)
                else:
                    self.assertEqual(spec["count"],101)


if __name__=="__main__":
    sys.stdout.reconfigure(encoding="utf8")
    sys.stderr.reconfigure(encoding="utf8")
    unittest.main(verbosity=2)
