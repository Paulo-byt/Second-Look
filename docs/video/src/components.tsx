import React from "react";
import { AbsoluteFill, Audio, Freeze, interpolate, OffthreadVideo, Sequence, staticFile, useCurrentFrame } from "remotion";
import { renderSVG } from "uqr";
import deskDhl from "./data/desk_dhl.json";
import deskPidgin from "./data/desk_pidgin.json";
import deskRules from "./data/desk_rules.json";
import mobDhl from "./data/mob_dhl.json";
import { FPS } from "./timeline.js";
import { C, easeCam, easeOutSoft, label, MONO, R, SANS, SERIF, SHADOW_HERO } from "./theme";

type Take = { frames: number; viewport: { width: number; height: number }; touch: boolean; cursor: ([number, number, number] | null)[]; markers: Record<string, number> };
export const TAKES: Record<string, Take> = {
  desk_dhl: deskDhl as unknown as Take,
  desk_pidgin: deskPidgin as unknown as Take,
  desk_rules: deskRules as unknown as Take,
  mob_dhl: mobDhl as unknown as Take,
};

export const sec = (s: number) => Math.round(s * FPS);

// ---------------------------------------------------------------- camera

/** [time (s, scene-relative), scale, centre x, centre y] in the layer's own pixels. */
export type CamKey = [number, number, number, number];

export function camAt(keys: CamKey[], t: number, w: number, h: number) {
  let s = keys[0][1];
  let cx = keys[0][2];
  let cy = keys[0][3];
  for (let i = 0; i < keys.length; i++) {
    const [t1, s1, x1, y1] = keys[i];
    if (t >= t1) {
      [s, cx, cy] = [s1, x1, y1];
      const next = keys[i + 1];
      if (next && t < next[0]) {
        const p = easeCam((t - t1) / (next[0] - t1));
        s = s1 + (next[1] - s1) * p;
        cx = x1 + (next[2] - x1) * p;
        cy = y1 + (next[3] - y1) * p;
      }
    }
  }
  // Keep the frame covered: never show past the layer's edges.
  const hw = w / 2 / s;
  const hh = h / 2 / s;
  cx = Math.min(Math.max(cx, hw), w - hw);
  cy = Math.min(Math.max(cy, hh), h - hh);
  return { s, cx, cy };
}

export const Camera: React.FC<{ keys: CamKey[]; w?: number; h?: number; children: React.ReactNode; offset?: number }> = ({
  keys,
  w = 1920,
  h = 1080,
  children,
  offset = 0,
}) => {
  const t = (useCurrentFrame() + offset) / FPS;
  const { s, cx, cy } = camAt(keys, t, w, h);
  return (
    <div style={{ position: "absolute", inset: 0, overflow: "hidden" }}>
      <div style={{ position: "absolute", left: 0, top: 0, width: w, height: h, transformOrigin: "0 0", transform: `translate(${w / 2 - cx * s}px, ${h / 2 - cy * s}px) scale(${s})` }}>
        {children}
      </div>
    </div>
  );
};

// ---------------------------------------------------------------- footage

/** Cursor visibility: shown only while it is doing something (moving or clicking), with a short
 * lead-in before a move and a linger after it; otherwise it fades away. */
export function cursorOpacity(track: Take["cursor"], i: number) {
  const LEAD = 6;
  const LINGER = 14;
  const FADE = 8;
  const active = (j: number) => {
    const a = track[j];
    const b = track[j - 1];
    if (!a) return false;
    if (a[2] === 1) return true;
    return !!b && Math.hypot(a[0] - b[0], a[1] - b[1]) > 0.6;
  };
  let best = 0;
  for (let j = Math.max(1, i - LINGER - FADE); j <= Math.min(track.length - 1, i + LEAD + FADE); j++) {
    if (!active(j)) continue;
    const d = j <= i ? Math.max(0, i - j - LINGER) : Math.max(0, j - i - LEAD);
    best = Math.max(best, 1 - Math.min(1, d / FADE));
    if (best >= 1) break;
  }
  return best;
}

