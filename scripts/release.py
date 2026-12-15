"""Build one reproducible distribution from reviewed source and explicit assets."""

import argparse
import json
import os
import subprocess
from hashlib import sha256
from pathlib import Path
from shutil import copyfileobj
from tempfile import NamedTemporaryFile
from zipfile import ZIP_DEFLATED, ZIP_STORED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parents[1]
NAMES = {"player": "Shionami", "studio": "Shionami-Studio", "showcase": "Shionami-Showcase"}
STORED = {".png", ".webp", ".mp4", ".mp3", ".glb", ".blend"}
PLAYER = """
README.md project.json assets/mates/whale-01/mate.json package.json package-lock.json tsconfig.json vite.config.mjs index.html
.gitignore .env.example 启动潮间.command 启动Mate控制台.command 连接Quest.command 打开VR组件库.command
public/credits.txt public/vr-glass.json public/manifest.webmanifest public/mark.svg
public/mark-192.png public/mark-512.png public/pcm.js
public/audio/guitar.mp3 public/audio/record.mp3
public/models/quest3/ReActIdle-LICENSE.txt
scripts/check-voice.mjs scripts/check-content.mjs scripts/release.py scripts/setup-models.sh scripts/quest.mjs scripts/prepare-lines.mjs scripts/film.mjs
src/main.ts server/start.mjs server/api.mjs server/voices.mjs server/tts-worker.py server/japanese.py
mate-console/index.html mate-console/app.mjs mate-console/style.css studio/ui/build.mjs studio/ui/index.html
tests/browser/vr-ui.mjs tests/browser/server.mjs tests/browser/watch.mjs tests/browser/xr.mjs
docs/对话与行为.md docs/设备与验收.md docs/资源与交付.md docs/architecture/README.md docs/architecture/plan.md docs/architecture/content.md
"""
STUDIO = """
AGENTS.md
studio/quest3/home/Kagurazaka.blend studio/art/komorebi.png studio/art/hoshizora.png studio/art/sleeves.png
tests/audio/arrival.wav tests/audio/README.md .agents/skills/character-workshop/SKILL.md
scripts/pack.mjs
"""
SHOWCASE = """
output/导览.html public/mark.svg public/credits.txt public/audio/record.mp3 public/audio/guitar.mp3
docs/quest3/references/kagurazaka-overview.jpg docs/quest3/references/kagurazaka-kitchen.png
docs/quest3/references/kagurazaka-living.png
output/showcase/Duet.mp4 output/showcase/Evening.mp4 output/showcase/Shionami.mp4
output/showcase/Stereo.mp4 output/showcase/Call.mp4 output/showcase/Recital.mp4 output/showcase/Walk.mp4
"""
# Source files may grow with the project. Never recursively collect recordings,
# generated previews, hidden folders, weights or arbitrary files from public/.
CODE = {".mjs", ".ts", ".css", ".glsl", ".vert", ".frag", ".py", ".html", ".sh", ".md", ".cmd"}
APP = ("src/", "server/", "mate-console/", "studio/ui/", "windows/", "docs/architecture/")
TOOLS = ("scripts/", "tests/", "studio/", "docs/", ".agents/skills/character-workshop/")


def source_files(target, tracked):
    if target == "showcase":
        return set(SHOWCASE.split())
    paths = set(PLAYER.split())
    if target == "studio":
        paths.update(STUDIO.split())
    for name in tracked:
        path = Path(name)
        if any(part.startswith(".") for part in path.parts if part != ".agents"):
            continue
        if name.startswith(APP) and (path.suffix in CODE | {".svg"} or name.startswith("src/") and path.suffix == ".json"):
            paths.add(name)
        if target == "studio" and name.startswith(TOOLS) and path.suffix in CODE | {".json", ".jsonl", ".yaml"}:
            paths.add(name)
    return paths


