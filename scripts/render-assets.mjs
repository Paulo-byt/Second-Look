/**
 * node scripts/render-assets.mjs [http://localhost:3000]
 *
 * Renders the image assets from the dev-only pages (app/brand-assets/*) in headless Chrome,
 * so they use the real fonts and design tokens: the Open Graph / X card, the app icons, the
 * favicon and the Telegram bot photo. Needs `npm run dev` running and Chrome installed
 * (CHROME_PATH to override). Writes:
 *   app/opengraph-image.png, app/twitter-image.png (1200x630)
 *   app/apple-icon.png (180), app/favicon.ico (16 + 32, from app/icon.svg)
 *   public/icon-192.png, public/icon-512.png (web manifest)
 *   docs/telegram-bot-photo.png (512, for BotFather)
 */
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const BASE = process.argv[2] ?? "http://localhost:3000";
const CHROME = process.env.CHROME_PATH ?? "C:/Program Files/Google/Chrome/Application/chrome.exe";
const PORT = 9351;
const profile = mkdtempSync(join(tmpdir(), "render-assets-"));
const chrome = spawn(CHROME, ["--headless=new", `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, "--no-first-run", "--hide-scrollbars", "about:blank"], { stdio: "ignore" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let ver;
for (let i = 0; i < 100 && !ver; i++) {
  try {
    ver = await (await fetch(`http://127.0.0.1:${PORT}/json/version`)).json();
  } catch {
    await sleep(200);
  }
}
const ws = new WebSocket(ver.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener("open", r));
let id = 0;
const pending = new Map();
const listeners = [];
ws.addEventListener("message", (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) {
    const { res, rej } = pending.get(m.id);
    pending.delete(m.id);
    if (m.error) rej(new Error(JSON.stringify(m.error)));
    else res(m.result);
  } else listeners.forEach((l) => l(m));
});
const send = (method, params = {}, sessionId) =>
  new Promise((res, rej) => {
    const i = ++id;
    pending.set(i, { res, rej });
    ws.send(JSON.stringify({ id: i, method, params, sessionId }));
  });
const { targetId } = await send("Target.createTarget", { url: "about:blank" });
const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
const s = (m, p) => send(m, p, sessionId);
await s("Page.enable");

async function render(url, width, height, scale) {
  await s("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: scale, mobile: false });
  const loaded = new Promise((r) => listeners.push((m) => m.sessionId === sessionId && m.method === "Page.loadEventFired" && r()));
  await s("Page.navigate", { url });
  await loaded;
  await s("Runtime.evaluate", { expression: "document.fonts.ready", awaitPromise: true });
  await sleep(400);
  // The dev server's floating indicator isn't part of the asset.
  await s("Runtime.evaluate", { expression: "document.querySelectorAll('nextjs-portal').forEach((e) => e.remove())" });
  const shot = await s("Page.captureScreenshot", { format: "png", clip: { x: 0, y: 0, width, height, scale: 1 } });
  return Buffer.from(shot.data, "base64");
}

/** An .ico holding PNG images (supported by every current browser). */
function ico(images) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  let offset = 6 + 16 * images.length;
  const entries = images.map(({ size, png }) => {
    const e = Buffer.alloc(16);
    e.writeUInt8(size >= 256 ? 0 : size, 0);
    e.writeUInt8(size >= 256 ? 0 : size, 1);
    e.writeUInt16LE(1, 4); // colour planes
    e.writeUInt16LE(32, 6); // bits per pixel
    e.writeUInt32LE(png.length, 8);
    e.writeUInt32LE(offset, 12);
    offset += png.length;
    return e;
  });
  return Buffer.concat([header, ...entries, ...images.map((i) => i.png)]);
}

try {
  const og = await render(`${BASE}/brand-assets/og`, 1200, 630, 1);
  writeFileSync("app/opengraph-image.png", og);
  writeFileSync("app/twitter-image.png", og);

  const logo = (px) => render(`${BASE}/brand-assets/logo`, 512, 512, px / 512);
  writeFileSync("docs/telegram-bot-photo.png", await logo(512));
  writeFileSync("public/icon-512.png", await logo(512));
  writeFileSync("public/icon-192.png", await logo(192));
  writeFileSync("app/apple-icon.png", await logo(180));

  // Favicon: the rounded-square app/icon.svg (heavier strokes, made for small sizes).
  const svg = readFileSync("app/icon.svg", "utf8");
  const page = (px) => `data:text/html,${encodeURIComponent(`<html><body style="margin:0;background:transparent">${svg.replace("<svg ", `<svg width="${px}" height="${px}" `)}</body></html>`)}`;
  await s("Emulation.setDefaultBackgroundColorOverride", { color: { r: 0, g: 0, b: 0, a: 0 } });
  const fav = [];
  for (const px of [16, 32]) fav.push({ size: px, png: await render(page(px), px, px, 1) });
  writeFileSync("app/favicon.ico", ico(fav));
  console.info("Wrote app/opengraph-image.png, app/twitter-image.png, app/apple-icon.png, app/favicon.ico, public/icon-192.png, public/icon-512.png, docs/telegram-bot-photo.png");
} finally {
  ws.close();
  chrome.kill();
  await sleep(300);
  try {
    rmSync(profile, { recursive: true, force: true });
  } catch {
    /* Chrome may still hold the profile for a moment */
  }
}
