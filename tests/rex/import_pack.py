"""Run Rexclaw v1.0.1's own zip importer against a temporary avatar directory.

Usage: python3 -I tests/rex/import_pack.py /path/to/rexclaw
Only use a trusted checkout. No app installation, live database or inference is needed.
"""

import ast
import json
import logging
import shutil
import sqlite3
import sys
import tempfile
import types
import zipfile
from pathlib import Path

source = Path(sys.argv[1]).resolve() / "server"
package = Path(__file__).resolve().parents[2] / "output/rex/DeepSeek.zip"


def module(name, **members):
    mod = types.ModuleType(name)
    vars(mod).update(members)
    sys.modules[name] = mod
    return mod


def declarations(path, names, scope):
    # Avoid importing unrelated pipelines (microphone, scheduled messages, LLM).
    # Slice complete definitions from upstream, without retyping their logic.
    path = source / path
    tree = ast.parse(path.read_text(), str(path))
    selected = []
    for node in tree.body:
        if isinstance(node, ast.Assign):
            if any(getattr(t, "id", None) in names for t in node.targets):
                selected.append(node)
        elif isinstance(node, ast.FunctionDef) and node.name in names:
            selected.append(node)
        elif isinstance(node, ast.ImportFrom) and node.module == "__future__":
            selected.append(node)
    tree.body = selected
    exec(compile(tree, str(path), "exec"), scope)


def exercise(home):
    module("packtest", __path__=[str(source)])
    db = module("packtest.db", ASSETS_DIR=home / "assets", DATA_DIR=home / "data", FILES_DIR=home / "data/files")
    declarations("db.py", {"SCHEMA", "MIGRATIONS"}, vars(db))
    tools = module("packtest.browser_tools")
    declarations("browser_tools.py", {"_BUILTIN_GESTURES", "_BUILTIN_GESTURE_IDS"}, vars(tools))
    motion = module("packtest.neural_motion")
    declarations("neural_motion/__init__.py", {"avatar_defaults"}, vars(motion))
    from packtest import avatar_packs
    from packtest.errors import UserError

    transfer = dict(
        avatar_packs=avatar_packs, Path=Path, UserError=UserError, json=json, shutil=shutil, logging=logging
    )
    declarations(
        "transfer.py",
        {"import_pack_from_zip", "pack_prefix_in_zip", "MAX_IMPORT_TOTAL_BYTES", "_PACK_EXTRA_EXTS"},
        transfer,
    )
    dbh = sqlite3.connect(":memory:")
    dbh.row_factory = sqlite3.Row
    dbh.executescript(db.SCHEMA)
    for stmt in db.MIGRATIONS:
        if not stmt.startswith("ALTER TABLE avatar"):
            continue
        try:
            dbh.execute(stmt)
        except sqlite3.OperationalError as exc:
            if "duplicate column name" not in str(exc):
                raise
    dbh.execute("CREATE UNIQUE INDEX IF NOT EXISTS idx_avatars_pack ON avatars (pack_key)")
    with zipfile.ZipFile(package) as archive:
        prefix = transfer["pack_prefix_in_zip"](archive)
        result = transfer["import_pack_from_zip"](dbh, archive, prefix=prefix)
    dbh.commit()
    assert result["name"] == "DeepSeek"
    info = dict(dbh.execute("SELECT id,pack_key,name,vrm_path,vrma_idle_path FROM avatars").fetchone())
    rows = lambda table: [dict(r) for r in dbh.execute("SELECT * FROM " + table)]
    gestures = rows("avatar_gestures")
    scenes = rows("avatar_backgrounds")
    assert len(scenes) == 1 and len(gestures) == 3
    assert "Shionami.glb" in str(scenes)
    assert all(m + ".vrma" in str(gestures) for m in ["wave", "listen", "pat"])
    dbh.close()
    print(
        json.dumps(
            dict(version="1.0.1", avatar=info, gestures=gestures, scenes=scenes), ensure_ascii=False, indent=2
        )
    )


with tempfile.TemporaryDirectory(prefix="shionami-rex-") as folder:
    exercise(Path(folder))
