"""Reproducible source, studio and demonstration package. No state or model weights."""

import os
from hashlib import sha256
from pathlib import Path
from shutil import copyfileobj
from zipfile import ZIP_DEFLATED, ZIP_STORED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parents[1]
ZIP = ROOT / "output/Shionami.zip"
STORED = {".png", ".webp", ".mp4", ".mp3", ".zip", ".blend"}
BASE = """
README.md package.json package-lock.json tsconfig.json vite.config.mjs index.html
.gitignore .env.example 启动潮间.command 启动Mate控制台.command 连接Quest.command public/credits.txt
打开VR组件库.command public/vr-glass.json src/ui/README.md
public/models/quest3/kagurazaka.glb public/models/quest3/deepseek.glb public/models/quest3/ReActIdle-LICENSE.txt
tests/audio/arrival.wav tests/audio/README.md
tests/fixtures/performance-contexts.mjs
docs/performance-eval/README.md docs/performance-eval/run.jsonl docs/performance-eval/rehearsal.jsonl
docs/performance-eval/pilot.jsonl docs/performance-eval/ballot/blind.md docs/performance-eval/ballot/key.jsonl
studio/quest3/deepseek/expressions/remembered.json studio/quest3/deepseek/expressions/README.md
studio/quest3/deepseek/expressions/author.mjs studio/quest3/deepseek/expressions/preview.mjs
studio/quest3/deepseek/expressions/render.py studio/quest3/deepseek/expressions/SKILL.md
studio/quest3/deepseek/expressions/library.mjs studio/quest3/deepseek/expressions/plates.mjs studio/quest3/deepseek/expressions/LIBRARY.md
studio/DeepSeek.blend studio/DeepSeek-Rig.blend studio/Shionami.blend studio/Evening.blend studio/Window.blend
studio/art/komorebi.png studio/art/hoshizora.png studio/art/sleeves.png
output/导览.html output/rex/DeepSeek.zip output/playwright/results.json output/showcase/Duet.mp4
output/showcase/Evening.mp4 output/showcase/Shionami.mp4 output/showcase/Stereo.mp4 output/showcase/Call.mp4
output/showcase/Recital.mp4 output/showcase/Walk.mp4
docs/Mate架构图.html docs/Mate控制台.html docs/Mate生活预演.html
"""
# Keep the public studies separate from private inputs and generated auditions.
STUDIES = {
    "studio/quest3/deepseek/assembly": """
        README.md assemble.py build.sh check.py preview.py timing.mjs verify.mjs
    """,
    "studio/quest3/deepseek/hair": """
        README.md bake.mjs build.sh check.py contact.mjs review.mjs shots.ts
        strands.py studies.json verify.mjs
    """,
    "docs/quest3/whale-maid-tripo": """
        README.md index.html prompts.md reference/hair-front-plain-v2.png reference/shy-beats.png
        expressions/angry.png expressions/blink.png expressions/happy.png expressions/relaxed.png
        expressions/sad.png expressions/shy.png expressions/surprised.png
        rig/README.md rig/DeepSeek-baked.glb rig/DeepSeek-live.glb rig/DeepSeek-motion.mp4 rig/DeepSeek-study.blend
        rig/measurements.json rig/source/blender.py rig/source/head.mjs rig/source/motion.mjs
        tripo/01-head/front.png tripo/01-head/left.png
        tripo/02-hair/back.png tripo/02-hair/front.png tripo/02-hair/left.png tripo/02-hair/right.png
        tripo/03-body/back.png tripo/03-body/front.png tripo/03-body/left.png tripo/03-body/right.png
        tripo/04-tail/front.png tripo/04-tail/left.png
    """,
    "output/qa/quest3-tts-20261214": """
        README.md measurements.json probe/README.md probe/android.patch probe/audio.h
        probe/awake.txt probe/check-cosy.cpp probe/contrast.txt probe/core.txt probe/cpu.patch
        probe/live.cpp probe/onlycache.txt probe/playback.txt probe/probe.cpp probe/targets.cmake probe/vk.txt
    """,
}
# Use shallow globs in source folders only. The application data directory,
# private test fixtures, certificates, browser profiles and logs have no match.
GLOBS = """
studio/ui/*.html studio/ui/*.mjs
mate-console/*.html mate-console/*.css mate-console/*.mjs mate-console/*.svg
docs/*.md public/*.js public/*.svg public/*.png public/*.webmanifest
public/art/*.webp public/audio/*.mp3 public/models/*.glb
src/*.ts src/*/*.ts src/*/*.mjs src/*/*.json src/*/*.css src/*/*.glsl src/*/*.vert src/*/*.frag
server/*.mjs server/*.py studio/*.py scripts/*.py scripts/*.mjs scripts/*.sh scripts/rex/*.mjs
tests/*.mjs tests/browser/*.mjs tests/browser/*.html tests/rex/*.mjs tests/rex/*.py
output/rex/DeepSeek/*.vrm output/rex/DeepSeek/*.vrma output/rex/DeepSeek/*.glb output/rex/DeepSeek/avatar.json
output/qa/*.json output/qa/quality/*.json output/qa/quality/*.png
"""
STILLS = """
street room studio records porch stairs dining song tide door entry tray bread furin loaf strings whale
full portrait threequarter profile blink
opening listen smile tea sip together balcony turn rig-idle rig-wave rig-pat rig-listen
prelude pluck neck look rehearsal curtain evening lacquer cadence answer echo
"""
EVIDENCE = """
desktop-wave desktop-bay desktop-steps desktop-held mobile-portrait mobile-memory
phone-held xr-hand xr-stereo xr-aim xr-held xr-activities xr-treasure xr-land
hearing-pause heard-first-pause together water-tap attention-guitar postcard-quote vinyl-disc
arrival-pause desktop-star phone-meteor xr-star xr-listener xr-reply phone-return
xr-upright xr-tilt-right xr-tilt-left story-look story-bell phone-story xr-story-menu xr-story
call-invitation call-guitar call-record call-cup call-plush call-bell call-bike call-plush-night call-bike-answer
call-guitar-wide call-record-wide call-cup-wide call-plush-wide call-bell-wide call-bike-wide
call-light-bell call-light-bike call-light-plush stair-opening
phone-five phone-glass floor xr-curious
xr-touch xr-hands-open xr-hands-curl xr-hands-pinch xr-hands-contact xr-hands-lost xr-hands-menu
xr-move-menu xr-move-locked xr-move-moving xr-move-rest
recital-desktop-answer recital-desktop-invite recital-desktop recital-phone-night recital-phone-stand
recital-phone-wide recital-phone recital-phone-listen recital-xr-menu recital-xr-seated recital-xr-stop recital-xr
walk-desktop-answer walk-desktop-bay walk-desktop-entry walk-desktop-invite walk-desktop-pace
walk-desktop-passage walk-desktop-path walk-desktop-shore walk-desktop-stairs walk-desktop-start
walk-desktop-wait walk-desktop-pause walk-phone-pause walk-phone-bay walk-phone-entry
walk-phone-passage walk-phone-path walk-phone-shore walk-phone-stairs walk-phone-start
walk-reduced-invite walk-reduced-shore walk-reduced-start walk-xr-cue walk-xr-menu walk-xr-shore
walk-xr-stairs walk-xr-start walk-desktop-listen walk-phone-listen
webkit-hello webkit-deck rex0 tour-wide-0 tour-hand-1
"""