def problems(root, names, tracked):
    errors = []
    for name in sorted(names):
        path = root / name
        if name not in tracked:
            errors.append({"file": name, "reason": "untracked"})
        elif path.resolve() != path or not path.is_file() or not path.stat().st_size:
            errors.append({"file": name, "reason": "missing-empty-or-redirected"})
    return errors


def write_package(root, target, paths):
    folder = root / "output"
    if folder.is_symlink():
        raise ValueError("拒绝向重定向的 output 写入")
    folder.mkdir(exist_ok=True)
    archive = folder / (NAMES[target] + ".zip")
    with NamedTemporaryFile(dir=folder, delete=False) as tmp:
        pending = Path(tmp.name)
    try:
        with ZipFile(pending, "w") as package:
            for name in sorted(paths):
                src = root / name
                info = ZipInfo("Shionami/" + name)
                info.create_system = 3
                mode = 0o755 if src.suffix in {".command", ".sh"} else 0o644
                info.external_attr = (0o100000 | mode) << 16
                info.compress_type = ZIP_STORED if src.suffix in STORED else ZIP_DEFLATED
                with src.open("rb") as stream, package.open(info, "w") as dest:
                    copyfileobj(stream, dest, 1024 * 1024)
        with ZipFile(pending) as package:
            bad = package.testzip()
            if bad:
                raise ValueError(f"Damaged entry: {bad}")
        checksum = sha256()
        with pending.open("rb") as stream:
            for piece in iter(lambda: stream.read(1024 * 1024), b""):
                checksum.update(piece)
        os.replace(pending, archive)
        with NamedTemporaryFile("w", dir=folder, delete=False) as checksum_file:
            pending = Path(checksum_file.name)
            checksum_file.write(f"{checksum.hexdigest()}  {archive.name}\n")
        os.replace(pending, archive.with_suffix(".zip.sha256"))
        return archive.name
    finally:
        pending.unlink(missing_ok=True)


def main():
    parser = argparse.ArgumentParser(description="从 Git 工作区构建游戏、制作或离线展示包")
    parser.add_argument("--target", choices=NAMES, default="player")
    parser.add_argument("--check", action="store_true", help="只检查，不生成 ZIP")
    parser.add_argument("--json", action="store_true")
    parser.add_argument("--require-voice", choices=("zh", "ja"), help="检查当前设备上所有住户的对应声音依赖")
    args = parser.parse_args()
    if args.require_voice and (not args.check or args.target == "showcase"):
        parser.error("--require-voice 仅用于游戏或制作环境的本机检查")
    tracked = set(subprocess.check_output(["git", "ls-files", "-z"], cwd=ROOT).decode().split("\0"))
    paths = source_files(args.target, tracked)
    report = {"target": args.target, "files": len(paths), "errors": problems(ROOT, paths, tracked)}
    if not report["errors"] and args.target != "showcase":
        check = subprocess.run(["node", "--env-file-if-exists=.env", "scripts/check-content.mjs"], cwd=ROOT, capture_output=True, text=True)
        if check.stdout:
            report.update(json.loads(check.stdout))
        if check.returncode and not report["errors"]:
            report["errors"].append({"reason": "content-check-failed", "detail": check.stderr.strip()})
        assets = report.pop("projectFiles", [])
        paths.update(assets)
        report["files"] = len(paths)
        report["errors"].extend(problems(ROOT, assets, tracked))
        if args.require_voice:
            for mate in {v["mateId"] for v in report.get("localVoices", [])}:
                if not any(v["language"] == args.require_voice and v["mateId"] == mate and v["ready"]
                           for v in report["localVoices"]):
                    report["errors"].append({"reason": "voice-not-ready", "mateId": mate, "language": args.require_voice})
    if not report["errors"] and not args.check:
        report["archive"] = write_package(ROOT, args.target, paths)
    print(json.dumps(report, ensure_ascii=False, indent=None if args.json else 2))
    return 1 if report["errors"] else 0


if __name__ == "__main__":
    raise SystemExit(main())
