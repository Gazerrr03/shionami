"""Seed an editable Blender copy from the reviewed source without replacing user work.

The clothed master (``--costume``) still ships in the studio package. The figure-15
body study is retired from the package, so the default preparation only works after a
maintainer restores that large blend from Git history and passes the local path to
``--restore`` (or sets ``SILVER_FIGURE15_RESTORE``). This tool never downloads or
restores the file itself.
"""
import argparse
import json
import os
from hashlib import sha256
from pathlib import Path
from shutil import copyfileobj

ROOT = Path(__file__).resolve().parents[1]
RESTORE_ENV = "SILVER_FIGURE15_RESTORE"


class PrepareError(ValueError):
    """An actionable preparation failure (bad source, missing restore, existing target)."""


def load_manifest(root=ROOT):
    return json.loads((Path(root) / "character.json").read_text(encoding="utf-8"))


def retired_study(manifest, study_id="figure-15"):
    for entry in manifest.get("retiredStudies", []):
        if entry.get("id") == study_id:
            return entry
    raise PrepareError(f"character.json 缺少退役研究 {study_id} 的校验记录")


def resolve_restore_path(explicit, env=None):
    """CLI flag wins; otherwise the documented environment variable is used."""
    candidate = explicit if explicit is not None else (os.environ if env is None else env).get(RESTORE_ENV)
    return Path(candidate).expanduser() if candidate else None


def verify_restored_study(entry, restore_path, root=ROOT):
    """Validate the externally restored blend against the manifest record.

    Returns the absolute source path. Never creates or copies anything here, so a hash
    mismatch cannot leave a partial target behind.
    """
    if restore_path is None:
        old_path = "studio/characters/silver/" + entry["path"]
        raise PrepareError(
            "默认体型准备需要已退役的 figure-15 原始 Blender 工程，但干净制作包不含该文件。\n"
            f"旧路径：{old_path}\n"
            f"来源提交（完整 SHA）：{entry['sourceCommit']}\n"
            "请在保留 Git 历史的检出中运行 "
            f"`git show {entry['sourceCommit']}:{old_path} > <本地恢复路径>` "
            "取回该文件，再用 `python3 tools/prepare.py --restore <本地恢复路径>` "
            f"（或设置环境变量 {RESTORE_ENV}=<本地恢复路径>）重新运行。\n"
            "制作 ZIP 内没有 Git 历史；本工具不联网，也不会自动恢复该工程，"
            "更不能用服装母版替代体型基线。"
        )
    source = Path(restore_path).expanduser()
    if not source.is_file():
        raise PrepareError(f"恢复文件不存在或不是普通文件：{source}")
    actual = sha256(source.read_bytes()).hexdigest()
    expected = entry["sha256"]
    if actual != expected:
        raise PrepareError(
            "恢复文件 SHA-256 与 character.json 记录不一致，已停止，未复制或覆盖任何目标。\n"
            f"文件：{source}\n期望：{expected}\n实际：{actual}"
        )
    return source.resolve()


def target_path(root, base):
    directory = Path(root) / "working"
    if directory.is_symlink():
        raise PrepareError("Redirected working directory")
    name = "Silver.blend" if base == "study" else "Silver-Costume.blend"
    return directory / name


def copy_into_working(source, target):
    # Exclusive create: an existing working copy (Silver.blend or Silver-Costume.blend)
    # is never overwritten. The caller maps FileExistsError to a friendly message.
    target.parent.mkdir(exist_ok=True)
    with source.open("rb") as original, target.open("xb") as copy:
        copyfileobj(original, copy)


def prepare(base, restore=None, root=None, env=None):
    # Resolve the module global at call time so tests can redirect the whole
    # character tree by monkeypatching prepare.ROOT.
    root = Path(ROOT if root is None else root)
    manifest = load_manifest(root)
    if base == "master":
        ref = manifest["master"]
        source = root / ref["path"]
        resolved_root = root.resolve()
        resolved_source = source.resolve()
        if resolved_root != resolved_source and resolved_root not in resolved_source.parents:
            raise PrepareError("Unexpected source path")
        if not source.is_file() or sha256(source.read_bytes()).hexdigest() != ref["sha256"]:
            raise PrepareError("Source changed or missing. Review the new baseline before creating a working copy.")
        source = resolved_source
    elif base == "study":
        entry = retired_study(manifest)
        source = verify_restored_study(entry, resolve_restore_path(restore, env), root)
    else:  # pragma: no cover - argparse limits the choices
        raise PrepareError(f"Unknown prepare target: {base}")
    target = target_path(root, base)
    copy_into_working(source, target)
    print(target)
    return target


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--costume", action="store_true", help="Start from the clothed master")
    parser.add_argument(
        "--restore",
        metavar="PATH",
        default=None,
        help=(
            "Local path of the figure-15 body study restored from Git history "
            f"(or set {RESTORE_ENV}); required for the default body preparation"
        ),
    )
    parser.add_argument("--root", default=None, help=argparse.SUPPRESS)
    args = parser.parse_args(argv)
    try:
        prepare("master" if args.costume else "study", restore=args.restore, root=args.root)
    except FileExistsError as error:
        raise SystemExit(f"Already exists, left untouched: {error.filename}")
    except PrepareError as error:
        raise SystemExit(str(error))


if __name__ == "__main__":
    main()