const Pointer: React.FC<{ x: number; y: number; down: boolean; touch: boolean; opacity: number }> = ({ x, y, down, touch, opacity }) => {
  if (opacity <= 0) return null;
  if (touch) {
    return (
      <div
        style={{
          position: "absolute",
          left: x - 16,
          top: y - 16,
          width: 32,
          height: 32,
          borderRadius: 999,
          border: `1.5px solid ${C.text}`,
          background: "rgba(236, 235, 230, 0.14)",
          opacity: down ? 0.75 * opacity : 0,
        }}
      />
    );
  }
  // Small, subtle arrow (about 2/3 of a system cursor), slightly translucent.
  return (
    <svg
      width={17}
      height={21}
      viewBox="0 0 26 32"
      style={{ position: "absolute", left: x - 1, top: y - 1, opacity: 0.82 * opacity, transform: `scale(${down ? 0.88 : 1})`, transformOrigin: "2px 2px", filter: "drop-shadow(0 1px 3px rgba(0,0,0,.5))" }}
    >
      <path d="M3 2 L3 25 L9 19.5 L13 28.5 L17 26.8 L13 18 L21 18 Z" fill={C.text} stroke={C.bg} strokeWidth={1.6} strokeLinejoin="round" />
    </svg>
  );
};

/** Plays source frames [from, to) of a take starting at scene second `at`; optionally holds the last frame until `holdTo`. */
export const Shot: React.FC<{ take: string; at: number; src: [number, number]; holdTo?: number; fadeIn?: number }> = ({ take, at, src, holdTo, fadeIn = 0 }) => {
  const len = src[1] - src[0];
  const holdLen = holdTo !== undefined ? Math.max(0, sec(holdTo) - sec(at) - len) : 0;
  return (
    <>
      <Sequence from={sec(at)} durationInFrames={len} layout="none">
        <ShotInner take={take} start={src[0]} fadeIn={fadeIn} />
      </Sequence>
      {holdLen > 0 && (
        <Sequence from={sec(at) + len} durationInFrames={holdLen} layout="none">
          <Freeze frame={0}>
            <ShotInner take={take} start={src[1] - 1} fadeIn={0} />
          </Freeze>
        </Sequence>
      )}
    </>
  );
};

const ShotInner: React.FC<{ take: string; start: number; fadeIn: number }> = ({ take, start, fadeIn }) => {
  const frame = useCurrentFrame();
  const d = TAKES[take];
  const { width, height } = d.viewport;
  const i = Math.min(d.cursor.length - 1, start + frame);
  const c = d.cursor[i];
  const opacity = fadeIn ? interpolate(frame, [0, fadeIn], [0, 1], { extrapolateRight: "clamp" }) : 1;
  return (
    <div style={{ position: "absolute", left: 0, top: 0, width, height, opacity, background: C.bg }}>
      <OffthreadVideo src={staticFile(`footage/${take}.mp4`)} trimBefore={start} muted style={{ position: "absolute", left: 0, top: 0, width, height }} />
      {c && <Pointer x={c[0]} y={c[1]} down={c[2] === 1} touch={d.touch} opacity={cursorOpacity(d.cursor, i)} />}
    </div>
  );
};

// ---------------------------------------------------------------- phone

export const Phone: React.FC<{ w: number; h: number; x: number; y: number; children: React.ReactNode; style?: React.CSSProperties }> = ({ w, h, x, y, children, style }) => (
  <div
    style={{
      position: "absolute",
      left: x,
      top: y,
      width: w,
      height: h,
      padding: 10,
      borderRadius: R.panel,
      background: C.raised,
      border: `1px solid ${C.borderStrong}`,
      boxShadow: `${SHADOW_HERO}, inset 0 0 0 1px ${C.hairline}`,
      ...style,
    }}
  >
    <div style={{ position: "relative", width: "100%", height: "100%", borderRadius: R.cardLg, overflow: "hidden", background: C.bg, border: `1px solid ${C.hairline}` }}>{children}</div>
  </div>
);

// ---------------------------------------------------------------- type

/** Word-by-word reveal: each word rises in over 9 frames, 7 frames (233 ms) apart. `at` in scene seconds. */
export const Words: React.FC<{ text: string; at: number; accent?: string; style?: React.CSSProperties; gap?: number }> = ({ text, at, accent, style, gap = 7 }) => {
  const frame = useCurrentFrame();
  const accentWords = accent ? accent.split(" ") : [];
  const words = text.split(" ");
  const accentFrom = words.length - accentWords.length;
  return (
    <span style={style}>
      {words.map((w, i) => {
        const t0 = sec(at) + i * gap;
        const p = interpolate(frame, [t0, t0 + 9], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: easeOutSoft });
        const isAccent = accent && i >= accentFrom;
        return (
          <span
            key={i}
            style={{
              display: "inline-block",
              opacity: p,
              transform: `translateY(${(1 - p) * 14}px)`,
              marginRight: i < words.length - 1 ? "0.25em" : 0,
              ...(isAccent ? { fontFamily: SERIF, fontStyle: "italic", fontWeight: 400, letterSpacing: "-0.01em" } : {}),
            }}
          >
            {w}
          </span>
        );
      })}
    </span>
  );
};

