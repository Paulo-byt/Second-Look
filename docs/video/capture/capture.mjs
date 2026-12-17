// Frame-exact capture of the production site for the demo video.
//
//   node capture/capture.mjs [take ...]      takes: desk_dhl, desk_pidgin, mob_dhl (default: all)
//
// Each take loads https://getsecond-look.vercel.app in headless Chromium, taps a built-in example
// chip (stored results, so no Gemini quota or network luck), and records one JPEG per 1/30 s of
// virtual time (vt-shim.js), then encodes public/footage/<take>.mp4 and writes
// src/data/<take>.json (cursor track and markers). Nothing on the page is changed or mocked.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import { CHROME, FPS, SITE } from "./config.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SHIM = fs.readFileSync(path.join(ROOT, "capture", "vt-shim.js"), "utf8");
const FRAMES = path.join(ROOT, "capture", "frames");
const FOOTAGE = path.join(ROOT, "public", "footage");
const DATA = path.join(ROOT, "src", "data");
const DT = 1000 / FPS;

const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2); // cubic in-out
const lerp = (a, b, t) => a + (b - a) * t;

class Rig {
  constructor(page, take, { dsf, touch = false }) {
    this.page = page;
    this.take = take;
    this.dsf = dsf;
    this.touch = touch;
    this.dir = path.join(FRAMES, take);
    fs.rmSync(this.dir, { recursive: true, force: true });
    fs.mkdirSync(this.dir, { recursive: true });
    this.n = 0;
    this.camY = 0;
    this.cursor = { x: -100, y: -100, visible: false, down: false };
    this.track = [];
    this.markers = {};
  }

  async freeze(camY) {
    this.camY = camY;
    await this.page.addStyleTag({ content: "html{scroll-behavior:auto!important}*{overflow-anchor:none!important}" });
    await this.page.evaluate((y) => {
      window.__vt.freeze();
      window.__vt.camera(y);
    }, camY);
  }

  async frame() {
    await this.page.evaluate(
      async ([dt, y]) => {
        const vt = window.__vt;
        vt.advance(dt);
        await new Promise((r) => window.__real.setTimeout(r, 0));
        vt.advance(0);
        await new Promise((r) => window.__real.setTimeout(r, 8));
        vt.camera(y);
        vt.syncAnims();
      },
      [DT, this.camY],
    );
    if (this.cursor.visible && !this.touch) await this.page.mouse.move(this.cursor.x, this.cursor.y);
    const file = path.join(this.dir, String(this.n).padStart(5, "0") + ".jpg");
    await this.page.screenshot({ path: file, type: "jpeg", quality: 94 });
    const c = this.cursor;
    this.track.push(c.visible ? [Math.round(c.x), Math.round(c.y), c.down ? 1 : 0] : null);
    this.n++;
  }

  mark(name) {
    this.markers[name] = this.n;
    console.log(`  ${this.take} ${name} @ frame ${this.n} (${(this.n / FPS).toFixed(2)} s)`);
  }

  async hold(sec) {
    for (let i = 0, n = Math.round(sec * FPS); i < n; i++) await this.frame();
  }

  /** Move the camera (document y) and/or the cursor (viewport x, y) together, eased. */
  async move({ cam, cursor }, sec) {
    const y0 = this.camY;
    const c0 = { ...this.cursor };
    if (cursor) this.cursor.visible = true;
    const n = Math.max(1, Math.round(sec * FPS));
    for (let i = 1; i <= n; i++) {
      const t = ease(i / n);
      if (cam !== undefined) this.camY = Math.round(lerp(y0, cam, t));
      if (cursor) {
        // A slight arc, like a hand moving a mouse.
        const arc = Math.sin(Math.PI * t) * Math.min(40, Math.hypot(cursor[0] - c0.x, cursor[1] - c0.y) * 0.08);
        this.cursor.x = lerp(c0.x, cursor[0], t);
        this.cursor.y = lerp(c0.y, cursor[1], t) - arc;
      }
      await this.frame();
    }
  }

  async click() {
    const { x, y } = this.cursor;
    if (this.touch) {
      this.cursor = { x, y, visible: true, down: true };
      await this.page.touchscreen.tap(x, y);
      await this.hold(0.2);
      this.cursor.down = false;
      this.cursor.visible = false;
      return;
    }
    await this.page.mouse.move(x, y);
    this.cursor.down = true;
    await this.page.mouse.down();
    await this.hold(0.1);
    await this.page.mouse.up();
    this.cursor.down = false;
  }

  /** Step frames until fn(page) is true (checked every frame), at most maxSec. */
  async until(fn, maxSec = 12) {
    for (let i = 0; i < maxSec * FPS; i++) {
      if (await this.page.evaluate(fn)) return true;
      await this.frame();
    }
    throw new Error(`${this.take}: timed out waiting for ${fn}`);
  }

