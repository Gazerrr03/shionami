"""No real user directory, model download or game process is used."""

import json
import re
from hashlib import sha256
import subprocess
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.parse import unquote
from zipfile import ZipFile

from scripts.release import ROOT, problems, source_files, write_package


def tracked_files():
    return set(subprocess.check_output(["git", "ls-files", "-z"], cwd=ROOT).decode().split("\0")) - {""}


def experimental_reference(text):
    # Match literal paths in side-effect imports, export/from, require(), URLs,
    # CSS, script tags, Python imports and the default npm/launcher commands.
    return re.search(r"""(?:^|[\s"'`(/\\])experiments(?:[/\\]|(?=\s+import\b))"""
                     r"""|^\s*(?:from|import)\s+experiments(?:\.|\s|$)""", text, re.M)


class Delivery(unittest.TestCase):
    def test_experiments_are_outside_production(self):
        for example in ("import '../experiments/feature.ts'", "require('experiments/feature')",
                        'import("./experiments/test.mjs")', 'from experiments.probe import example',
                        '<script src="/experiments/app.js">', 'node experiments/preview.mjs'):
            self.assertTrue(experimental_reference(example), example)
        targets = ("src/", "agent/", "server/", "native/", "mate-console/", "windows/", "studio/ui/",
                   "pet/", "mobile/", "shared/", "public/", "assets/", "config/")
        files = tracked_files()
        for name in sorted(files):
            if name and (name.startswith(targets) or name.endswith(".command") or
                         name in ("project.json", "vite.config.mjs", "index.html", "scripts/setup-models.sh")):
                if Path(name).suffix in {".js", ".ts", ".tsx", ".mjs", ".cjs", ".json", ".css", ".py",
                                         ".cpp", ".h", ".sh", ".html", ".command", ".cmd"}:
                    self.assertFalse(experimental_reference((ROOT / name).read_text(encoding="utf-8")), name)
        scripts = json.loads((ROOT / "package.json").read_text())["scripts"]
        for name in ("dev", "build", "start", "lan", "console", "models"):
            self.assertFalse(experimental_reference(scripts[name]), name)
        for target in ("player", "studio", "showcase"):
            paths = source_files(target, files | {"experiments/demo/app.ts", "experiments/demo/README.md"})
            self.assertFalse(any(p.startswith("experiments/") for p in paths))

    def test_repository_guide(self):
        heading = "项目结构与文件管理规范"
        readme = (ROOT / "README.md").read_text(encoding="utf-8")
        self.assertIn(f"](#{heading})", readme)
        self.assertIn(f"](README.md#{heading})", (ROOT / "AGENTS.md").read_text(encoding="utf-8"))
        _, title, rest = readme.partition(f"\n## {heading}\n")
        self.assertTrue(title, "Missing repository guide in README.md")
        guide = rest.partition("\n## ")[0]
        folders = {path.split("/", 1)[0] for path in tracked_files() if "/" in path}
        missing = sorted(folder for folder in folders if f"`{folder}/" not in guide)
        self.assertFalse(missing, f"Document these top-level directories in README.md under {heading}: {missing}")

    def test_city_kit_isolated_from_personal_audio_and_intermediates(self):
        city = "studio/kazemachi/"
        artwork = {city + "art/" + s for s in ("sora.png", "yoizora.png", "umioto.wav", "umioto.json")}
        workshop = {city + "prepare.py", city + "打开风待町.command", city + "relief.cpp", "studio/engine/viewport.mjs",
                    "studio/engine/city-draft.mjs"}
        local = {".work/kaze/engine/map.json", ".work/kaze/sound/leaves.wav", ".work/kaze/sound/leaves.dat",
                 ".work/kaze/release/Kazemachi.blend", city + "art/try.wav", city + "art/reference.png"}
        runtime = {"studio/engine/city.mjs", "studio/engine/city-ui.mjs", "studio/engine/city-search.mjs", "studio/engine/city.css"}
        self.assertEqual(source_files("player", runtime | workshop) & (runtime | workshop), runtime)
        candidate = artwork | workshop | local
        self.assertEqual(source_files("studio", candidate) & candidate, artwork | workshop)
        for target in ("player", "showcase"):
            self.assertFalse(source_files(target, candidate) & candidate)

    def test_scopes(self):
        tracked = tracked_files()
        private = {".local/keepsakes.json", ".work/avatar.blend", ".env", "output/qa/result.json",
                   "server/voice-D.wav", "server/voice-ref.json", "public/audio/audition.mp3",
                   "docs/quest3/whale-maid-tripo/reference/turnaround.jpg", "output/playwright/a.png"}
        player, studio, show = (source_files(t, tracked | private) for t in ("player", "studio", "showcase"))
        self.assertFalse((player | studio | show) & private)
        self.assertFalse(any(p.startswith("pet/docs/") and p.endswith((".m4a", ".wav", ".mp3")) for p in tracked))
        self.assertFalse(any(p.startswith(("pet/", "mobile/")) or p in {"启动桌宠.command", "启动手机界面.command"}
                             for p in player | studio | show))
        self.assertLess(player, studio)
        harness = {name for name in tracked if name.startswith("agent/") and name.endswith(".mjs")}
        self.assertIn("agent/index.mjs", harness)
        self.assertTrue(harness <= player)
        self.assertFalse(harness & show)
        stage = {"shared/rig.js", "shared/presentation-rig.js", "shared/character-rig.js",
                 "shared/expressions.js", "shared/motions.js"}
        for files in (player, studio):
            self.assertEqual({name for name in files if name.startswith("shared/")}, stage)
            self.assertTrue({"public/motions.json", "mate-console/motion.mjs", "server/motions.mjs",
                             "src/game/expressions.json"} <= files)
        self.assertFalse((stage | {"public/motions.json"}) & show)
        self.assertIn("README.md", player)
        self.assertIn("AGENTS.md", studio)
        self.assertFalse(any(p.endswith((".blend", ".mp4")) for p in player))
        self.assertIn("studio/quest3/home/Kagurazaka.blend", studio)
        self.assertEqual(len([p for p in show if p.endswith(".mp4")]), 5)
        self.assertNotIn("output/showcase/Shionami.mp4", show)
        self.assertNotIn("output/showcase/Walk.mp4", show)
        self.assertNotIn("studio/characters/silver/studies/figure-15/Silver-15.blend", player | studio | show)
        self.assertIn("public/models/quest3/ReActIdle-LICENSE.txt", player)
        for names in (player, studio, show):
            self.assertEqual(problems(ROOT, names, tracked), [])

    def test_invalid_paths_and_deterministic_output(self):
        with TemporaryDirectory() as directory:
            root = Path(directory).resolve()
            (root / "ok.sh").write_text("exit 0")
            (root / "empty").touch()
            (root / "alias").symlink_to("ok.sh")
            (root / "ignored").write_text("private")
            names = {"ok.sh", "alias", "empty", "missing", "ignored"}
            errors = problems(root, names, names - {"ignored"})
            self.assertEqual({e["file"] for e in errors}, names - {"ok.sh"})
            target = root / "output" / write_package(root, "player", {"ok.sh"})
            before = target.read_bytes()
            (root / "ok.sh").touch()
            write_package(root, "player", {"ok.sh"})
            self.assertEqual(before, target.read_bytes())
            with ZipFile(target) as package:
                self.assertEqual(package.namelist(), ["Shionami/ok.sh"])
                self.assertTrue(package.getinfo("Shionami/ok.sh").external_attr >> 16 & 0o111)

    def test_studio_requires_complete_character_inventory_and_immutable_sources(self):
        with TemporaryDirectory() as directory:
            root = Path(directory).resolve()
            folder = "studio/characters/test/"
            base = root / folder
            base.mkdir(parents=True)
            approved = ["master.blend", "turn.jpg", "tools/check.py"]
            manifest = base / "character.json"
            info = {"id": "test", "version": 1, "studioFiles": approved,
                    "master": {"path": "master.blend", "sha256": sha256(b"original").hexdigest()}}
            (base / "master.blend").write_bytes(b"original")
            manifest.write_text(json.dumps(info))
            tracked = {folder + f for f in ["character.json", *approved, "extra.html", "working/notes.md"]}
            names = source_files("studio", tracked, root)
            self.assertEqual({n for n in names if n.startswith(folder)},
                             {folder + f for f in ["character.json", *approved]})
            self.assertFalse(source_files("player", tracked, root) & tracked)
            self.assertEqual({e["file"] for e in problems(root, names & tracked, tracked)},
                             {folder + "turn.jpg", folder + "tools/check.py"})
            for bad in ("../other.md", "working/current.blend", "demo.wav", "/tmp/file.png", ".work/a.py"):
                manifest.write_text(json.dumps({**info, "studioFiles": approved + [bad]}))
                with self.assertRaises(ValueError):
                    source_files("studio", tracked, root)
            manifest.write_text(json.dumps(info))
            (base / "master.blend").write_bytes(b"edited")
            with self.assertRaisesRegex(ValueError, "Changed character baseline"):
                source_files("studio", tracked, root)

    def test_windows_cmd_blocks_have_no_trailing_double_colon_comments(self):
        # Review 5086241893: inside a CMD batch block, `command :: note` on the same
        # line passes `::` and the note as arguments to the program (it is only a
        # comment at the start of a line / as a label). Explanations must live on
        # standalone REM lines or outside the fenced block.
        readme = (ROOT / "windows" / "README.md").read_text(encoding="utf-8")
        blocks = re.findall(r"^```(?:cmd|bat|batch)\s*\n(.*?)^```", readme, re.M | re.S | re.I)
        self.assertTrue(blocks, "windows/README.md should contain CMD example blocks")
        offenders = []
        for block in blocks:
            for raw in block.splitlines():
                line = raw.strip()
                if not line or line.upper().startswith("REM "):
                    continue
                # A label like `:loop` or a standalone `:: comment` is valid CMD syntax;
                # the bug is `executable args :: trailing note` on a command line.
                if line.startswith(":"):
                    continue
                if re.search(r"\s::(?:\s|$)", line):
                    offenders.append(raw)
        self.assertEqual(offenders, [], "CMD 示例不得在命令行尾部用 :: 注释")

    def test_guide_links_in_source(self):
        for name in ("README.md", "AGENTS.md", "docs/资源与交付.md", "docs/设备与验收.md", "docs/美术管线.md",
                     "docs/对话与行为.md", "docs/architecture/README.md", "docs/architecture/agent.md",
                     "docs/architecture/plan.md", "docs/architecture/content.md"):
            doc = ROOT / name
            for href in re.findall(r"\]\(([^)]+)\)", doc.read_text(encoding="utf-8")):
                path = unquote(href.split("#")[0])
                if path and "://" not in path:
                    self.assertTrue((doc.parent / path).exists(), (name, path))
