# Demo video

The Phase 5A demo video, built from code. Every product shot is real footage of the production
site; the Telegram scene is a real screen recording of the bot, privacy-blurred. Only the script,
captions and composition source are committed. Footage, voice, renders and the raw clip are ignored
(`.gitignore`).

The voice-over is the master clock. Each scene lasts its voice clip plus a planned lead and tail
(`src/timeline.js`), and the footage is cut and zoomed to the words: every voice-synced moment in
`src/Scenes.tsx` is computed from the measured word times in `public/vo/timing.json`.

## Pipeline

| Step | Command (from `docs/video`) | Output |
|---|---|---|
| Voice (Kokoro `am_michael`, speed 1.15 from `script.json`) + word timing (faster-whisper) | `python tools/narrate.py` | `public/vo/S1..S7.wav`, `timing.json` |
| Footage (Playwright, virtual time, production site) | `node capture/capture.mjs <take>` | `public/footage/<take>.mp4`, `src/data/<take>.json` |
| Telegram trim, crop below the app bar, privacy blur | `python tools/telegram_edit.py` | `public/footage/telegram.mp4` |
| Sound effects and ambient bed (synthesised) | `node tools/sfx.mjs 90` | `public/sfx/*.wav` |
| Check stills | `node tools/stills.mjs <dir> <frame> [frame:nocap ...]` | PNGs |
| Render | `npm run render` (concurrency 1) | `out/*.mp4` |
| Captions | `node tools/srt.mjs second-look-demo-v2.srt` | `.srt` |

The final mix is normalised to -14 LUFS with a two-pass ffmpeg `loudnorm` (video stream copied).

## Rules it keeps

- No suspicious page is ever opened: the footage shows Second Look's stored example results, whose
  links come from public phishing feeds. The S1 SMS is a re-creation of the test message, its link
  defanged.
- No `.example` domain on screen. No personal data: the Telegram clip is cropped to the bot chat and
  every name, avatar, receipt and forwarded link is covered by a solid blur box on every frame.
- Numbers on screen come from `data/demo/snapshot.json` (6/6 and 4/6, test of 16 Dec 2026).
- Design system tokens only (`src/theme.ts` mirrors `app/globals.css`).