/** Counts 0 -> to between scene seconds `at` and `end` (it lands on `end`). Nothing is shown before
 * `at`: no early "0/6". */
export const CountUp: React.FC<{ to: number; of: number; at: number; end: number; style?: React.CSSProperties }> = ({ to, of, at, end, style }) => {
  const frame = useCurrentFrame();
  const p = interpolate(frame, [sec(at), sec(end)], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }); // steady, like counting aloud
  const show = interpolate(frame, [sec(at) - 1, sec(at) + 3], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const n = frame >= sec(end) ? to : Math.min(to - 1, Math.floor(p * to));
  return (
    <span style={{ fontVariantNumeric: "tabular-nums", opacity: show, display: "inline-block", transform: `translateY(${(1 - show) * 10}px)`, ...style }}>
      {n}/{of}
    </span>
  );
};

export const Fade: React.FC<{ at: number; dur?: number; children: React.ReactNode; rise?: number; style?: React.CSSProperties; out?: number }> = ({ at, dur = 0.3, children, rise = 0, style, out }) => {
  const frame = useCurrentFrame();
  let p = interpolate(frame, [sec(at), sec(at + dur)], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: easeOutSoft });
  if (out !== undefined) p *= interpolate(frame, [sec(out), sec(out + dur)], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return <div style={{ opacity: p, transform: `translateY(${(1 - p) * rise}px)`, ...style }}>{children}</div>;
};

// ---------------------------------------------------------------- brand

/** components/ui/LogoMark.tsx: two concentric circles with a red centre dot. */
export const LogoMark: React.FC<{ size: number }> = ({ size }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="none">
    <circle cx="12" cy="12" r="10.25" stroke={C.text} strokeWidth="1.5" />
    <circle cx="12" cy="12" r="5.5" stroke={C.text} strokeWidth="1.5" />
    <circle cx="12" cy="12" r="2" fill={C.red} />
  </svg>
);

/** QR code (uqr, same library as the site's Telegram section): dark modules on the light text colour. */
export const Qr: React.FC<{ value: string; size: number }> = ({ value, size }) => {
  const svg = renderSVG(value, { border: 2, whiteColor: C.text, blackColor: C.bg });
  return (
    <div style={{ width: size, height: size, borderRadius: R.control, overflow: "hidden", background: C.text }}>
      <img src={`data:image/svg+xml;utf8,${encodeURIComponent(svg)}`} width={size} height={size} style={{ display: "block", imageRendering: "pixelated" }} />
    </div>
  );
};

// ---------------------------------------------------------------- captions + sound

export const Caption: React.FC<{ text: string }> = ({ text }) => (
  <AbsoluteFill style={{ justifyContent: "flex-end", alignItems: "center", paddingBottom: 64, pointerEvents: "none" }}>
    <div
      style={{
        maxWidth: 1480,
        padding: "14px 30px 16px",
        borderRadius: R.control,
        background: "rgba(11, 12, 14, 0.82)",
        border: `1px solid ${C.border}`,
        color: C.text,
        fontFamily: SANS,
        fontWeight: 500,
        fontSize: 42,
        lineHeight: 1.3,
        letterSpacing: "-0.01em",
        textAlign: "center",
      }}
    >
      {text}
    </div>
  </AbsoluteFill>
);

export const Sfx: React.FC<{ at: number; kind: "tick" | "stamp"; volume?: number }> = ({ at, kind, volume }) => (
  <Sequence from={at} durationInFrames={kind === "tick" ? 4 : 18} layout="none">
    <Audio src={staticFile(`sfx/${kind}.wav`)} volume={volume ?? (kind === "tick" ? 0.32 : 0.62)} />
  </Sequence>
);

export const Eyebrow: React.FC<{ children: React.ReactNode; size?: number; color?: string }> = ({ children, size = 18, color = C.subtle }) => (
  <div style={{ ...label(size), color }}>{children}</div>
);

export { MONO, SANS, SERIF };