def files():
    paths = {ROOT / name for name in BASE.split()}
    for folder, names in STUDIES.items():
        paths.update(ROOT / folder / name for name in names.split())
    # This standalone Blender film is not used by the offline tour.
    film = ROOT / "output/showcase/Window.mp4"
    if film.exists() or film.is_symlink():
        paths.add(film)
    paths.update(ROOT / "output/renders" / f"{name}.png" for name in STILLS.split())
    paths.update(ROOT / "output/playwright" / f"{name}.png" for name in EVIDENCE.split())
    for mask in GLOBS.split():
        paths.update(ROOT.glob(mask))
    for path in sorted(paths):
        name = path.relative_to(ROOT)
        if path.resolve() != path or not path.is_file() or path.stat().st_size < 1:
            raise ValueError(f"Missing, empty or redirected file: {name}")
        if name.as_posix() not in (".env.example", ".gitignore") and any(p.startswith(".") for p in name.parts):
            raise ValueError(f"Unexpected hidden file: {name}")
        yield path, "Shionami/" + name.as_posix()


def write_package():
    archive = ZIP.with_suffix(".zip.part")
    try:
        with ZipFile(archive, "w") as output:
            for src, name in files():
                info = ZipInfo(name)
                info.create_system = 3
                mode = 0o755 if src.suffix in {".command", ".sh"} else 0o644
                info.external_attr = (0o100000 | mode) << 16
                info.compress_type = ZIP_STORED if src.suffix in STORED else ZIP_DEFLATED
                with src.open("rb") as stream, output.open(info, "w") as dest:
                    copyfileobj(stream, dest, 1024 * 1024)
        with ZipFile(archive) as package:
            bad = package.testzip()
            if bad:
                raise ValueError(f"Damaged entry: {bad}")
            count = len(package.namelist())
        checksum = sha256()
        with archive.open("rb") as stream:
            for piece in iter(lambda: stream.read(1024 * 1024), b""):
                checksum.update(piece)
        os.replace(archive, ZIP)
        ZIP.with_suffix(".zip.sha256").write_text(f"{checksum.hexdigest()}  {ZIP.name}\n")
        print(f"{ZIP.name}   {count} files   {ZIP.stat().st_size / 2**20:.1f} MiB   {checksum.hexdigest()}")
    finally:
        archive.unlink(missing_ok=True)


if __name__ == "__main__":
    write_package()
