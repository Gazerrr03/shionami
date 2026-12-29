"""Focused tests for the Silver preparation handoff (review 5086241888).

No real 55 MB blend and no real studio/characters/silver/working directory is used:
every case builds a tiny temporary character root and writes known bytes.
"""

import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest
from hashlib import sha256
from pathlib import Path

from studio.characters.silver.tools import prepare as silver_prepare

REPO_ROOT = Path(__file__).resolve().parents[1]
SOURCE_SCRIPT = REPO_ROOT / "studio" / "characters" / "silver" / "tools" / "prepare.py"
OLD_PATH = "studio/characters/silver/studies/figure-15/Silver-15.blend"
SOURCE_COMMIT = "8e7068f1aae7b2a19cce0447c1ea934eb61c1348"
RESTORED_BYTES = b"restored figure-15 body study fixture"
RESTORED_SHA = sha256(RESTORED_BYTES).hexdigest()
MASTER_BYTES = b"clothed master fixture"
MASTER_SHA = sha256(MASTER_BYTES).hexdigest()


def manifest():
    return {
        "id": "silver",
        "version": 1,
        "master": {"path": "source/YeXuan.blend", "sha256": MASTER_SHA},
        "retiredStudies": [
            {
                "id": "figure-15",
                "path": "studies/figure-15/Silver-15.blend",
                "sha256": RESTORED_SHA,
                "sourceCommit": SOURCE_COMMIT,
            }
        ],
    }


class SilverPrepareTests(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.root = Path(self._tmp.name)
        (self.root / "character.json").write_text(json.dumps(manifest()), encoding="utf-8")
        self.master = self.root / "source" / "YeXuan.blend"
        self.master.parent.mkdir(parents=True)
        self.master.write_bytes(MASTER_BYTES)

    def tearDown(self):
        self._tmp.cleanup()

    def restore_file(self, data=RESTORED_BYTES, name="Silver-15.restored.blend"):
        path = self.root / "external" / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)
        return path

    # 1. Clean delivery / no restore source: actionable error with old path and SHA.
    def test_default_without_restore_fails_with_operationable_message(self):
        with self.assertRaises(silver_prepare.PrepareError) as ctx:
            silver_prepare.prepare("study", root=self.root, env={})
        message = str(ctx.exception)
        self.assertIn(OLD_PATH, message)
        self.assertIn(SOURCE_COMMIT, message)
        self.assertIn("--restore", message)
        self.assertIn(silver_prepare.RESTORE_ENV, message)
        self.assertFalse((self.root / "working").exists())

    def isolated_cli_tree(self):
        """Copy the real prepare.py into a minimal temporary character tree.

        Layout mirrors the repository so ROOT (parents[1] of tools/prepare.py)
        resolves to the temporary character root and no subprocess can read or
        write the real studio/characters/silver/ tree. The script only uses the
        standard library and sibling modules are not imported.
        """
        root = Path(self._tmp.name) / "cli-character"
        tools = root / "tools"
        tools.mkdir(parents=True)
        shutil.copy2(SOURCE_SCRIPT, tools / "prepare.py")
        (root / "character.json").write_text(json.dumps(manifest()), encoding="utf-8")
        cwd = Path(self._tmp.name) / "cli-cwd"
        cwd.mkdir()
        return root, tools / "prepare.py", cwd

    def test_cli_without_restore_exits_nonzero_and_names_old_path_and_commit(self):
        # Run the copied real script from an unrelated clean CWD: no --restore and
        # no environment variable must fail before touching anything. Everything
        # the subprocess can resolve lives inside the temporary directory.
        root, script, cwd = self.isolated_cli_tree()
        env = {k: v for k, v in os.environ.items() if k != silver_prepare.RESTORE_ENV}
        done = subprocess.run(
            [sys.executable, "-B", str(script)], cwd=cwd, env=env,
            capture_output=True, text=True,
        )
        self.assertNotEqual(done.returncode, 0)
        combined = done.stdout + done.stderr
        self.assertIn(OLD_PATH, combined)
        self.assertIn(SOURCE_COMMIT, combined)
        # The failure happens before any working copy is created in the temp root.
        self.assertFalse((root / "working").exists())
        self.assertEqual(list(cwd.iterdir()), [])

    # 2. Correctly restored file validates and reaches the existing copy boundary.
    def test_valid_restore_is_verified_and_copied_to_working(self):
        restored = self.restore_file()
        target = silver_prepare.prepare("study", restore=restored, root=self.root, env={})
        expected = self.root / "working" / "Silver.blend"
        self.assertEqual(target, expected)
        self.assertTrue(expected.is_file())
        self.assertEqual(expected.read_bytes(), RESTORED_BYTES)

    def test_restore_path_can_come_from_environment(self):
        restored = self.restore_file()
        target = silver_prepare.prepare(
            "study", root=self.root, env={silver_prepare.RESTORE_ENV: str(restored)},
        )
        self.assertEqual(target.read_bytes(), RESTORED_BYTES)

    # 3. Wrong restore hash: stop, no target written or copied.
    def test_mismatched_restore_hash_stops_before_any_write(self):
        restored = self.restore_file(b"not the reviewed body study")
        with self.assertRaises(silver_prepare.PrepareError) as ctx:
            silver_prepare.prepare("study", restore=restored, root=self.root, env={})
        self.assertIn("SHA-256", str(ctx.exception))
        self.assertFalse((self.root / "working").exists())

    def test_missing_restore_file_stops_without_write(self):
        with self.assertRaises(silver_prepare.PrepareError):
            silver_prepare.prepare(
                "study", restore=self.root / "nope.blend", root=self.root, env={},
            )
        self.assertFalse((self.root / "working").exists())

    # 4. Existing working copies are protected for both body and costume.
    def test_existing_silver_blend_is_not_overwritten(self):
        working = self.root / "working"
        working.mkdir()
        sentinel = working / "Silver.blend"
        sentinel.write_bytes(b"personal edit")
        restored = self.restore_file()
        with self.assertRaises(FileExistsError):
            silver_prepare.prepare("study", restore=restored, root=self.root, env={})
        self.assertEqual(sentinel.read_bytes(), b"personal edit")

    def test_existing_silver_costume_blend_is_not_overwritten(self):
        working = self.root / "working"
        working.mkdir()
        sentinel = working / "Silver-Costume.blend"
        sentinel.write_bytes(b"costume personal edit")
        with self.assertRaises(FileExistsError):
            silver_prepare.prepare("master", root=self.root)
        self.assertEqual(sentinel.read_bytes(), b"costume personal edit")

    # 5. --costume still prepares from the shipped master path.
    def test_costume_still_reads_manifest_master(self):
        target = silver_prepare.prepare("master", root=self.root)
        self.assertEqual(target, self.root / "working" / "Silver-Costume.blend")
        self.assertEqual(target.read_bytes(), MASTER_BYTES)

    def test_cli_costume_path_runs_without_restore_argument(self):
        # Exercise main()/argparse against an isolated character root.
        silver_prepare.main(["--costume", "--root", str(self.root)])
        self.assertEqual(
            (self.root / "working" / "Silver-Costume.blend").read_bytes(), MASTER_BYTES,
        )


if __name__ == "__main__":
    unittest.main()
