// The seven scenes. Times are scene-relative seconds; `lead` is when the scene's voice clip starts,
// and every voice-synced moment is computed from the clip's measured timing (`vo`: Kokoro sentence
// boundaries + Whisper word times), so the voice stays the master clock.
// Every footage frame is real production capture (public/footage, capture/capture.mjs); camera
// moves only zoom and pan over it. Footage source frames and markers: src/data/<take>.json.
import React from "react";
import { AbsoluteFill, OffthreadVideo, Sequence, interpolate, staticFile, useCurrentFrame } from "remotion";
import tg from "./data/telegram.json";
import { Camera, CountUp, Eyebrow, Fade, LogoMark, Phone, Qr, Sfx, Shot, Words, sec } from "./components";
import { C, MONO, R, SANS, SHADOW_HERO, easeOutSoft } from "./theme";
import { SIG } from "./timeline.js";

export const SITE = "getsecond-look.vercel.app";
export const BOT = "Secondlook_checkBot";

type Vo = { duration: number; sentences: { text: string; start: number; end: number }[]; words: { w: string; start: number; end: number }[] };
type P = { lead: number; vo: Vo };

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9']/g, "");
/** Start (voice-clip seconds) of the nth spoken occurrence of `w`. */
function word(vo: Vo, w: string, nth = 0) {
  const hits = vo.words.filter((x) => norm(x.w) === norm(w));
  if (!hits[nth]) throw new Error(`word "${w}" #${nth} not in the voice clip`);
  return hits[nth].start;
}

// Tick sounds: the frames on which each check's result row arrived, from the real stream timing
// recorded during capture (stream line offsets; capture/vt-shim.js), in footage frames. T0
// (request start) is calibrated on the verdict line: verdict frame - its offset / 33.3 ms.
function checkFrames(verdictFrame: number, verdictMs: number, checkMs: number[]) {
  const t0 = verdictFrame - verdictMs / (1000 / 30);
  return checkMs.map((ms) => Math.round(t0 + ms / (1000 / 30)) + 1);
}
const DHL = { click: 194, verdict: 291 };
const DHL_TICKS = checkFrames(DHL.verdict, 3106, [2308, 2385, 2480, 2574, 2668, 2746]);
const PIDGIN = { click: 54, verdict: 163 };
const PIDGIN_TICKS = checkFrames(PIDGIN.verdict, 3508, [2913, 3148]);

// ---------------------------------------------------------------- S1: the message

const MSG: { t: string; mark?: "fee" | "link" | "urgency" }[] = [
  { t: "DHL Express: Your package could not be delivered due to an incomplete address. " },
  { t: "A redelivery fee of ₦850 is required.", mark: "fee" },
  { t: " " },
  { t: "Pay within 12 hours", mark: "urgency" },
  { t: " here: " },
  // The test message's real reported phishing link (data/demo/links.json), kept defanged.
  { t: "hxxps://mydhlapp[.]com", mark: "link" },
  { t: " or your parcel will be returned to sender." },
];

