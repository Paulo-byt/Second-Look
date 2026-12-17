// The voice-over is the master clock. Each scene = lead (planned pause before the voice)
// + the scene's voice clip (never retimed) + tail (planned pause after it). Captions come from
// the clip's own timing (Kokoro sentence boundaries + Whisper word times, public/vo/timing.json).
// Plain JS (no JSON imports) so both Remotion and the Node scripts (SRT export) can use it.

export const FPS = 30;

/**
 * Planned pauses per scene (v2: voice at Kokoro speed 1.15; leads and tails cut by about the same
 * 1/1.15, except where a moment needs time to read). S2's tail is the signature moment: the tap
 * lands as the line ends, then the real check plays tap -> verdict (97 footage frames) and holds
 * 1 s on the verdict. S4's lead is pinned so the Pidgin verdict lands as line 2 begins.
 */
export const SIG = { clickAfterVoice: 3, tapToVerdict: 291 - 194, verdictHold: 30 };
export const PLAN = [
  { id: "S1", lead: 0.8, tail: 0.6, why: "the SMS arrives before the first line; a beat after 'Is it?'" },
  { id: "S2", lead: 0.3, tailFrames: SIG.clickAfterVoice + SIG.tapToVerdict + SIG.verdictHold, why: "the signature moment: tap, checks tick, phrases light, the verdict stamps in" },
  { id: "S3", lead: 0.6, tail: 0.5, why: "the scroll from the verdict brings the dhl.com row in as the line starts" },
  // S4: desk_pidgin from frame 44; its verdict (frame 163) lands at scene frame 119 = lead + the
  // start of sentence 2 (1.982 s = 59 frames), so lead = 60 frames.
  { id: "S4", leadFrames: 60, tail: 0.5, why: "tap + reading; the verdict lands as line 2 begins" },
  { id: "S5", lead: 0.25, tail: 0.75, why: "the phone settles; the evidence scrolls after the line" },
  { id: "S6", lead: 0.35, tail: 1.6, why: "the 4/6 count lands on 'four', then the site's real stats strip" },
  { id: "S7", lead: 0.4, tail: 3.0, why: "the end card holds: URL, QR, bot" },
];

const f = (s) => Math.round(s * FPS);

export function buildTimeline(timing) {
  let at = 0;
  const scenes = [];
  for (const p of PLAN) {
    const vo = timing.scenes.find((s) => s.id === p.id);
    if (!vo) throw new Error(`no voice clip for ${p.id}`);
    const leadF = p.leadFrames ?? f(p.lead);
    const voF = Math.ceil(vo.duration * FPS);
    const dur = p.endFrame ?? leadF + voF + (p.tailFrames ?? f(p.tail));
    const tailF = dur - leadF - voF;
    if (tailF < 0) throw new Error(`${p.id}: visuals end before the voice clip`);
    scenes.push({ id: p.id, from: at, dur, leadF, voF, tailF, vo, why: p.why });
    at += dur;
  }

  // Captions: one card at a time, exactly when its words are spoken. A card stays up across a
  // short pause (< 0.7 s) to the next card instead of blinking off.
  const captions = [];
  for (const s of scenes) {
    const base = s.from + s.leadF;
    s.vo.cards.forEach((c, i) => {
      const next = s.vo.cards[i + 1];
      const from = base + f(c.start);
      let to = base + f(c.end) + 6;
      if (next && next.start - c.end < 0.7) to = base + f(next.start);
      if (next) to = Math.min(to, base + f(next.start));
      captions.push({ scene: s.id, text: c.text, from, to: Math.min(to, s.from + s.dur) });
    });
  }

  // When the voice is speaking (absolute frames), for ducking the ambient tone.
  const speech = scenes.flatMap((s) => s.vo.sentences.map((x) => [s.from + s.leadF + f(x.start), s.from + s.leadF + f(x.end)]));

  return { scenes, total: at, captions, speech };
}

/** Frame -> "HH:MM:SS,mmm" for SRT. */
export function srtTime(frame) {
  const ms = Math.round((frame / FPS) * 1000);
  const p = (n, w = 2) => String(n).padStart(w, "0");
  return `${p(Math.floor(ms / 3600000))}:${p(Math.floor(ms / 60000) % 60)}:${p(Math.floor(ms / 1000) % 60)},${p(ms % 1000, 3)}`;
}
