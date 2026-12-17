"""The Telegram clip for S5: trimmed to the bot conversation, status and app bars cropped, private details
blurred on every frame, the scroll through the evidence sped up (smooth ramp, max 2x).

    <venv>/python tools/telegram_edit.py [--sheet DIR]

Input: Telegram.mp4 (the user's screen recording, 576x1280, variable frame rate; never committed).
Output: public/footage/telegram.mp4 (576x1140, 30 fps) and src/data/telegram.json (segment map).

Private items are found on each frame by template matching (they move when the reply lands and
when the chat scrolls), so every blur box follows its item exactly. An item is blurred whenever any
part of it could be on screen; boxes are padded.
"""

from __future__ import annotations

import argparse
import json
import subprocess
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "Telegram.mp4"
OUT = ROOT / "public" / "footage" / "telegram.mp4"
W, H = 576, 1280
TOP = 140  # status bar and app bar are cropped off: the chat starts below the app bar (the bot name is shown beside the phone)
FPS = 30
START, END = 23.8, 35.0
# Source-time ranges and playback rate: 1x through the check and the reply, then a smooth ramp to
# 2x for the scroll through the evidence.
RAMP_FROM, RAMP_TO, FAST_END = 30.4, 31.0, 34.6

# Private items, as boxes on the reference frame (source px): x0, y0, x1, y1.
REF_T = 24.6
ITEMS = {
    # "Forwarded from" + the channel's avatar and name
    "fwd_name": (158, 270, 318, 308),
    # the forwarded receipt image: account holder's name, partial account number, session id
    "receipt": (160, 456, 556, 878),
    # the scam link in the forwarded text
    "fwd_link": (160, 946, 372, 982),
    # the quote header on the bot's message: the channel's name and the receipt thumbnail
    "quote_hdr": (30, 1064, 222, 1100),
    "quote_thumb": (30, 1064, 82, 1132),
}
PAD = 8
# A second reference after the reply lands, and the features used to measure the scroll offset:
# distinctive, non-private regions (x0, y0, x1, y1) on each reference frame.
REF2_T = 27.0
FEATURES_REF = [
    (186, 316, 540, 448),   # the quoted channel messages inside the forwarded bubble
    (166, 886, 560, 1040),  # the forwarded caption ("Congratulations ... testimonies")
    (30, 1100, 400, 1170),  # "Congratulations to you on your with..." / "Checking the link..."
]
FEATURES_REF2 = [
    (30, 300, 470, 430),    # "SUSPICIOUS / This message has warning signs..."
    (30, 455, 470, 580),    # "WARNING PATTERN ..."
    (30, 610, 560, 880),    # "What to do ..."
]
CHAT_TOP, CHAT_BOTTOM = 136, 1190  # below the app bar, above the message input bar
MAX_ERR = 0.30


def decode(t0: float, t1: float):
    """Frames t0..t1 at a constant 30 fps, one at a time (the whole clip would not fit in RAM)."""
    p = subprocess.Popen(
        ["ffmpeg", "-hide_banner", "-loglevel", "error", "-ss", f"{t0}", "-to", f"{t1}", "-i", str(SRC),
         "-vf", f"fps={FPS}", "-f", "rawvideo", "-pix_fmt", "rgb24", "pipe:"], stdout=subprocess.PIPE)
    size = W * H * 3
    while True:
        buf = p.stdout.read(size)
        if len(buf) < size:
            break
        yield np.frombuffer(buf, np.uint8).reshape(H, W, 3)
    p.wait()


def gray(f: np.ndarray) -> np.ndarray:
    return f.astype(np.float32).mean(axis=2)


def match(g: np.ndarray, tpl: np.ndarray, x0: int, ys: range) -> tuple[int, float]:
    """Best y (and normalised mean squared error) for tpl at column x0 over the given rows."""
    h, w = tpl.shape
    best, err = -1, 1e9
    t = tpl - tpl.mean()
    tn = (t * t).mean() + 1.0
    for y in ys:
        if y < 0 or y + h > H:
            continue
        p = g[y:y + h, x0:x0 + w]
        d = (p - p.mean()) - t
        e = (d * d).mean() / tn
        if e < err:
            best, err = y, e
    return best, err


