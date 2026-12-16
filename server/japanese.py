"""Offline Japanese inference with GPT-SoVITS v2 and a local reference."""
import json
import os
from pathlib import Path
import sys

os.environ["HF_HUB_OFFLINE"] = "1"
os.environ["TQDM_DISABLE"] = "1"
os.environ["TOKENIZERS_PARALLELISM"] = "false"

import soundfile as sf
from scipy.signal import resample_poly
import torch
from transformers import HubertModel

REFERENCE_TEXT = "ふふっ、今日はどんな一日だったの？ゆっくりお話ししようね。"


def phonemes(text):
    from text import cleaned_text_to_sequence
    from text.cleaner import clean_text

    sounds, _, _ = clean_text(text, "ja", "v2")
    return cleaned_text_to_sequence(sounds, "v2")


@torch.inference_mode()
def load(folder, audio_path=None, meta_path=None):
    torch.set_num_threads(4)
    root = Path(folder).resolve()
    src = root / "source"
    sys.path[:0] = [str(src / "GPT_SoVITS"), str(src)]
    from AR.models.t2s_model import Text2SemanticDecoder
    from module.models import SynthesizerTrn

    weights = root / "weights" / "gsv-v2final-pretrained"
    s1 = torch.load(
        weights / "s1bert25hz-5kh-longer-epoch=12-step=369668.ckpt",
        map_location="cpu", weights_only=True,
    )
    gpt = Text2SemanticDecoder(config=s1["config"], top_k=3).eval()
    gpt.load_state_dict({k.removeprefix("model."): v for k, v in s1["weight"].items()})
    del s1
    s2 = torch.load(weights / "s2G2333k.pth", map_location="cpu", weights_only=True)
    config = s2["config"]
    data = config["data"]
    rate = data["sampling_rate"]
    config["model"].update(version="v2", semantic_frame_rate="25hz")
    decoder = SynthesizerTrn(
        data["filter_length"] // 2 + 1,
        config["train"]["segment_size"] // data["hop_length"],
        n_speakers=data["n_speakers"],
        **config["model"],
    ).eval()
    decoder.load_state_dict(s2["weight"])
    del s2

    # The reference never changes per turn. Keep just its features in RAM.
    ref, sr = sf.read(audio_path or root.parent / "voice-D.wav", dtype="float32")
    if ref.ndim != 1 or not 3 <= len(ref) / sr <= 10:
        raise ValueError("expected a 3–10 second mono reference")
    wav = torch.from_numpy(resample_poly(ref, rate, sr)).unsqueeze(0)
    # Same magnitude spectrum as v2, without loading the training mel frontend.
    n_fft, hop, win = data["filter_length"], data["hop_length"], data["win_length"]
    pad = (n_fft - hop) // 2
    frames = torch.stft(
        torch.nn.functional.pad(wav, (pad, pad), mode="reflect"),
        n_fft, hop, win, torch.hann_window(win), center=False, return_complex=True,
    )
    spec = (frames.abs().square() + 1e-8).sqrt()
    encoder = HubertModel.from_pretrained(
        root / "weights" / "chinese-hubert-base", local_files_only=True
    ).eval()
    wav16 = torch.from_numpy(resample_poly(ref, 16000, sr))
    padded = torch.nn.functional.pad(wav16, (0, int(rate * 0.3)))
    features = encoder(padded.unsqueeze(0)).last_hidden_state.transpose(1, 2)
    prompt = decoder.extract_latent(features)[0, 0].unsqueeze(0)
    ref_text = json.loads(Path(meta_path).read_text(encoding="utf-8"))["ref_text"].strip() if meta_path else REFERENCE_TEXT
    prefix = phonemes(ref_text)

    @torch.inference_mode()
    def speak(text, _instruct=None):
        torch.manual_seed(371)
        phones = phonemes(text)
        if not phones:
            raise ValueError("no Japanese speech")
        tokens = torch.tensor([prefix + phones])
        length = tokens.shape[-1]
        # GPT-SoVITS v2 uses zero Mandarin BERT features for Japanese.
        codes, count = gpt.infer_panel(
            tokens, torch.tensor([length]), prompt, torch.zeros(1, 1024, length),
            top_k=15, top_p=1.0, temperature=1.0, early_stop_num=50 * 18,
        )
        if count <= 0:
            raise ValueError("no predicted audio")
        audio = decoder.decode(
            codes[:, -count:].unsqueeze(0), torch.tensor([phones]), spec, speed=1.0
        )[0, 0]
        return rate, (audio / audio.abs().max().clamp_min(1)).numpy()

    return speak
