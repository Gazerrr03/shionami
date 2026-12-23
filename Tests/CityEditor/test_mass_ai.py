"""UE Python 3.13 -I -B Tests/CityEditor/test_mass_ai.py。仅操作临时工程的 HTTP 服务。"""
import hashlib
from http.server import ThreadingHTTPServer
import json
from pathlib import Path
import os
import secrets
import shutil
import sys
import tempfile
import threading
import unittest
from unittest import mock

ROOT = Path(__file__).resolve().parents[2]
LOT = "parcel_test"
KEY = "block/east"
ARCHIVE = "rain/across/archive"


class TestMassing(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        scratch = ROOT / "Saved" / "Temp"
        scratch.mkdir(parents=True, exist_ok=True)
        tmp = tempfile.TemporaryDirectory(dir=scratch, prefix="LL59_P1_")
        cls.addClassCleanup(tmp.cleanup)
        cls.root = Path(tmp.name)
        env = mock.patch.dict(os.environ,{k:str(cls.root) for k in ("TEMP","TMP","TMPDIR")})
        env.start()
        cls.addClassCleanup(env.stop)
        src, dst = ROOT/"Scripts/LevelControl", cls.root/"Scripts/LevelControl"
        (dst/"Web").mkdir(parents=True)
        shutil.copytree(src/"Detail",dst/"Detail")
        (cls.root/"Config").mkdir()
        shutil.copyfile(ROOT/"Config/LiveLayoutCamera.json",cls.root/"Config/LiveLayoutCamera.json")
        for file in [*src.glob("*.py"),src/"terrain_groups.json",src/"city_mcp.cjs",*(src/"Web").glob("city_*.js")]:
            shutil.copyfile(file,dst/file.relative_to(src))
        libs = Path("Saved/Tools/Massing/py313")
        shutil.copytree(ROOT/libs, cls.root/libs)
        sys.path[:0] = [str(dst),str(ROOT/libs)]
        cls.addClassCleanup(sys.path.remove,str(dst))
        cls.addClassCleanup(sys.path.remove,str(ROOT/libs))
        global ll, web, tools, mcp, rh
        import live_layout as ll
        import whitebox_server as web
        import live_layout_mcp as tools
        import city_mcp as mcp
        import rhino3dm as rh
        if ll.PROJECT != cls.root or tools.mass_ai.ll.PROJECT != cls.root or web.ll.PROJECT != cls.root:
            raise RuntimeError("请在独立进程中运行隔离测试")
        server = ThreadingHTTPServer(("127.0.0.1",0),web.Handler)
        cls.server = server
        server.token = secrets.token_urlsafe(32)
        ll.atomic(web.connection(),dict(port=server.server_port,token=server.token))
        thread = threading.Thread(target=server.serve_forever,daemon=True)
        thread.start()
        cls.addClassCleanup(server.server_close)
        cls.addClassCleanup(thread.join,2)
        cls.addClassCleanup(server.shutdown)

    def reset(self, rain=False):
        if rain:
            data=json.loads((ROOT/"Examples/RainCrossing.json").read_text("utf-8-sig"))
        else:
            ring=[[-2000,-1800],[2000,-1800],[2000,1800],[-2000,1800]]
            rules=dict(version=1, network=True, roads=[], parcelEdits=[dict(op="create",id=LOT,polygonCm=ring,zCm=0)])
            data=dict(components=[],street=rules)
        ll.atomic(ll.SCENE,data)
        self.scene = ll.SCENE.read_bytes()
        self.path = ll.ROOT/"draft.json"
        ll.atomic(self.path,web.draft_workspace.new_draft())
        self.server.hub = web.Hub()
        self.workspace = self.server.hub.workspace

    def setUp(self):
        self.reset()
        self.inbox = ll.ROOT/"P1/Inbox"
        self.inbox.mkdir(parents=True,exist_ok=True)
        self.target = dict(id=KEY,lotId=LOT)

    def tearDown(self):
        self.assertEqual(ll.SCENE.read_bytes(),self.scene)
        for name in ("command.json","receipt.json","preview-ticket.json","city-live.json","batch-history.json"):
            self.assertFalse((ll.ROOT/name).exists(),name)

    def call(self, **args):
        return tools.handle("layout_massing",args)

    def detail(self,example,mode):
        path=self.inbox/(example+".obj")
        shutil.copyfile(ROOT/"Examples/P1Detail"/path.name,path)
        before=self.path.read_bytes()
        trial=self.call(**self.target,pipeline="detail",file=path.name,options=dict(mode=mode,uvMode="repair"))
        self.assertFalse(trial["written"])
        self.assertEqual(trial["detail"]["mode"],mode)
        self.assertEqual(self.path.read_bytes(),before)
        self.assertNotIn("verticesCm",json.dumps(trial))
        self.assertFalse(trial["building"]["detailStats"]["imported"])
        self.assertEqual(len(trial["apply"]["detailDigest"]),64)
        return trial

    def test_model_complete(self):
        trial=self.detail("CornerShop","complete")
        self.assertEqual(trial["building"]["moduleCount"],101)
        self.assertEqual(trial["building"]["detailStats"]["assets"],25)
        apply=trial["apply"]
        before=self.path.read_bytes()
        with self.assertRaisesRegex(ValueError,"摘要"):
            self.call(**dict(apply,detailDigest="0"*64))
        with self.assertRaises(ValueError):
            self.call(**dict(apply,pipeline="mass"))
        self.assertEqual(before,self.path.read_bytes())
        self.assertTrue(self.call(**apply)["written"])
        row=tools.handle("layout_buildings",dict(id=KEY))["building"]
        self.assertEqual(row["cityDetail"],trial["detail"])
        self.assertEqual(row["moduleCount"],101)
        self.assertEqual(row["detailStats"]["portals"],1)
        with self.assertRaisesRegex(ValueError,"完整精模"):
            tools.handle("layout_building",dict(id=KEY,action="access",cityAccess=dict(version=1,openFloors=[1],cores=[])))
        with self.assertRaisesRegex(ValueError,"版本"):
            self.call(**apply)

    def test_model_access(self):
        trial=self.detail("CanopyOverlay","overlay")
        self.assertTrue(self.call(**trial["apply"])["written"])
        prior=self.path.read_bytes()
        args=dict(id=KEY,action="access",cityAccess=dict(version=1,openFloors=[1,2],
                  cores=[dict(id="lift_a",kind="lift",fromFloor=1,toFloor=2)]))
        answer=tools.handle("layout_building",args)
        self.assertEqual(self.path.read_bytes(),prior)
        self.assertEqual(answer["passage"]["cores"][0]["stops"],[1,2])
        apply=answer["apply"]
        self.assertIn("xCm",apply["cityAccess"]["cores"][0])
        with self.assertRaisesRegex(ValueError,"试算井道"):
            tools.handle("layout_building",dict(apply,cityAccess=args["cityAccess"]))
        self.assertTrue(tools.handle("layout_building",apply)["written"])
        row=self.workspace.load()["objects"][KEY]
        self.assertEqual(row["cityAccess"],apply["cityAccess"])
        self.assertEqual(row["cityDetail"],trial["detail"])
        self.assertIn("|access=",row["cityShapeKey"])
        self.assertTrue(row["cityShapeKey"].endswith("|detail="+trial["detailDigest"]))
        spec=ll.city_building.validate(row,row["sizeCm"])
        self.assertEqual(spec["cityDetail"]["count"],8)
        self.assertEqual(len(spec["lifts"]),1)
        with self.assertRaisesRegex(ValueError,"版本"):
            tools.handle("layout_building",apply)

    def test_access_invalid(self):
        f=self.model()
        self.assertTrue(self.call(**self.call(**self.target,file=f)["apply"])["written"])
        before=self.path.read_bytes()
        core=dict(id="stairs_a",kind="stairs",fromFloor=1,toFloor=2)
        def run(levels,cores):
            return tools.handle("layout_building",dict(id=KEY,action="access",cityAccess=dict(
                version=1,openFloors=levels,cores=cores)))
        trial=run([1,2],[core])
        self.assertEqual(trial["passage"]["cores"][0]["kind"],"stairs")
        for floors,cores in [([1,2],[]),([1,2],[dict(core,xCm=3)]),([1,1],[core]),
                             ([2],[core]),([1,2],[dict(core,xCm=7000,yCm=0)]),([1,2],[core,core]),
                             ([1,2],[dict(core,path="tmp")]),([1,2],[dict(core,kind="custom")])]:
            with self.subTest(floors=floors,cores=cores),self.assertRaises(ValueError):
                run(floors,cores)
        for args in [dict(pipeline="detail",file="x.stl"),dict(file=f,options={"mode":"complete"}),
                     dict(file=f,pipeline="detail",options={"output":"E:/tmp"}),
                     dict(file="../x.obj",pipeline="detail"),dict(file=f,pipeline="detail",options={"fbx":False})]:
            with self.subTest(args=args),self.assertRaises(ValueError):
                self.call(**self.target,**args)
        self.assertEqual(self.path.read_bytes(),before)

    def model(self, export=None, court=False):
        doc = rh.File3dm.FromByteArray((Path(export["outbox"])/export["file"]).read_bytes()) if export else rh.File3dm()
        doc.Settings.ModelUnitSystem = rh.UnitSystem.Meters
        p = rh.Point3d
        if court:
            for x,y,u,v in [(-11,-10,11,-4),(-11,4,11,10),(-11,-4,-4,4),(4,-4,11,4)]:
                doc.Objects.AddBrep(rh.Brep.CreateFromBox(rh.BoundingBox(p(x,y,0),p(u,v,12))))
        else:
            doc.Objects.AddBrep(rh.Brep.CreateFromBox(rh.BoundingBox(p(-5,-5,0),p(5,5,8))))
        opts = rh.File3dmWriteOptions()
        opts.Version = 8
        path = self.inbox/"街角 P1.3dm"
        path.write_bytes(doc.ToByteArray(opts))
        return path.name

    def test_register_list_export_new_court_apply(self):
        self.assertIn("layout_massing",tools.TOOLS)
        self.assertNotIn("layout_massing",mcp.TOOLS)
        before = self.path.read_bytes()
        listing = self.call(action="list")
        self.assertEqual([row["id"] for row in listing["lots"]],[LOT])
        first = self.call(action="export",**self.target)
        second = self.call(action="export",**self.target)
        self.assertNotEqual(first["file"],second["file"])
        self.assertEqual(hashlib.sha256((Path(first["outbox"])/first["file"]).read_bytes()).hexdigest(),first["sha256"])
        f = self.model(first,court=True)
        self.assertIn(f,[i["file"] for i in self.call(action="list")["files"]])
        trial = self.call(**self.target,file=f)
        self.assertFalse(trial["written"])
        self.assertEqual(trial["building"]["cityMassing"]["tiers"][0]["courtyards"],1)
        self.assertEqual(before,self.path.read_bytes())
        accepted = self.call(**trial["apply"])
        self.assertTrue(accepted["written"])
        self.assertEqual(accepted["revision"],trial["revision"]+1)
        b = self.workspace.load()["objects"][KEY]
        self.assertEqual(b["cityForm"]["priority"],"P1")
        self.assertEqual(b["cityMassing"]["digest"],trial["digest"])
        self.assertEqual(b["cityLotId"],LOT)
        listing = self.call(action="list")
        self.assertFalse(listing["lots"])
        self.assertIn(KEY,[row["id"] for row in listing["buildings"]])
        with self.assertRaisesRegex(ValueError,"版本"):
            self.call(**trial["apply"])
        with self.assertRaisesRegex(ValueError,"占用"):
            self.call(**self.target,file=f)
        with self.assertRaisesRegex(ValueError,"已有建筑"):
            self.call(id="other",lotId=LOT,file=f)
        self.assertEqual(self.call(id=KEY,file=f)["digest"],trial["digest"])

    def test_archive_roundtrip(self):
        self.reset(True)
        with self.assertRaisesRegex(ValueError,"P1"):
            self.call(action="export",id=ARCHIVE)
        d = self.workspace.load()
        mcp.call("layout_building",dict(action="grade",id=ARCHIVE,params=dict(priority="P1"),
            write=True,draftId=d["draftId"],revision=d["revision"],opId="grade"))
        out = self.call(action="export",id=ARCHIVE)
        self.assertTrue(out["warnings"])
        before = self.path.read_bytes()
        trial = self.call(action="trial",id=ARCHIVE,file=self.model(out))
        self.assertEqual(before,self.path.read_bytes())
        self.assertFalse(trial["conflicts"])
        accepted = self.call(**trial["apply"])
        self.assertTrue(accepted["written"])
        key = accepted["building"]["anchorId"]
        b = self.workspace.load()["objects"][key]
        self.assertGreater(len(b["citySource"]),0)
        self.assertEqual(b["cityMassing"]["siteId"],"building/"+key)
        self.assertEqual(self.call(action="export",id=ARCHIVE)["stamp"],out["stamp"])

    def test_receipt_and_stale_files(self):
        f = self.model()
        before = self.path.read_bytes()
        receipt = self.call(file=f,**self.target)["apply"]
        for key in ("revision","sha256","digest","opId","draftId"):
            with self.subTest(key=key), self.assertRaises(ValueError):
                self.call(**{k:v for k,v in receipt.items() if k!=key})
        for changes in ({"sha256":"a"*64},{"digest":"f"*24},{"opId":"unexpected"},{"draftId":"other"},
                        {"revision":999},{"id":"mismatch"},{"options":{"xCm":200}},{"interior":"facade"}):
            with self.subTest(change=changes), self.assertRaises(ValueError):
                self.call(**dict(receipt,**changes))
        (self.inbox/f).write_bytes(b"changed")
        with self.assertRaisesRegex(ValueError,"文件内容"):
            self.call(**receipt)
        self.assertEqual(before,self.path.read_bytes())

    def test_local_files_only(self):
        before = self.path.read_bytes()
        path = self.inbox/"original.obj"
        path.write_bytes(b"unread")
        link = self.inbox/"linked.obj"
        link.hardlink_to(path)
        self.addCleanup(link.unlink,missing_ok=True)
        self.addCleanup(path.unlink,missing_ok=True)
        huge = self.inbox/"huge.glb"
        with huge.open("wb") as dst:
            dst.truncate(32*1024*1024+1)
        self.addCleanup(huge.unlink,missing_ok=True)
        for f in ("../外部.3dm",r"..\外部.3dm","E:/replace.obj","a/b.obj",r"\\server\share\a.obj","foo:bar.stl",
                  "NUL.obj","AUX.foo.3dm","CON.txt.obj","bad.txt","b.obj.","huge.glb","linked.obj","original.obj"):
            with self.subTest(file=f), self.assertRaises(ValueError):
                self.call(file=f,**self.target)
        files = [item["file"] for item in self.call(action="list")["files"]]
        self.assertFalse({"huge.glb","linked.obj","original.obj"} & set(files))
        for args in (dict(action="list",path="x"),dict(action="export",file="x.obj"),dict(write=True),
                     dict(action="trial",model={}),dict(action="trial",options=dict(xCm=True))):
            with self.assertRaises(ValueError):
                self.call(**self.target,**args)
        self.assertEqual(before,self.path.read_bytes())

    def test_obj_roundtrip_and_locked_target(self):
        out = self.call(action="export",format="obj",**self.target)
        p = self.inbox/"Courtyard.obj"
        data = (Path(out["outbox"])/out["file"]).read_bytes()
        p.write_bytes(data + b"""
o Wing
g Wing
v -5 -5 0
v 5 -5 0
v 5 5 0
v -5 5 0
v -5 -5 8
v 5 -5 8
v 5 5 8
v -5 5 8
f -5 -6 -7 -8
f -4 -3 -2 -1
f -8 -7 -3 -4
f -7 -6 -2 -3
f -6 -5 -1 -2
f -5 -8 -4 -1
""")
        trial = self.call(file=p.name,options={"xCm":100,"yawDegrees":15},**self.target)
        self.assertEqual(trial["objects"],1)
        self.assertEqual(trial["areaM2"],100)
        self.assertTrue(self.call(**trial["apply"])["written"])
        d = self.workspace.load()
        self.assertEqual(d["objects"][KEY]["cityMassing"]["stamp"],out["stamp"])
        web.call("edit",dict(action="patch",draftId=d["draftId"],revision=d["revision"],opId="lock",
                             versions={KEY:d["versions"][KEY]},put=[dict(d["objects"][KEY],locked=True)],remove=[]))
        before = self.path.read_bytes()
        with self.assertRaisesRegex(ValueError,"锁定"):
            self.call(file=p.name,id=KEY)
        self.assertEqual(before,self.path.read_bytes())


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")
    unittest.main(verbosity=2)
