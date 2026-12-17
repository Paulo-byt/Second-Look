// Render chosen frames of the Demo composition as PNGs (one bundle, one browser), for checking.
//   node tools/stills.mjs <outDir> <frame> [frame ...]      (frame may be "N:nocap" to hide captions)
import path from "node:path";
import { fileURLToPath } from "node:url";
import { bundle } from "@remotion/bundler";
import { renderStill, selectComposition } from "@remotion/renderer";
import { CHROME } from "../capture/config.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const [outDir, ...frames] = process.argv.slice(2);
const serveUrl = await bundle({ entryPoint: path.join(ROOT, "src", "index.tsx"), publicDir: path.join(ROOT, "public") });
for (const spec of frames) {
  const [n, flag] = spec.split(":");
  const inputProps = { captions: flag !== "nocap" };
  const composition = await selectComposition({ serveUrl, id: "Demo", inputProps, browserExecutable: CHROME });
  const output = path.join(outDir, `f${String(n).padStart(5, "0")}${flag ? "_" + flag : ""}.png`);
  await renderStill({ composition, serveUrl, frame: Number(n), output, inputProps, browserExecutable: CHROME, overwrite: true });
  console.log(output);
}