export const S1: React.FC<P> = ({ lead, vo }) => {
  const frame = useCurrentFrame();
  // Each phrase lights as the voice names it: "A parcel fee." / "A link." / "Twelve hours to pay."
  const on = { fee: lead + word(vo, "parcel"), link: lead + word(vo, "link"), urgency: lead + word(vo, "12") } as const;
  const col = { fee: [C.red, C.redTint], link: [C.red, C.redTint], urgency: [C.amber, C.amberTint] } as const;
  const end = lead + vo.duration;
  return (
    <AbsoluteFill style={{ background: C.bg }}>
      <Camera keys={[[0, 1.0, 960, 520], [lead + vo.sentences[3].start - 0.3, 1.05, 960, 500], [lead + vo.sentences[3].start + 0.2, 1.05, 960, 500], [end + 0.6, 1.13, 960, 440]]}>
        <Fade at={0} dur={0.35} rise={24}>
          <Phone w={440} h={760} x={740} y={110}>
            <div style={{ padding: "26px 24px 0", fontFamily: SANS }}>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <Eyebrow size={14}>SMS</Eyebrow>
                <Eyebrow size={14}>Today 09:12</Eyebrow>
              </div>
              <div style={{ marginTop: 22, display: "flex", alignItems: "center", gap: 14 }}>
                <div style={{ width: 44, height: 44, borderRadius: 999, border: `1px solid ${C.borderStrong}`, background: C.surface2 }} />
                <div>
                  <div style={{ color: C.text, fontWeight: 600, fontSize: 20, letterSpacing: "-0.02em" }}>Unknown sender</div>
                  <div style={{ color: C.muted, fontSize: 15, marginTop: 2 }}>Text message</div>
                </div>
              </div>
              <div style={{ height: 1, background: C.hairline, margin: "22px -24px 0" }} />
              <Fade at={0.4} dur={0.3} rise={12}>
                <div
                  style={{
                    marginTop: 26,
                    padding: "18px 20px",
                    background: C.surface2,
                    border: `1px solid ${C.hairline}`,
                    borderRadius: R.card,
                    borderTopLeftRadius: 6,
                    color: C.text2,
                    fontSize: 23,
                    lineHeight: 1.5,
                  }}
                >
                  {MSG.map((m, i) => {
                    if (!m.mark) return <span key={i}>{m.t}</span>;
                    const p = interpolate(frame, [sec(on[m.mark]), sec(on[m.mark]) + 6], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: easeOutSoft });
                    const [line, tint] = col[m.mark];
                    return (
                      <span
                        key={i}
                        style={{
                          borderRadius: 4,
                          padding: "0 2px",
                          margin: "0 -2px",
                          background: p > 0 ? tint.replace("0.12", (0.12 * p).toFixed(3)) : "transparent",
                          boxShadow: `inset 0 -2px 0 ${p > 0 ? line : "transparent"}`,
                          color: m.mark === "link" ? C.text : undefined,
                          fontFamily: m.mark === "link" ? MONO : undefined,
                          fontSize: m.mark === "link" ? 20 : undefined,
                        }}
                      >
                        {m.t}
                      </span>
                    );
                  })}
                </div>
                <div style={{ marginTop: 10, fontFamily: MONO, fontSize: 13, color: C.subtle }}>09:12</div>
              </Fade>
            </div>
            <div style={{ position: "absolute", left: 24, right: 24, bottom: 92, fontFamily: MONO, fontSize: 12, letterSpacing: "0.09em", color: C.subtle, textTransform: "uppercase", textAlign: "center" }}>
              Our test message, re-created · link defanged
            </div>
            <div style={{ position: "absolute", left: 18, right: 18, bottom: 20, height: 52, borderRadius: 999, border: `1px solid ${C.border}`, background: C.surface, display: "flex", alignItems: "center", padding: "0 22px", fontFamily: SANS, fontSize: 17, color: C.subtle }}>
              Text message
            </div>
          </Phone>
        </Fade>
      </Camera>
      <Sfx at={sec(0.4)} kind="tick" volume={0.28} />
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------- S2: most checkers guess -> hero -> tap -> the second look

export const S2: React.FC<P> = ({ lead, vo }) => {
  const frame = useCurrentFrame();
  const H = lead + word(vo, "an") - 0.25; // the title card gives way to the hero just before "an AI agent"
  const clickF = sec(lead) + Math.ceil(vo.duration * 30) + SIG.clickAfterVoice; // the tap lands as the line ends
  const hF = sec(H);
  const srcStart = DHL.click - (clickF - hF); // desk_dhl frame shown at H
  const at = (f: number) => (hF + (f - srcStart)) / 30; // desk_dhl frame -> scene second
  const tap = at(DHL.click);
  const verdict = at(DHL.verdict);
  const titleOut = interpolate(frame, [hF, hF + 8], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return (
    <AbsoluteFill style={{ background: C.bg }}>
      <Camera
        keys={[
          [H, 1.0, 960, 540],
          [tap - 0.3, 1.14, 960, 470], // slow push toward the box and the example chips
          // The signature moment, close: "The message" card while the scan line sweeps it...
          [at(205), 1.14, 960, 470],
          [at(228), 1.9, 645, 470],
          [at(250), 1.92, 645, 478],
          // ...down to take in the agent's checks as they tick and the phrases light...
          [at(266), 1.6, 650, 610],
          [at(289), 1.6, 650, 625],
          // ...then pull back as the verdict stamps in, and hold on it.
          [verdict + 0.65, 1.15, 960, 470],
          [verdict + 1.2, 1.15, 960, 470],
        ]}
      >
        <Shot take="desk_dhl" at={H} src={[srcStart, DHL.verdict + SIG.verdictHold + 1]} fadeIn={8} />
      </Camera>
      {/* Title card, over the start of the line. */}
      <AbsoluteFill style={{ background: C.bg, opacity: titleOut, justifyContent: "center", alignItems: "center", textAlign: "center" }}>
        <div style={{ fontFamily: SANS, fontWeight: 600, fontSize: 118, letterSpacing: "-0.045em", lineHeight: 1.04, color: C.text }}>
          <Words text="Most checkers guess." at={lead} />
          <br />
          <Words text="Second Look verifies." at={lead + vo.sentences[1].start} accent="verifies." />
        </div>
      </AbsoluteFill>
      <Sfx at={clickF + 3} kind="tick" volume={0.2} />
      {DHL_TICKS.map((f, i) => (
        <Sfx key={i} at={sec(at(f))} kind="tick" volume={0.26 + (i % 2) * 0.04} />
      ))}
      <Sfx at={sec(verdict) + 2} kind="stamp" />
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------- S3: the evidence

export const S3: React.FC<P> = ({ lead, vo }) => {
  const s = vo.sentences.map((x) => ({ start: lead + x.start, end: lead + x.end }));
  // Footage pieces: each scroll lands its evidence row just before the voice names it. Cuts fall
  // only inside still holds (the page is at rest between scrolls), so they don't show.
  // [desk_dhl first frame, frame its row lands, scene second the row should land]
  const plan: [number, number, number][] = [
    [363, 408, s[0].start + 0.9], // "Official website" (dhl.com)  — "DHL's real website is dhl.com"
    [516, 546, s[1].start - 0.25], // "Google Safe Browsing"        — "Google flags it as phishing"
    [618, 648, s[2].start - 0.25], // "Look-alike domain"           — "The domain hides the brand name"
    [726, 765, s[3].start - 0.25], // both red facts with sources   — "Every red flag is a verified fact"
    [879, 927, s[4].start - 0.25], // "What to do"                  — "Then: exactly what to do"
  ];
  const starts = plan.map(([from, land, t]) => Math.max(0, sec(t) - (land - from)));
  starts[0] = 0; // the scroll away from the verdict starts as the scene does
  const endF = sec(lead + vo.duration + 0.5) + 2;
  const pieces = plan.map(([from], i) => ({ at: starts[i] / 30, src: [from, from + ((starts[i + 1] ?? endF) - starts[i])] as [number, number] }));
  const landed = plan.map(([from, land], i) => (starts[i] + land - from) / 30);
  return (
    <AbsoluteFill style={{ background: C.bg }}>
      <Camera
        keys={[
          [0, 1.15, 960, 470],
          [0.5, 1.15, 960, 470],
          // Each evidence row lands at the same spot (h3 ~y300); frame it high, clear of the captions.
          [landed[0] + 0.1, 1.5, 650, 410],
          [landed[3] - 1.0, 1.52, 650, 410],
          [landed[3] + 0.2, 1.3, 770, 420], // both red facts and their sources
          [starts[4] / 30, 1.32, 770, 420],
          [landed[4], 1.28, 960, 440], // "What to do"
          [endF / 30, 1.31, 960, 440],
        ]}
      >
        {pieces.map(({ at, src }, i) => (
          <Shot key={i} take="desk_dhl" at={at} src={src} />
        ))}
      </Camera>
      {/* Mobile inset: the same result on a phone (390 x 844 capture). */}
      <Sequence from={sec(s[3].start + 0.25)} durationInFrames={sec(s[3].end - s[3].start)} layout="none">
        <MobileInset dur={sec(s[3].end - s[3].start)} />
      </Sequence>
    </AbsoluteFill>
  );
};

const MobileInset: React.FC<{ dur: number }> = ({ dur }) => {
  const frame = useCurrentFrame();
  const p = interpolate(frame, [0, 9, dur - 9, dur], [0, 1, 1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: easeOutSoft });
  const k = 340 / 390;
  return (
    <div style={{ position: "absolute", inset: 0, opacity: p, transform: `translateX(${(1 - p) * 40}px)` }}>
      <Phone w={362} h={760} x={1478} y={100}>
        <div style={{ position: "absolute", left: 0, top: 0, width: 390, height: 844, transform: `scale(${k})`, transformOrigin: "0 0" }}>
          <Shot take="mob_dhl" at={0} src={[263, 263 + dur]} />
        </div>
      </Phone>
    </div>
  );
};

// ---------------------------------------------------------------- S4: no link, in Pidgin

const PIDGIN_FROM = 44;

export const S4: React.FC<P> = ({ lead, vo }) => {
  const at = (f: number) => (f - PIDGIN_FROM) / 30; // desk_pidgin frame -> scene second
  const lang = lead + word(vo, "in", 0) - 0.1; // "...in your language"
  // The verdict banner (x 387-1532, y 94-552 while it holds) is framed whole: all three
  // "What to do" cards stay fully in view.
  return (
    <AbsoluteFill style={{ background: C.bg }}>
      <Camera
        keys={[
          [0, 1.0, 960, 540],
          [at(118), 1.0, 960, 540],
          [at(132), 1.6, 1150, 560], // "LINKS · None found" while "Not every scam has a link."
          [at(PIDGIN.verdict) - 0.15, 1.6, 1150, 560],
          [at(PIDGIN.verdict) + 0.55, 1.5, 960, 360], // the verdict lands as line 2 begins
          [lang, 1.5, 960, 360],
          [lang + 0.6, 1.6, 960, 340], // "in your language": the Pidgin headline, cards still whole
          [lead + vo.duration + 0.6, 1.61, 960, 340],
        ]}
      >
        <Shot take="desk_pidgin" at={0} src={[PIDGIN_FROM, PIDGIN_FROM + sec(lead + vo.duration + 0.6)]} />
      </Camera>
      <Sfx at={PIDGIN.click - PIDGIN_FROM + 3} kind="tick" volume={0.2} />
      {PIDGIN_TICKS.map((f, i) => (
        <Sfx key={i} at={f - PIDGIN_FROM} kind="tick" />
      ))}
      <Sfx at={PIDGIN.verdict - PIDGIN_FROM + 2} kind="stamp" />
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------- S5: Telegram

export const S5: React.FC<P> = ({ lead, vo }) => {
  const [w, h] = tg.size; // 576 x 1140: status and app bars cropped, the chat only
  const screenW = 380;
  const k = screenW / w;
  const phoneH = Math.round(h * k) + 22;
  const same = lead + word(vo, "same") - 0.35; // "...and get the same evidence in seconds"
  return (
    <AbsoluteFill style={{ background: C.bg }}>
      <Fade at={0} dur={0.3} rise={16} style={{ position: "absolute", left: 300, top: 360, width: 620 }}>
        <Eyebrow size={20}>Telegram bot</Eyebrow>
        <div style={{ marginTop: 18, fontFamily: SANS, fontWeight: 600, fontSize: 56, letterSpacing: "-0.03em", color: C.text, lineHeight: 1.05 }}>@{BOT}</div>
        <div style={{ marginTop: 18, fontFamily: MONO, fontSize: 22, color: C.muted }}>Forward it. Get the evidence.</div>
      </Fade>
      <Fade at={0} dur={0.3} rise={24}>
        <Phone w={screenW + 22} h={phoneH} x={1060} y={Math.round((900 - phoneH) / 2) + 10}>
          {/* The clip's own pixels (576 wide), scaled to the phone screen. */}
          <div style={{ position: "absolute", left: 0, top: 0, width: w, height: h, transform: `scale(${k})`, transformOrigin: "0 0" }}>
            <Camera
              w={w}
              h={h}
              keys={[
                [0, 1, w / 2, h / 2],
                [same, 1, w / 2, h / 2],
                [same + 0.7, 1.2, 268, 400], // the reply's verdict, finding and what to do
                [lead + vo.duration + 1, 1.21, 268, 405],
              ]}
            >
              <OffthreadVideo src={staticFile("footage/telegram.mp4")} muted style={{ position: "absolute", left: 0, top: 0, width: w, height: h }} />
            </Camera>
          </div>
        </Phone>
      </Fade>
      <Sfx at={tg.replyAt + 1} kind="stamp" volume={0.45} />
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------- S6: code decides; the test

export const S6: React.FC<P> = ({ lead, vo }) => {
  const cut = lead + word(vo, "but"); // "...but code decides the verdict"
  const card = lead + vo.sentences[1].start; // the stats card appears with its line, not before
  const strip = lead + vo.duration + 0.3;
  return (
    <AbsoluteFill style={{ background: C.bg }}>
      <Sequence durationInFrames={sec(cut)} layout="none">
        <Camera keys={[[0, 1.25, 650, 560], [cut, 1.3, 650, 600]]}>
          <Shot take="desk_dhl" at={0} src={[1158, 1158 + sec(cut)]} />
        </Camera>
      </Sequence>
      <Sequence from={sec(cut)} durationInFrames={sec(card) - sec(cut)} layout="none">
        <Camera keys={[[0, 1.5, 640, 380], [card - cut, 1.62, 620, 360]]}>
          <Shot take="desk_rules" at={0} src={[0, 180]} holdTo={card - cut} />
        </Camera>
      </Sequence>
      <Sequence from={sec(card)} durationInFrames={sec(strip) - sec(card)} layout="none">
        <StatsCard
          sixAt={lead + word(vo, "six", 0) - card}
          sixEnd={lead + word(vo, "real") - card}
          fourAt={lead + word(vo, "google's") - card}
          fourEnd={lead + word(vo, "four") - card}
        />
      </Sequence>
      <Sequence from={sec(strip)} layout="none">
        <Camera keys={[[0, 1.3, 960, 470], [2, 1.36, 960, 470]]}>
          <Shot take="desk_dhl" at={0} src={[1320, 1320 + 70]} fadeIn={8} />
        </Camera>
      </Sequence>
      <Sfx at={sec(lead + word(vo, "real"))} kind="tick" volume={0.24} />
      <Sfx at={sec(lead + word(vo, "four"))} kind="tick" volume={0.24} />
    </AbsoluteFill>
  );
};

/** The test result, as the site's stats strip states it (data/demo/snapshot.json, 16 Dec 2026).
 * 6/6 counts through "six of six" and lands as it ends; 4/6 appears with "Google's" and lands on "four". */
const StatsCard: React.FC<{ sixAt: number; sixEnd: number; fourAt: number; fourEnd: number }> = ({ sixAt, sixEnd, fourAt, fourEnd }) => {
  const big: React.CSSProperties = { fontFamily: SANS, fontWeight: 600, fontSize: 200, letterSpacing: "-0.045em", lineHeight: 1, color: C.text };
  const lab: React.CSSProperties = { marginTop: 22, fontFamily: SANS, fontSize: 28, lineHeight: 1.35, color: C.muted, maxWidth: 520 };
  return (
    <AbsoluteFill style={{ background: C.bg, justifyContent: "center", alignItems: "center" }}>
      <Fade at={0} dur={0.3} rise={20}>
        <div style={{ width: 1360, padding: "56px 72px 60px", borderRadius: R.panel, border: `1px solid ${C.hairline}`, background: C.surface, boxShadow: SHADOW_HERO, marginTop: -70 }}>
          <Eyebrow size={20}>In our test on 16 Dec 2026</Eyebrow>
          <div style={{ display: "flex", gap: 96, marginTop: 44 }}>
            <div style={{ flex: 1, borderTop: `1px solid ${C.hairline}`, paddingTop: 32 }}>
              <div style={{ height: 200 }}>
                <CountUp to={6} of={6} at={sixAt} end={sixEnd} style={big} />
              </div>
              <div style={lab}>real reported phishing links flagged with a red verified fact</div>
            </div>
            <Fade at={fourAt - 0.1} dur={0.2} rise={10} style={{ flex: 1 }}>
              <div style={{ borderTop: `1px solid ${C.hairline}`, paddingTop: 32 }}>
                <div style={{ height: 200 }}>
                  <CountUp to={4} of={6} at={fourAt} end={fourEnd} style={big} />
                </div>
                <div style={lab}>of them were on Google&apos;s Safe Browsing list that day</div>
              </div>
            </Fade>
          </div>
          <div style={{ marginTop: 40, fontFamily: SANS, fontSize: 22, color: C.subtle }}>
            Links from public feeds (OpenPhish, phishunt.io), checked by headers only, stored with the date.
          </div>
        </div>
      </Fade>
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------- S7: end card

export const S7: React.FC<P> = ({ lead, vo }) => {
  const s = vo.sentences.map((x) => lead + x.start);
  const after = lead + vo.duration + 0.25; // details come in once the line is said (and the caption is gone)
  return (
    <AbsoluteFill style={{ background: C.bg, alignItems: "center", justifyContent: "center", paddingBottom: 150 }}>
      <Fade at={s[0] - 0.15} dur={0.3} rise={10}>
        <div style={{ display: "flex", alignItems: "center", gap: 22 }}>
          <LogoMark size={64} />
          <div style={{ fontFamily: SANS, fontWeight: 600, fontSize: 52, letterSpacing: "-0.03em", color: C.text }}>Second Look</div>
        </div>
      </Fade>
      <div style={{ marginTop: 46, textAlign: "center", fontFamily: SANS, fontWeight: 600, fontSize: 116, letterSpacing: "-0.045em", lineHeight: 1.02, color: C.text }}>
        <Words text="Don't guess." at={s[1]} />
        <br />
        <Words text="Take a second look." at={s[2]} accent="second look." />
      </div>
      <Fade at={after} dur={0.4} rise={14}>
        <div style={{ marginTop: 64, display: "flex", alignItems: "center", gap: 40 }}>
          <Qr value={`https://t.me/${BOT}`} size={176} />
          <div>
            <div style={{ fontFamily: SANS, fontWeight: 500, fontSize: 40, color: C.text, letterSpacing: "-0.02em" }}>{SITE}</div>
            <div style={{ marginTop: 14, display: "flex", alignItems: "baseline", gap: 16 }}>
              <Eyebrow size={18}>Telegram</Eyebrow>
              <div style={{ fontFamily: SANS, fontSize: 32, color: C.text2 }}>@{BOT}</div>
            </div>
            <div style={{ marginTop: 14, fontFamily: MONO, fontSize: 24, color: C.muted }}>#zurahack</div>
          </div>
        </div>
      </Fade>
      <Fade at={after + 0.3} dur={0.4} style={{ position: "absolute", bottom: 70 }}>
        <Eyebrow size={16}>No checker catches every scam · check the evidence</Eyebrow>
      </Fade>
      <Sfx at={sec(after)} kind="tick" volume={0.18} />
    </AbsoluteFill>
  );
};
