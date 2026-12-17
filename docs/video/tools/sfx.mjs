// Sound design for the demo video, synthesised from code (no downloaded audio, no licences):
//   tick.wav    a soft, short tick when a check resolves
//   stamp.wav   a low, soft thud when a verdict lands
//   ambient.wav a very quiet low tone under the whole video (ducked under the voice in the mix)
//
//   node tools/sfx.mjs [ambientSeconds]
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "public", "sfx");
const SR = 48000;

function wav(file, samples) {
  const data = Buffer.alloc(samples.length * 2);
  samples.forEach((v, i) => data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32767), i * 2));
  const h = Buffer.alloc(44);
  h.write("RIFF", 0);
  h.writeUInt32LE(36 + data.length, 4);
  h.write("WAVEfmt ", 8);
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20);
  h.writeUInt16LE(1, 22);
  h.writeUInt32LE(SR, 24);
  h.writeUInt32LE(SR * 2, 28);
  h.writeUInt16LE(2, 32);
  h.writeUInt16LE(16, 34);
  h.write("data", 36);
  h.writeUInt32LE(data.length, 40);
  fs.writeFileSync(path.join(OUT, file), Buffer.concat([h, data]));
}

// Deterministic noise, so every render is identical.
let seed = 7;
const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32) * 2 - 1;

function normalise(x, peak) {
  const m = x.reduce((a, v) => Math.max(a, Math.abs(v)), 0) || 1;
  return x.map((v) => (v / m) * peak);
}

function tick() {
  const n = Math.round(0.05 * SR);
  const out = new Float64Array(n);
  let lp = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const env = Math.exp(-t / 0.007);
    lp += 0.25 * (rand() - lp); // softened noise for the attack
    const body = 0.7 * Math.sin(2 * Math.PI * 1750 * t) + 0.25 * Math.sin(2 * Math.PI * 2950 * t);
    out[i] = env * body + Math.exp(-t / 0.0015) * lp * 0.6;
  }
  return normalise(Array.from(out), 0.5);
}

function stamp() {
  const n = Math.round(0.55 * SR);
  const out = new Float64Array(n);
  let phase = 0;
  let lp = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const f = 48 + 72 * Math.exp(-t / 0.045); // pitch drops 120 -> 48 Hz
    phase += (2 * Math.PI * f) / SR;
    const env = (1 - Math.exp(-t / 0.003)) * Math.exp(-t / 0.13);
    lp += 0.04 * (rand() - lp); // low, dull noise for the "paper" contact
    out[i] = env * (Math.sin(phase) + 0.35 * Math.sin(2 * phase)) + Math.exp(-t / 0.012) * lp * 1.6;
  }
  return normalise(Array.from(out), 0.8);
}

function ambient(seconds) {
  const n = Math.round(seconds * SR);
  const out = new Float64Array(n);
  let brown = 0;
  let lp = 0;
  const tones = [
    [55, 0.32, 0.061],
    [82.41, 0.18, 0.043],
    [110, 0.07, 0.029],
  ];
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    let v = 0;
    for (const [f, a, lfo] of tones) v += a * (0.75 + 0.25 * Math.sin(2 * Math.PI * lfo * t)) * Math.sin(2 * Math.PI * f * t);
    brown = (brown + 0.02 * rand()) * 0.995;
    lp += 0.02 * (brown - lp);
    v += lp * 2.5;
    const fade = Math.min(1, t / 2.5, (seconds - t) / 2.5);
    out[i] = v * Math.max(0, fade);
  }
  return normalise(Array.from(out), 0.5);
}

fs.mkdirSync(OUT, { recursive: true });
const secs = Number(process.argv[2] ?? 100);
wav("tick.wav", tick());
wav("stamp.wav", stamp());
wav("ambient.wav", ambient(secs));
console.log(`wrote tick, stamp, ambient (${secs} s) to ${path.relative(ROOT, OUT)}`);
