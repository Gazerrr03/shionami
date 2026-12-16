"""Seed an editable Blender copy from the reviewed study without replacing user work."""
import argparse
from hashlib import sha256
from pathlib import Path
import json
from shutil import copyfileobj

ROOT = Path(__file__).resolve().parents[1]


def prepare(base):
    info = json.loads((ROOT / "character.json").read_text(encoding="utf-8"))
    ref = info[base]
    source = ROOT / ref["path"]
    if source.resolve() != source or ROOT not in source.parents:
        raise ValueError("Unexpected source path")
    if sha256(source.read_bytes()).hexdigest() != ref["sha256"]:
        raise ValueError("Source changed. Review the new baseline before creating a working copy.")
    directory = ROOT / "working"
    if directory.is_symlink():
        raise ValueError("Redirected working directory")
    directory.mkdir(exist_ok=True)
    target = directory / ("Silver.blend" if base == "study" else "Silver-Costume.blend")
    with source.open("rb") as original, target.open("xb") as copy:
        copyfileobj(original, copy)
    print(target)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--costume", action="store_true", help="Start from the clothed master")
    try:
        prepare("master" if parser.parse_args().costume else "study")
    except FileExistsError as error:
        raise SystemExit(f"Already exists, left untouched: {error.filename}")
