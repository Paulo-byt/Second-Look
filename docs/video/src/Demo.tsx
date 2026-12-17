import React from "react";
import { AbsoluteFill, Audio, Sequence, interpolate, staticFile } from "remotion";
import timing from "../public/vo/timing.json";
import { Caption } from "./components";
import { S1, S2, S3, S4, S5, S6, S7 } from "./Scenes";
import { buildTimeline, FPS } from "./timeline.js";
import { C } from "./theme";

export const TL = buildTimeline(timing);
const SCENES: Record<string, React.FC<{ lead: number; vo: (typeof TL.scenes)[number]["vo"] }>> = { S1, S2, S3, S4, S5, S6, S7 };

/** Ambient bed: very quiet, ducked under the voice (250 ms down, 500 ms back up), faded at both ends. */
function ambientVolume(f: number) {
  const BASE = 0.14;
  const DUCKED = 0.05;
  let duck = 0;
  for (const [a, b] of TL.speech) {
    if (f >= a - 8 && f <= b + 15) {
      const inP = interpolate(f, [a - 8, a], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
      const outP = interpolate(f, [b, b + 15], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
      duck = Math.max(duck, Math.min(inP, outP));
    }
  }
  const edges = interpolate(f, [0, FPS, TL.total - 45, TL.total], [0, 1, 1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return (BASE - (BASE - DUCKED) * duck) * edges;
}

export const Demo: React.FC<{ captions?: boolean }> = ({ captions = true }) => (
  <AbsoluteFill style={{ background: C.bg }}>
    {TL.scenes.map((s) => {
      const Scene = SCENES[s.id];
      return (
        <Sequence key={s.id} from={s.from} durationInFrames={s.dur} name={s.id}>
          <Scene lead={s.leadF / FPS} vo={s.vo} />
          <Sequence from={s.leadF} durationInFrames={s.voF} name={`${s.id} voice`} layout="none">
            <Audio src={staticFile(`vo/${s.id}.wav`)} />
          </Sequence>
        </Sequence>
      );
    })}
    <Audio src={staticFile("sfx/ambient.wav")} volume={ambientVolume} />
    {captions &&
      TL.captions.map((c, i) => (
        <Sequence key={i} from={c.from} durationInFrames={Math.max(1, c.to - c.from)} name={`caption ${i + 1}`} layout="none">
          <Caption text={c.text} />
        </Sequence>
      ))}
  </AbsoluteFill>
);