  /** Document box of the first element matching selector whose text matches re. */
  async box(selector, re) {
    const b = await this.page.evaluate(
      ([sel, src]) => {
        const rx = src ? new RegExp(src, "i") : null;
        const el = [...document.querySelectorAll(sel)].find((e) => (!rx || rx.test(e.textContent || "")) && e.getBoundingClientRect().height > 0);
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { x: r.x, y: r.y + window.scrollY, w: r.width, h: r.height };
      },
      [selector, re?.source ?? null],
    );
    if (!b) throw new Error(`${this.take}: no element ${selector} ${re ?? ""}`);
    return b;
  }

  async docHeight() {
    return this.page.evaluate(() => document.documentElement.scrollHeight);
  }

  async finish(meta = {}) {
    const vp = this.page.viewportSize();
    const out = path.join(FOOTAGE, `${this.take}.mp4`);
    fs.mkdirSync(FOOTAGE, { recursive: true });
    execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-framerate", String(FPS), "-i", path.join(this.dir, "%05d.jpg"),
      "-c:v", "libx264", "-preset", "slow", "-crf", "14", "-pix_fmt", "yuv420p", "-g", "15", "-movflags", "+faststart", out]);
    fs.rmSync(this.dir, { recursive: true, force: true });
    fs.mkdirSync(DATA, { recursive: true });
    const stream = await this.page.evaluate(() => window.__vt.stream ?? null);
    fs.writeFileSync(
      path.join(DATA, `${this.take}.json`),
      JSON.stringify({ take: this.take, frames: this.n, fps: FPS, viewport: vp, dsf: this.dsf, touch: this.touch, markers: this.markers, stream, ...meta, cursor: this.track }),
    );
    console.log(`  ${this.take}: ${this.n} frames -> ${path.relative(ROOT, out)}`);
  }
}

const VERDICT = () => /Likely scam|Suspicious|No scam signs found|Can.t confirm|Checks incomplete/.test(document.querySelector('[aria-label="Result"] .animate-stamp')?.textContent ?? "");

async function open(browser, { width, height, dsf, mobile = false }) {
  const ctx = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: dsf,
    isMobile: mobile,
    hasTouch: mobile,
    reducedMotion: "no-preference",
    colorScheme: "dark",
    locale: "en-GB",
  });
  await ctx.addInitScript({ content: SHIM });
  const page = await ctx.newPage();
  await page.goto(SITE, { waitUntil: "networkidle" });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(800);
  return { ctx, page };
}

