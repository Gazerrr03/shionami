"""One offline synthesizer per language. The main thread owns the model."""
import base64
import contextlib
import json
import os
import queue
import sys
import threading
from pathlib import Path

os.environ["HF_HUB_OFFLINE"] = "1"
os.environ.setdefault("TQDM_DISABLE", "1")
os.environ.setdefault("TOKENIZERS_PARALLELISM", "false")

import numpy as np

# Qwen produces 12.5 codec frames/sec. Return four frames at a time.
CHUNK_SECONDS = 0.32


def prepare_reference(model, audio, mx):
    """Use one local speaker for this worker. Never store generated speech."""
    # mlx-audio 0.6.10 caches reference codes but still runs the full speaker
    # encoder on each phrase. Keep the original speaker vector, including
    # when the waveform used as acoustic context has a longer pause.
    extract = model.extract_speaker_embedding
    speaker = extract(audio)
    mx.eval(speaker)

    # A clip that ends on speech makes the model generate a long silence
    # before continuing. Supply that pause in the reference context only.
    # Don't keep extending references that already end with a pause.
    rate = model.sample_rate
    gap = round(0.72 * rate)
    tail = np.asarray(audio[-gap:]).reshape(-1)
    voiced = np.flatnonzero(np.abs(tail) > 0.01)
    if voiced.size:
        extra = gap - (len(tail) - 1 - int(voiced[-1]))
        # Keep the tokenizer aligned to whole 80 ms frames.
        frame = round(rate / 12.5)
        extra = ((extra + frame - 1) // frame) * frame
        if extra:
            audio = mx.concatenate([audio, mx.zeros((extra,), dtype=audio.dtype)])
            mx.eval(audio)

    def speaker_for_reference(value, sr=24000):
        return speaker if value is audio and sr == rate else extract(value, sr)

    model.extract_speaker_embedding = speaker_for_reference
    return audio


def load_chinese(model_path, warm, audio_path, meta_path):
    import mlx.core as mx
    from mlx_audio.tts.utils import load_model
    from mlx_audio.utils import load_audio

    meta = json.loads(Path(meta_path).read_text(encoding="utf-8"))
    ref_text = meta["ref_text"].strip()
    if not ref_text:
        raise ValueError("voice-ref.json requires ref_text")
    seed = int(meta.get("seed", 27))
    # An interrupted stream can skip mlx-audio's final cache cleanup.
    # Bound reusable buffers from startup while keeping the model warm.
    mx.set_cache_limit(64 * 1024**2)
    model = load_model(model_path)
    reference = load_audio(audio_path, sample_rate=model.sample_rate)
    reference = prepare_reference(model, reference, mx)

    def synthesize(text, stream, cancelled):
        mx.random.seed(seed)
        chunks = []
        rate = model.sample_rate
        # Keep a short lead-in for soft consonants, even across packet
        # boundaries. Once speech starts, leave all pauses untouched.
        lead = np.empty(0, dtype=np.float32)
        for result in model.generate(
            text=text,
            ref_audio=reference,
            ref_text=ref_text,
            lang_code="chinese",
            stream=stream,
            streaming_interval=CHUNK_SECONDS,
            verbose=False,
        ):
            if cancelled.is_set():
                return
            audio = np.asarray(result.audio, dtype=np.float32).reshape(-1)
            rate = int(result.sample_rate)
            if lead is not None:
                audio = np.concatenate((lead, audio))
                onset = np.flatnonzero(np.abs(audio) > 0.001)
                padding = int(rate * 0.08)
                if not onset.size:
                    lead = audio[-padding:].copy()
                    continue
                audio = audio[max(0, int(onset[0]) - padding):]
                lead = None
            if audio.size:
                if stream:
                    yield rate, audio
                else:
                    chunks.append(audio)
        if not stream and chunks:
            yield rate, np.concatenate(chunks)

    if warm:
        # Precompute the reference codes and initialize the streaming decoder
        # while the room is loading. No player text enters this warm-up.
        mx.random.seed(seed)
        for _ in model.generate(
            text="好。", ref_audio=reference, ref_text=ref_text, lang_code="chinese",
            stream=True, streaming_interval=CHUNK_SECONDS, max_tokens=4, verbose=False,
        ):
            pass
    return synthesize


def load_japanese(model_path, audio_path, meta_path):
    from japanese import load

    speak = load(model_path, audio_path, meta_path)

    def synthesize(text, stream, cancelled):
        if not cancelled.is_set():
            yield speak(text)

    return synthesize


def requests():
    # Reading stdin inside the generation loop would delay cancellation
    # until the entire previous sentence had already been synthesized.
    inbox = queue.SimpleQueue()
    active = {}
    lock = threading.Lock()

    def read():
        try:
            for raw in sys.stdin:
                if not raw.strip():
                    continue
                msg = json.loads(raw)
                with lock:
                    if "cancel" in msg:
                        event = active.get(msg["cancel"])
                        if event:
                            event.set()
                    else:
                        event = active[msg["id"]] = threading.Event()
                        inbox.put((msg, event))
        finally:
            inbox.put(None)

    threading.Thread(target=read, daemon=True).start()
    while (job := inbox.get()) is not None:
        yield job
        with lock:
            active.pop(job[0]["id"], None)


def send(payload):
    print(json.dumps(payload), file=sys.__stdout__, flush=True)


def main():
    language, model_path, audio_path, meta_path = sys.argv[1:5]
    synthesize = (
        load_japanese(model_path, audio_path, meta_path) if language == "ja"
        else load_chinese(model_path, "--warm" in sys.argv, audio_path, meta_path)
    )
    send({"ready": True})
    for req, cancelled in requests():
        req_id = req["id"]
        stream = bool(req.get("stream"))
        try:
            sent = False
            if not cancelled.is_set():
                for rate, samples in synthesize(req["text"], stream, cancelled):
                    if cancelled.is_set():
                        break
                    audio = np.asarray(samples, dtype=np.float32).reshape(-1)
                    if not audio.size or not np.isfinite(audio).all():
                        raise ValueError("invalid audio")
                    send({"id": req_id, "sampleRate": int(rate),
                          "pcm": base64.b64encode(audio.tobytes()).decode("ascii")})
                    sent = True
            if not sent and not cancelled.is_set():
                raise ValueError("no audio generated")
            if stream or cancelled.is_set():
                send({"id": req_id, "done": True})
        except Exception as exc:
            send({"id": req_id, "error": str(exc)})


if __name__ == "__main__":
    with contextlib.redirect_stdout(sys.stderr):
        main()
