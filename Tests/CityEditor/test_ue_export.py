"""单独执行此文件，使用 E 盘临时副本模拟蓝图回执，无需打开 UE。"""
import pathlib
import shutil
import sys
import tempfile
import threading
import time
import unittest
from unittest.mock import patch
import uuid

PROJECT = pathlib.Path(__file__).resolve().parents[2]


class ExportTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        scratch = PROJECT / "Saved" / "Temp"
        scratch.mkdir(parents=True, exist_ok=True)
        tmp = tempfile.TemporaryDirectory(dir=scratch, prefix="LL59_ExportTest_")
        cls.addClassCleanup(tmp.cleanup)
        root = pathlib.Path(tmp.name)
        folder = root/"Scripts/LevelControl"
        folder.mkdir(parents=True)
        for script in (PROJECT/"Scripts/LevelControl").glob("*.py"):
            shutil.copyfile(script,folder/script.name)
        (root/"Config").mkdir()
        shutil.copyfile(PROJECT/"Config/LiveLayoutCamera.json",root/"Config/LiveLayoutCamera.json")
        sys.path.insert(0,str(folder))
        cls.addClassCleanup(sys.path.remove,str(folder))
        global web,ex,ll
        import whitebox_server as web
        import ue_export as ex
        import live_layout as ll
        if ll.PROJECT != root or web.ll.PROJECT != root:
            raise RuntimeError("测试须单独运行")

    def setUp(self):
        ll.ROOT.mkdir(exist_ok=True,parents=True)
        for file in ll.ROOT.glob("*.json"):
            file.unlink()
        self.obj = dict(id="qa/box",kind="box",positionCm=[0,0,0],sizeCm=[100,100,100])
        ll.atomic(ll.SCENE,{"components":[self.obj]})
        self.hub = web.Hub()
        self.target = ll.ROOT/"Exports/NewMap-components.json"
        self.calls = []
        for obj,method,behavior in ((ex,"_wake",None),(ex.state,"heartbeat",None),(ll,"submit",self.submit)):
            stub = patch.object(obj,method,side_effect=behavior)
            self.addCleanup(stub.stop)
            stub.start()

    def submit(self,scene,preview=False,persist=True,**kw):
        self.calls.append((preview,persist))
        key = uuid.uuid4().hex
        result = dict(requestId=key,parts=len(scene["components"]))
        if preview:
            result["ticket"] = dict(requestId=key,base=ex.state.revisions())
            ll.atomic(ll.ROOT/"preview-ticket.json",result["ticket"])
        elif persist:
            ll.atomic(ll.SCENE,scene)
        ll.atomic(ll.COMMAND,result)
        ll.atomic(ll.RECEIPT,result)
        return result

    def ref(self):
        d = self.hub.workspace.load()
        return dict(draftId=d["draftId"],revision=d["revision"])

    def edit(self):
        self.hub.dispatch("edit",dict(**self.ref(),opId=uuid.uuid4().hex,versions={self.obj["id"]:0},
                                      put=[dict(self.obj,positionCm=[100,0,0])]))

    def wait(self):
        start = time.monotonic()
        while time.monotonic()-start<4.:
            job = self.hub.dispatch("export-status",{})
            if job["phase"] in ("error","done"):
                return job
            time.sleep(.01)
        self.fail("后台任务超时")

    def export(self):
        self.hub.dispatch("export-ue",self.ref())
        return self.wait()

    def test_export_and_replay(self):
        self.edit()
        first = self.export()
        self.assertEqual(first["phase"],"done",first)
        self.assertTrue(first["sceneChanged"])
        self.assertEqual(ll.read_json(self.target,{}),ll.read_json(ll.SCENE,{}))
        files = [ll.SCENE,ll.ROOT/"batch-history.json"]
        before = [file.read_bytes() for file in files]
        replay = self.export()
        self.assertEqual(replay["phase"],"done",replay)
        self.assertFalse(replay["sceneChanged"])
        self.assertEqual(before,[file.read_bytes() for file in files])
        self.assertEqual(self.calls,[(True,True),(False,True),(True,True),(False,False)])

    def test_busy_and_modified_during_launch(self):
        ready,release = threading.Event(),threading.Event()
        ex._wake.side_effect = lambda *a: (ready.set(),release.wait(3))
        self.hub.dispatch("export-ue",self.ref())
        try:
            self.assertTrue(ready.wait(2))
            with self.assertRaises(ValueError):
                self.hub.dispatch("export-ue",self.ref())
            self.edit()
        finally:
            release.set()
        self.assertEqual(self.wait()["phase"],"error")
        self.assertFalse(self.calls)

    def test_tampered_file(self):
        ex._wake.side_effect = lambda *a: ll.atomic(self.target,{})
        self.assertEqual(self.export()["phase"],"error")
        self.assertFalse(self.calls)

    def test_no_apply_without_preview(self):
        ll.submit.side_effect = TimeoutError("蓝图回执超时")
        self.assertEqual(self.export()["phase"],"error")
        self.assertEqual(ll.submit.call_count,1)

    def test_reject_invalid_requests(self):
        for request in (dict(self.ref(),revision=100),dict(self.ref(),path="another"),{}):
            with self.assertRaises(ValueError):
                self.hub.dispatch("export-ue",request)
        for objects in ({},{"line":{"kind":"line"}}):
            ll.atomic(self.hub.workspace.path,dict(self.hub.workspace.load(),objects=objects))
            with self.assertRaises(ValueError):
                self.hub.dispatch("export-ue",self.ref())
        self.assertFalse(ex._wake.called)


if __name__=="__main__":
    unittest.main()