const takes = {
  async desk_dhl(browser) {
    const { ctx, page } = await open(browser, { width: 1920, height: 1080, dsf: 1.5 });
    const r = new Rig(page, "desk_dhl", { dsf: 1.5 });
    await r.freeze(0);
    r.mark("hero");
    await r.hold(1.0);
    r.cursor = { x: 1580, y: 1010, visible: true, down: false };
    await r.move({ cursor: [1190, 610] }, 2.2);
    await r.hold(1.4);
    r.mark("hero_end");
    const chip = await r.box("button", /^Parcel fee text$/);
    const cam1 = 400;
    await r.move({ cam: cam1, cursor: [chip.x + chip.w / 2 + 6, chip.y - cam1 + chip.h / 2 + 4] }, 1.5);
    await r.hold(0.35);
    r.mark("click");
    await r.click();
    await r.hold(0.25);
    const res = await r.box('[aria-label="Result"]');
    r.mark("follow");
    await r.move({ cam: Math.round(res.y - 96), cursor: [1640, 840] }, 1.1);
    await r.until(VERDICT);
    r.mark("verdict");
    await r.hold(2.4);
    const off = await r.box("h3", /official website is/);
    await r.move({ cam: Math.round(off.y - 300), cursor: [off.x + off.w - 30, off.y - (off.y - 300) + 70] }, 1.5);
    r.mark("ev_official");
    await r.hold(3.6);
    const gsb = await r.box("h3", /Google Safe Browsing lists/);
    await r.move({ cam: Math.round(gsb.y - 300), cursor: [gsb.x + gsb.w - 60, 360] }, 1.0);
    r.mark("ev_gsb");
    await r.hold(2.4);
    const look = await r.box("h3", /contains the brand name/);
    await r.move({ cam: Math.round(look.y - 300), cursor: [look.x + look.w - 80, 360] }, 1.0);
    r.mark("ev_lookalike");
    await r.hold(2.6);
    await r.move({ cam: Math.round(off.y - 200), cursor: [1640, 700] }, 1.3);
    r.mark("ev_facts");
    await r.hold(3.8);
    const todo = await r.box("h3", /^What to do$/);
    await r.move({ cam: Math.round(todo.y - 420) }, 1.6);
    r.mark("todo");
    await r.hold(4.0);
    const sum = await r.box("summary", /How Second Look checked this/);
    await r.move({ cam: Math.round(sum.y - 300), cursor: [sum.x + 200, 330] }, 1.6);
    await r.hold(0.3);
    r.mark("trace_click");
    await r.click();
    await r.hold(0.5);
    await r.move({ cam: Math.round(sum.y - 140), cursor: [1640, 760] }, 1.2);
    r.mark("trace");
    await r.move({ cam: Math.round(sum.y + 120) }, 5.0);
    r.mark("trace_end");
    r.cursor.visible = false;
    const tested = await r.box("#tested");
    r.camY = Math.round(tested.y - 330);
    r.mark("stats");
    await r.move({ cam: r.camY + 40 }, 5.0);
    r.mark("stats_end");
    r.camY = (await r.docHeight()) - 1080 - 120;
    r.mark("footer");
    await r.move({ cam: (await r.docHeight()) - 1080 }, 4.0);
    r.mark("end");
    await r.finish();
    await ctx.close();
  },

  async desk_pidgin(browser) {
    const { ctx, page } = await open(browser, { width: 1920, height: 1080, dsf: 1.5 });
    const r = new Rig(page, "desk_pidgin", { dsf: 1.5 });
    await r.freeze(400);
    r.cursor = { x: 1380, y: 760, visible: true, down: false };
    await r.hold(0.4);
    const chip = await r.box("button", /^Pidgin new-number message$/);
    await r.move({ cursor: [chip.x + chip.w / 2 + 6, chip.y - 400 + chip.h / 2 + 4] }, 1.1);
    await r.hold(0.3);
    r.mark("click");
    await r.click();
    await r.hold(0.25);
    const res = await r.box('[aria-label="Result"]');
    r.mark("follow");
    await r.move({ cam: Math.round(res.y - 96), cursor: [1640, 840] }, 1.1);
    await r.until(VERDICT);
    r.mark("verdict");
    await r.hold(3.0);
    const todo = await r.box("h3", /^What to do$/);
    await r.move({ cam: Math.round(todo.y - 380), cursor: [todo.x + 300, 470] }, 1.4);
    r.mark("todo");
    await r.hold(5.0);
    const why = await r.box("h2", /^Why$/);
    await r.move({ cam: Math.round(why.y - 260), cursor: [1640, 760] }, 1.4);
    r.mark("why");
    await r.hold(4.0);
    r.mark("end");
    await r.finish();
    await ctx.close();
  },

  async desk_rules(browser) {
    const { ctx, page } = await open(browser, { width: 1920, height: 1080, dsf: 1.5 });
    const r = new Rig(page, "desk_rules", { dsf: 1.5 });
    const head = await r.box("#how-it-works h2");
    await r.freeze(Math.round(head.y - 260));
    r.mark("rules");
    await r.move({ cam: Math.round(head.y - 200) }, 6.0);
    r.mark("end");
    await r.finish();
    await ctx.close();
  },

  async mob_dhl(browser) {
    const { ctx, page } = await open(browser, { width: 390, height: 844, dsf: 2, mobile: true });
    const r = new Rig(page, "mob_dhl", { dsf: 2, touch: true });
    const chip = await r.box("button", /^Parcel fee text$/);
    const cam0 = Math.round(chip.y - 560);
    await r.freeze(cam0);
    await r.hold(0.6);
    r.cursor = { x: chip.x + chip.w / 2, y: chip.y - cam0 + chip.h / 2, visible: true, down: false };
    r.mark("click");
    await r.click();
    await r.hold(0.3);
    const res = await r.box('[aria-label="Result"]');
    await r.move({ cam: Math.round(res.y - 70) }, 1.0);
    await r.until(VERDICT);
    r.mark("verdict");
    await r.hold(2.5);
    const ev = await r.box("h2", /^Evidence$/);
    await r.move({ cam: Math.round(ev.y - 90) }, 2.0);
    r.mark("evidence");
    await r.move({ cam: Math.round(ev.y + 900) }, 9.0);
    r.mark("end");
    await r.finish();
    await ctx.close();
  },
};

const wanted = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(takes);
const browser = await chromium.launch({ executablePath: CHROME, args: ["--hide-scrollbars", "--force-color-profile=srgb"] });
try {
  for (const name of wanted) {
    const t0 = Date.now();
    console.log(`take ${name}`);
    await takes[name](browser);
    console.log(`  done in ${Math.round((Date.now() - t0) / 1000)} s`);
  }
} finally {
  await browser.close();
}
