"""Voice-over for the demo video: Kokoro TTS per sentence, joined per scene, then Whisper word
timings for the caption cards and an ASR check that every word was spoken.

    <venv>/python tools/narrate.py            # writes public/vo/S1.wav .. S7.wav and public/vo/timing.json

Runs on the Kokoro (kokoro-onnx, CPU) and faster-whisper toolchain set up for localnet-lite-video;
override with KOKORO_DIR / WHISPER_DIR. Message text never goes through here: only the script.
"""

from __future__ import annotations

import gc
import json
import os
import re
import subprocess
import tempfile
from pathlib import Path

import numpy as np
import soundfile as sf

ROOT = Path(__file__).resolve().parents[1]
TOOLS = Path(os.environ.get("VIDEO_TOOLS", r"C:\Users\User\code\localnet-lite-video\.tools"))
KOKORO_DIR = Path(os.environ.get("KOKORO_DIR", TOOLS / "kokoro"))
WHISPER_DIR = Path(os.environ.get("WHISPER_DIR", TOOLS / "whisper"))
OUT = ROOT / "public" / "vo"
SR = 24000
TARGET_LUFS = -16.0  # per scene, linear gain only; the final mix is normalised to -14 LUFS


def trim(audio: np.ndarray, thresh: float = 0.004) -> np.ndarray:
    idx = np.flatnonzero(np.abs(audio) > thresh)
    if idx.size == 0:
        return audio
    pad = int(0.05 * SR)
    return audio[max(0, idx[0] - pad): min(len(audio), idx[-1] + pad)]


def loudness(path: Path) -> float:
    p = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", str(path), "-af", "loudnorm=print_format=json",
                        "-f", "null", "-"], capture_output=True, text=True, check=True)
    return float(json.loads(re.findall(r"\{[^{}]*\}", p.stderr)[-1])["input_i"])


def load16k(path: Path) -> np.ndarray:
    """Mono 16 kHz float audio for Whisper (decoded by ffmpeg, not PyAV)."""
    raw = subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-i", str(path), "-f", "f32le", "-ac", "1",
                          "-ar", "16000", "pipe:"], capture_output=True, check=True).stdout
    return np.frombuffer(raw, dtype=np.float32)


def words(s: str) -> list[str]:
    return re.findall(r"[a-z0-9']+", s.lower().replace("’", "'"))


def main() -> None:
    script = json.loads((ROOT / "script.json").read_text(encoding="utf-8"))
    OUT.mkdir(parents=True, exist_ok=True)

    from kokoro_onnx import Kokoro
    k = Kokoro(str(KOKORO_DIR / "kokoro-v1.0.onnx"), str(KOKORO_DIR / "voices-v1.0.bin"))
    timing: dict = {"voice": script["voice"], "speed": script["speed"], "scenes": []}
    for scene in script["scenes"]:
        parts, sentences, t = [], [], 0.0
        for s in scene["sentences"]:
            text = s["text"].replace(" | ", " ")
            audio, sr = k.create(s.get("say", text), voice=script["voice"], speed=script["speed"], lang="en-us")
            assert sr == SR
            audio = trim(np.asarray(audio, dtype=np.float32))
            dur = len(audio) / SR
            sentences.append({"text": s["text"], "start": round(t, 3), "end": round(t + dur, 3)})
            gap = s["gapAfter"] / script["speed"]  # pauses tighten with the voice
            parts += [audio, np.zeros(int(gap * SR), dtype=np.float32)]
            t += dur + gap
        joined = np.concatenate(parts)
        path = OUT / f"{scene['id']}.wav"
        with tempfile.TemporaryDirectory() as td:
            raw = Path(td) / "raw.wav"
            sf.write(raw, joined, SR, subtype="FLOAT")
            gain_db = TARGET_LUFS - loudness(raw)
        sf.write(path, np.clip(joined * 10 ** (gain_db / 20), -0.99, 0.99), SR, subtype="PCM_16")
        timing["scenes"].append({"id": scene["id"], "duration": round(len(joined) / SR, 3), "sentences": sentences,
                                 "cards": scene.get("cards")})
        print(scene["id"], round(len(joined) / SR, 2), "s")
    del k
    gc.collect()

    # Whisper word timings: caption card splits inside a sentence (" | "), and the ASR check.
    from faster_whisper import WhisperModel
    model = WhisperModel("small.en", device="cpu", compute_type="int8", download_root=str(WHISPER_DIR))
    for sc in timing["scenes"]:
        segs, _ = model.transcribe(load16k(OUT / f"{sc['id']}.wav"), word_timestamps=True, beam_size=5)
        ws = [{"w": w.word.strip(), "start": w.start, "end": w.end} for seg in segs for w in seg.words]
        sc["asr"] = " ".join(w["w"] for w in ws)
        sc["words"] = [{"w": w["w"], "start": round(w["start"], 3), "end": round(w["end"], 3)} for w in ws]
        cards = []
        if sc["cards"]:
            # Whole-sentence cards: card i spans the sentences whose words it contains, in order.
            i = 0
            for card in sc["cards"]:
                n, first = len(words(card)), None
                taken = 0
                while taken < n and i < len(sc["sentences"]):
                    s = sc["sentences"][i]
                    first = s if first is None else first
                    taken += len(words(s["text"]))
                    last = s
                    i += 1
                cards.append({"text": card, "start": first["start"], "end": last["end"]})
        else:
            for s in sc["sentences"]:
                pieces = [p.strip() for p in s["text"].split("|")]
                if len(pieces) == 1:
                    cards.append({"text": pieces[0], "start": s["start"], "end": s["end"]})
                    continue
                inside = [w for w in ws if w["start"] >= s["start"] - 0.15 and w["end"] <= s["end"] + 0.15]
                k1 = len(words(pieces[0]))
                split = (inside[k1 - 1]["end"] + inside[k1]["start"]) / 2 if len(inside) > k1 else \
                    s["start"] + (s["end"] - s["start"]) * len(pieces[0]) / (len(pieces[0]) + len(pieces[1]))
                cards.append({"text": pieces[0], "start": s["start"], "end": round(split, 3)})
                cards.append({"text": pieces[1], "start": round(split, 3), "end": s["end"]})
        sc["cards"] = cards
        print(sc["id"], "ASR:", sc["asr"])
    (OUT / "timing.json").write_text(json.dumps(timing, indent=1), encoding="utf-8")
    print("total speech+gaps:", round(sum(s["duration"] for s in timing["scenes"]), 2), "s")


if __name__ == "__main__":
    main()
