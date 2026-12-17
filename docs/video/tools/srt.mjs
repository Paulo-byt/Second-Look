// Write the captions as SubRip, from the same timeline the video burns in (voice-over timing).
//   node tools/srt.mjs <out.srt>
import fs from "node:fs";
import { buildTimeline, srtTime } from "../src/timeline.js";

const timing = JSON.parse(fs.readFileSync(new URL("../public/vo/timing.json", import.meta.url), "utf8"));
const tl = buildTimeline(timing);
const out = tl.captions.map((c, i) => `${i + 1}\n${srtTime(c.from)} --> ${srtTime(c.to)}\n${c.text}\n`).join("\n");
fs.writeFileSync(process.argv[2], out);
console.log(`${tl.captions.length} captions, ${tl.total} frames (${(tl.total / 30).toFixed(3)} s)`);
