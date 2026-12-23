"""Codex 请求边界回归。除独立的 -Suite Agent / PlayVision，本文件不启动任何进程。"""
import json
import struct
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from types import SimpleNamespace

sys.dont_write_bytecode = True
ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "Plugins/LiveLayout/Resources/Assistant"))
import studio_agent as agent


class TestCodex(unittest.TestCase):
    def setUp(self):
        base = ROOT / "Saved/Temp"
        base.mkdir(exist_ok=True, parents=True)
        scoped = tempfile.TemporaryDirectory(dir=base)
        self.addCleanup(scoped.cleanup)
        self.folder = Path(scoped.name)
        self.cli = self.enterContext(patch.object(agent, "cli_path", return_value="codex.exe"))
        self.enterContext(patch.object(agent, "isolate", return_value=["test_mcp"]))
        self.proc = self.enterContext(patch.object(agent.subprocess, "run", side_effect=self.call))
        self.view = self.folder / "view.png"
        self.edits = []
        self.request = {"prompt": "只降低我面前的这个平台 25 厘米", "shareScene": True,
                        "scene": {"blocks": [{"id": "a"}, {"id": "b", "locked": True}, {"id": "c", "protected": True}]},
                        "turns": ["old", "old2", "1", "2", "3", "4"],
                        "playerView": {"targetId": "a", "pixelWidth": 320, "pixelHeight": 180}}

    def header(self):
        self.view.write_bytes(bytes.fromhex("89504e470d0a1a0a0000000d49484452") + struct.pack(">II", 320, 180) + bytes(64))

    def call(self, cmd, **opts):
        self.timeout = opts["timeout"]
        self.instructions = opts["input"].decode().split("\n用户请求数据\n")[0]
        self.argv = cmd
        self.data = json.loads(opts["input"].decode().split("\n用户请求数据\n")[-1])
        self.assertEqual(cmd[cmd.index("-s") + 1], "read-only")
        self.assertIn("--ephemeral", cmd)
        self.assertIn("--ignore-user-config", cmd)
        self.assertIn('mcp_servers.test_mcp={enabled=false,required=false,command="disabled"}', cmd)
        self.assertIn("shell_tool", cmd)
        self.assertEqual(cmd[-1], "-")
        result = {"reply": "提案", "editsJson": json.dumps(self.edits)}
        (self.folder / "result.json").write_text(json.dumps(result), encoding="utf-8")
        return SimpleNamespace(returncode=0, stderr=b"model: test-model\n")

    def run_plan(self):
        return agent.plan(self.folder, self.request)

    def test_editor_text_does_not_share_scene_or_image(self):
        self.header()
        del self.request["playerView"]
        self.request["shareScene"] = False
        self.assertTrue(self.run_plan()["ok"])
        self.assertEqual(self.data, {"description": self.request["prompt"]})
        self.assertNotIn("--image", self.argv)
        self.request["shareScene"] = True
        self.assertTrue(self.run_plan()["ok"])
        self.assertEqual(set(self.data), {"description", "scene"})
        self.assertNotIn("--image", self.argv)

    def test_fast_instructions_and_time_limits(self):
        self.header()
        for seconds in (None, 10, 30, 120):
            if seconds is not None:
                self.request["budgetSeconds"] = seconds
            self.assertTrue(self.run_plan()["ok"])
            self.assertEqual(self.timeout, seconds or 30)
            self.assertIn("不要追问", self.instructions)
            self.assertIn(f"整轮最多 {self.timeout} 秒", self.instructions)
            self.assertNotIn("先问清楚", self.instructions)
        self.proc.reset_mock()
        for invalid in (0, 121, -1, True, 30.0, "10", None):
            self.request["budgetSeconds"] = invalid
            with self.assertRaises(ValueError):
                self.run_plan()
        self.proc.assert_not_called()

    def test_explicit_view_limited_history(self):
        self.header()
        self.edits = [{"op": "height", "id": "a", "heightCm": 155}]
        self.assertEqual(self.run_plan()["edits"], self.edits)
        self.assertEqual(self.argv[self.argv.index("--image")+1], "view.png")
        self.assertEqual(self.data["turns"], ["1", "2", "3", "4"])
        self.assertEqual(self.data["playerView"]["targetId"], "a")

    def test_reject_missing_foreign_or_stale_image(self):
        with self.assertRaises(ValueError):
            self.run_plan()
        self.view.write_bytes(bytes(100))
        with self.assertRaises(ValueError):
            self.run_plan()
        self.header()
        self.request["shareScene"] = False
        with self.assertRaises(ValueError):
            self.run_plan()
        self.request["shareScene"] = True
        self.request["playerView"]["pixelHeight"] = 1
        with self.assertRaises(ValueError):
            self.run_plan()
        self.request["playerView"].update(pixelHeight=180, targetId="x")
        with self.assertRaises(ValueError):
            self.run_plan()
        self.proc.assert_not_called()

    def test_reject_forbidden_edits_and_foreign_ids(self):
        self.header()
        for act in [{"op":"delete","id":"a"}, {"op":"shell"}, {"op":"move","id":"x"},
                    {"op":"height","id":"b"}, {"op":"height","id":"c"}, {"op":"connect","from":"a","to":"x"}]:
            self.edits = [act]
            self.assertFalse(self.run_plan()["ok"], act)
        self.edits = [{"op":"box","key":"@1"}, {"op":"connect","from":"a","to":"@1"}]
        self.assertTrue(self.run_plan()["ok"])

    def test_delete_only_current_target(self):
        self.header()
        self.request["prompt"] = "把这个删除，旁边加一个平台"
        self.edits = [{"op": "box", "key": "@p"}, {"op": "delete", "id": "a"}]
        self.assertEqual(self.run_plan()["edits"], self.edits)
        for wrong in ("b", "c", "@p", "unknown", None):
            self.edits[-1]["id"] = wrong
            self.assertFalse(self.run_plan()["ok"])
        self.edits[-1]["id"] = "a"
        self.request["prompt"] = "别删除它"
        self.assertFalse(self.run_plan()["ok"])
        self.request["prompt"] = "删除选中件"
        del self.request["playerView"]
        self.assertFalse(self.run_plan()["ok"])
        self.request["scene"]["blocks"][0]["selected"] = True
        self.assertTrue(self.run_plan()["ok"])
        self.request["shareScene"] = False
        self.assertFalse(self.run_plan()["ok"])

    def test_model_and_effort(self):
        self.header()
        self.assertEqual(self.run_plan()["model"], "test-model")
        self.assertNotIn("--model", self.argv)
        self.assertIn('model_reasoning_effort="low"', self.argv)
        self.request.update(model="test-model", effort="high")
        self.run_plan()
        self.assertEqual(self.argv[self.argv.index("--model")+1], "test-model")
        self.assertIn('model_reasoning_effort="high"', self.argv)
        for model, effort in [("--other", "low"), ("aa/bb", "low"), ("id", "bad")]:
            with self.assertRaises(ValueError):
                agent.model_options(dict(model=model, effort=effort))

    def test_mixed_priority_and_permissions(self):
        self.header()
        self.request.update(world="Editor", mcpTools=["SetLabel", "AddToSceneFromClass", "RunPython"])
        self.edits = [dict(op="ue", tool="AddToSceneFromClass", label="Light", kind="PointLight", positionCm=[1,2,3]),
                      dict(op="height", id="a", heightCm=100)]
        self.assertEqual([obj["op"] for obj in self.run_plan()["edits"]], ["height", "ue"])
        self.edits[0]["tool"] = "RunPython"
        self.assertFalse(self.run_plan()["ok"])
        self.edits[0] = dict(op="ue", tool="SetLabel", target="A", text="B")
        self.assertTrue(self.run_plan()["ok"])
        self.request["world"] = "PIE"
        self.assertFalse(self.run_plan()["ok"])
        self.request["mcpTools"] = []
        self.edits[0] = dict(op="ue", tool="AddToSceneFromClass")
        self.assertFalse(self.run_plan()["ok"])

    def test_no_cli_no_fallback(self):
        self.cli.return_value = None
        answer = self.run_plan()
        self.assertFalse(answer["ok"])
        self.assertIn("Codex", answer["error"])
        self.assertNotIn("edits", answer)
        self.proc.assert_not_called()


if __name__ == "__main__":
    unittest.main()