def box_blur(a: np.ndarray, r: int) -> np.ndarray:
    for axis in (0, 1):
        c = np.cumsum(np.pad(a, [(r + 1, r) if i == axis else (0, 0) for i in range(3)], mode="edge"), axis=axis)
        a = (np.take(c, range(2 * r + 1, c.shape[axis]), axis=axis) - np.take(c, range(0, c.shape[axis] - 2 * r - 1), axis=axis)) / (2 * r + 1)
    return a


def blur_box(frame: np.ndarray, x0: int, y0: int, x1: int, y1: int) -> None:
    x0, y0, x1, y1 = max(0, x0 - PAD), max(0, y0 - PAD), min(W, x1 + PAD), min(H, y1 + PAD)
    if x1 <= x0 or y1 <= y0:
        return
    region = frame[y0:y1, x0:x1].astype(np.float32)
    b = region
    for _ in range(3):
        b = box_blur(b, 12)
    # Flatten towards the region's own mean colour too, so nothing is recoverable from the blur.
    b = 0.45 * b + 0.55 * region.reshape(-1, 3).mean(axis=0)
    # Rounded corners (radius 8) so the box reads as a deliberate, clean cover.
    hh, ww = y1 - y0, x1 - x0
    yy, xx = np.mgrid[0:hh, 0:ww]
    r = min(8, hh // 2, ww // 2)
    cx = np.clip(xx, r, ww - 1 - r)
    cy = np.clip(yy, r, hh - 1 - r)
    inside = ((xx - cx) ** 2 + (yy - cy) ** 2) <= r * r
    frame[y0:y1, x0:x1][inside] = b[inside].astype(np.uint8)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--sheet", type=Path, help="also write every output frame's thumbnail sheet here")
    a = ap.parse_args()

    # Everything in the chat scrolls together (the reply landing grows the bot's message from the
    # bottom, pushing all content above it up), so one vertical offset per frame places every
    # private item. The offset comes from whichever feature matches best on that frame; features
    # may be partly off the top edge. Content coordinates are those of the reference frame REF_T.
    ref = gray(next(decode(REF_T, REF_T + 0.1)))
    ref2 = gray(next(decode(REF2_T, REF2_T + 0.1)))
    x0, y0, x1, y1 = ITEMS["quote_hdr"]
    yq, eq = match(ref2, ref[y0:y1, x0:x1], x0, range(0, H))
    assert eq < 0.2, f"quote header not found on {REF2_T}s ({eq})"
    d2 = yq - y0  # REF2_T content offset relative to REF_T
    feats = [(ref, f, 0) for f in FEATURES_REF] + [(ref2, f, d2) for f in FEATURES_REF2]
    feats = [(img[fy0:fy1:2, fx0:fx1:2], fx0, fy0 - dd) for img, (fx0, fy0, fx1, fy1), dd in feats]

    def score(g2: np.ndarray, d: int) -> float:
        best = 1e9
        for tpl, fx0, cy in feats:
            y = cy + d
            top = max(y, CHAT_TOP)
            bot = min(y + tpl.shape[0] * 2, CHAT_BOTTOM)
            if bot - top < 24:
                continue
            r0, r1 = (top - y) // 2, (bot - y) // 2
            t = tpl[r0:r1]
            p = g2[(y // 2) + r0:(y // 2) + r1, fx0 // 2:fx0 // 2 + t.shape[1]]
            if p.shape != t.shape:
                continue
            tt = t - t.mean()
            dd = (p - p.mean()) - tt
            e = (dd * dd).mean() / ((tt * tt).mean() + 1.0)
            best = min(best, e)
        return best

    offsets: list[int] = []
    errs: list[float] = []
    prev = 0
    n = 0
    for frame in decode(START, END):
        n += 1
        g2 = gray(frame)[::2, ::2]
        cands = range(prev - 160, prev + 161, 2)
        e_best, d_best = min((score(g2, d), d) for d in cands)
        fine = range(d_best - 2, d_best + 3)
        e_best, d_best = min((score(g2, d), d) for d in fine)
        if e_best > MAX_ERR:  # a jump: search the whole range
            e_best, d_best = min((score(g2, d), d) for d in range(-1600, 400, 2))
        offsets.append(d_best)
        errs.append(round(float(e_best), 3))
        prev = d_best
    print("tracking error max:", max(errs), "frames over limit:", [i for i, e in enumerate(errs) if e > MAX_ERR])

    # Time map: output frame -> source frame (1x, then a smooth ramp to 2x).
    src_idx, t, out_t = [], START, 0.0
    while t < FAST_END:
        src_idx.append(min(n - 1, round((t - START) * FPS)))
        rate = 1.0 if t < RAMP_FROM else 2.0 if t >= RAMP_TO else 1.0 + (t - RAMP_FROM) / (RAMP_TO - RAMP_FROM)
        t += rate / FPS
        out_t += 1 / FPS

    OUT.parent.mkdir(parents=True, exist_ok=True)
    enc = subprocess.Popen(
        ["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H - TOP}",
         "-r", str(FPS), "-i", "pipe:", "-c:v", "libx264", "-preset", "slow", "-crf", "14", "-pix_fmt", "yuv420p", "-g", "15",
         "-movflags", "+faststart", str(OUT)], stdin=subprocess.PIPE)
    sheet = []
    log = []
    frames = decode(START, END)
    cur, cur_i = None, -1
    for j, i in enumerate(src_idx):
        while cur_i < i:
            cur, cur_i = next(frames), cur_i + 1
        f = cur.copy()
        on = []
        d = offsets[i]
        for k, (x0, y0, x1, y1) in ITEMS.items():
            # The app bar is slightly see-through: keep covering an item while it slides under it.
            by0, by1 = max(y0 + d, TOP), y1 + d
            if by1 <= TOP + 4 or by0 >= H:
                continue  # scrolled away past the top
            blur_box(f, x0, by0, x1, by1)
            on.append(k)
        log.append({"out": j, "src_t": round(START + i / FPS, 3), "offset": d, "err": errs[i], "blurred": on})
        crop = f[TOP:]
        enc.stdin.write(crop.tobytes())
        if a.sheet is not None:
            sheet.append(crop[::3, ::3])
    enc.stdin.close()
    enc.wait()

    data = {"start": START, "rampFrom": RAMP_FROM, "rampTo": RAMP_TO, "fastEnd": FAST_END, "frames": len(src_idx),
            "replyAt": round((26.0 - START) * FPS), "expandAt": round((28.6 - START) * FPS), "size": [W, H - TOP]}
    (ROOT / "src" / "data" / "telegram.json").write_text(json.dumps(data, indent=1), encoding="utf-8")
    (ROOT / "capture" / "telegram-blur-log.json").write_text(json.dumps(log), encoding="utf-8")
    print(json.dumps(data))
    gone = {k: next((e["out"] for e in log if k not in e["blurred"]), None) for k in ITEMS}
    print("first output frame where each item has scrolled away:", gone)

    if a.sheet is not None:
        a.sheet.mkdir(parents=True, exist_ok=True)
        per = 40
        for s in range(0, len(sheet), per):
            chunk = sheet[s:s + per]
            while len(chunk) < per:
                chunk.append(np.zeros_like(sheet[0]))
            rows = [np.concatenate(chunk[r * 10:(r + 1) * 10], axis=1) for r in range(per // 10)]
            img = np.concatenate(rows, axis=0)
            p = a.sheet / f"tg_{s:04d}.ppm"
            with open(p, "wb") as fh:
                fh.write(f"P6 {img.shape[1]} {img.shape[0]} 255\n".encode())
                fh.write(img.tobytes())


if __name__ == "__main__":
    main()
