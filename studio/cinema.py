"""Reopen the packed film. Render a whole sequence, single frames, or just the audio mix."""

import hashlib
import json
import os
import sys
from pathlib import Path

import bpy

here = Path(__file__).resolve().parent
sys.path.insert(0, str(here))
from photograms import selected_frames

args = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
recital = "window" in args
prints = "prints" in args
frames = here.parent / ".work" / ("cinema-window" if recital else "cinema")
frames.mkdir(exist_ok=True, parents=True)
packed = here / ("Window.blend" if recital else "Evening.blend")
bpy.ops.wm.open_mainfile(filepath=str(packed))
s = bpy.context.scene
assert s.frame_start == 1 and s.render.fps == 24
for sound in bpy.data.sounds:
    if not sound.packed_file:
        raise RuntimeError("Unpacked sound: " + sound.name)
for im in bpy.data.images:
    if im.source == "FILE" and not im.packed_file:
        raise RuntimeError("Unpacked image: " + im.name)
for m in sorted(s.timeline_markers, key=lambda m: m.frame):
    if m.camera:
        s.frame_set(m.frame)
        print("Shot", m.frame, m.camera.name, flush=True)
        assert s.camera == m.camera

wanted = [int(f) for f in args if f.isdecimal()]
manifest = frames / "current.json"
animation = "render" in args and not wanted and not prints
resume = animation and "again" not in args
old = json.loads(manifest.read_text()) if resume and manifest.exists() else {}
height = int(os.getenv("HEIGHT", old.get("height", 1080)))
samples = int(os.getenv("SAMPLES", old.get("samples", 48 if prints else 32)))
if height not in (720, 1080) or not 1 <= samples <= 4096:
    raise ValueError("Expected HEIGHT=720 or 1080 and SAMPLES between 1 and 4096")
if animation:
    # A different set, performance or render recipe gets a separate sequence.
    # The packed .blend is the only input, including for the audio.
    recipe = dict(
        blender=bpy.app.version_string,
        scene=hashlib.sha256(packed.read_bytes()).hexdigest(),
        height=height,
        width=height * 16 // 9,
        samples=samples,
        fps=s.render.fps,
        count=s.frame_end,
    )
    identity = hashlib.sha256(json.dumps(recipe, sort_keys=True).encode()).hexdigest()[:16]
    if old and old.get("folder") != identity:
        raise RuntimeError(
            "The film or settings have changed. Start a new sequence with 'npm run studio -- movie'."
        )
    frames = frames / identity
    frames.mkdir(exist_ok=True)
    scratch = manifest.with_suffix(".part")
    scratch.write_text(json.dumps({**recipe, "folder": identity}, indent=2) + "\n")
    scratch.replace(manifest)
    if resume:
        for f in range(1, s.frame_end + 1):
            frame = frames / f"{f:04d}.jpg"
            if frame.exists() and not frame.read_bytes().endswith(b"\xff\xd9"):
                frame.replace(frame.with_suffix(".partial"))
    print("Sequence", identity, height, "p", samples, "samples", flush=True)
if "mix" in args:
    # Read packed PCM at the original sample rate. Centre mono speech while
    # retaining the left and right breakers from the stereo ambience strip.
    import wave
    from io import BytesIO

    import numpy as np

    rate = 48000
    total = round(s.frame_end * rate / s.render.fps)
    output = np.zeros((total, 2))
    for strip in s.sequence_editor.strips:
        with wave.open(BytesIO(strip.sound.packed_file.data)) as raw:
            channels = raw.getnchannels()
            assert raw.getsampwidth() == 2 and channels in (1, 2)
            pcm = np.frombuffer(raw.readframes(raw.getnframes()), dtype="<i2").reshape(-1, channels) / 32768.0
            length = round(len(pcm) * rate / raw.getframerate())
            start = round((strip.content_start - 1) * rate / s.render.fps)
            where = np.arange(length) * (raw.getframerate() / rate)
            frames_in = np.arange(len(pcm))
            mix = np.stack([np.interp(where, frames_in, channel) for channel in pcm.T], axis=1)
            if not strip.mute:
                output[start : start + length] += mix[: total - start] * strip.volume
    peak = np.max(np.abs(output))
    assert peak > 0.0001
    with wave.open(str(frames / "audio.wav"), "wb") as dst:
        dst.setnchannels(2)
        dst.setsampwidth(2)
        dst.setframerate(rate)
        dst.writeframes((output * min(29500 / peak, 51000)).astype("<i2").tobytes())
    print(len(bpy.data.sounds), "packed audio clips", flush=True)
if "render" in args or prints:
    if sys.platform == "darwin" and not os.getenv("CPU_ONLY"):
        prefs = bpy.context.preferences.addons["cycles"].preferences
        prefs.compute_device_type = "METAL"
        prefs.refresh_devices()
        for d in prefs.devices:
            d.use = d.type == "METAL"
        s.cycles.device = "GPU" if any(d.use for d in prefs.devices) else "CPU"
    else:
        s.cycles.device = "CPU"
    print("Rendering on", s.cycles.device, flush=True)
    s.render.use_persistent_data = True
    s.render.use_sequencer = False
    s.render.resolution_x = height * 16 // 9
    s.render.resolution_y = height
    s.render.resolution_percentage = 100
    s.render.use_overwrite = "again" in args or not animation
    s.render.use_placeholder = False
    s.render.image_settings.file_format = "JPEG"
    s.render.image_settings.quality = 98
    s.render.image_settings.color_mode = "RGB"
    s.cycles.samples = samples
    s.cycles.max_bounces = 4
    s.cycles.use_animated_seed = False
    s.cycles.use_denoising = True
    s.render.filepath = str(frames) + "/"
    if prints:
        output = here.parent / "output/renders"
        output.mkdir(exist_ok=True, parents=True)
        selected = selected_frames(s, recital)
        # The seventh Window still is itself called "evening". Only the
        # first argument after prints can select the source film.
        names = args[args.index("prints") + 1 :]
        if names[:1] in (["window"], ["evening"]):
            names = names[1:]
        labels = set(names) - {"all"}
        unknown = labels - {tag for _, tag in selected}
        if unknown:
            raise ValueError("Unknown stills for " + packed.name + ": " + ", ".join(sorted(unknown)))
        s.render.image_settings.file_format = "PNG"
        for f, tag in selected:
            if labels and tag not in labels:
                continue
            s.frame_set(f)
            s.render.filepath = str(output / (tag + ".png"))
            print("Still", f, tag, s.camera.name, flush=True)
            bpy.ops.render.render(write_still=True)
    elif wanted:
        proof = frames / "proofs"
        proof.mkdir(exist_ok=True, parents=True)
        for f in wanted:
            s.frame_set(f)
            s.render.filepath = str(proof / f"{f:04d}.jpg")
            print("Frame", f, s.camera.name, flush=True)
            bpy.ops.render.render(write_still=True)
    else:
        start = max(1, int(os.getenv("FROM_FRAME", 1)))
        end = min(s.frame_end, int(os.getenv("TO_FRAME", s.frame_end)))
        if start > end:
            raise ValueError("The requested frame range is outside the take")
        s.frame_end, s.frame_start = end, start
        bpy.ops.render.render(animation=True)
