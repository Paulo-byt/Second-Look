// Recon: where things are on the production page (desktop), for planning the capture.
import { chromium } from "playwright-core";
import { CHROME, SITE } from "./config.mjs";

const out = process.argv[2];
const browser = await chromium.launch({ executablePath: CHROME });
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
await page.goto(SITE, { waitUntil: "networkidle" });
await page.screenshot({ path: `${out}/home.png` });
const info = await page.evaluate(() => {
  const box = (el) => { const r = el.getBoundingClientRect(); return [Math.round(r.x), Math.round(r.y + scrollY), Math.round(r.width), Math.round(r.height)]; };
  return {
    height: document.documentElement.scrollHeight,
    buttons: [...document.querySelectorAll("button, a")].filter((b) => b.getBoundingClientRect().width > 0).map((b) => [b.tagName, (b.textContent || b.getAttribute("aria-label") || "").trim().slice(0, 40), ...box(b)]).slice(0, 60),
    sections: [...document.querySelectorAll("section, footer, form")].map((s) => [s.id || s.getAttribute("aria-label") || s.getAttribute("aria-labelledby") || s.tagName, ...box(s)]),
  };
});
console.log(JSON.stringify(info));
const chip = page.getByRole("button", { name: /DHL|courier|parcel/i }).first();
console.log("chip:", await chip.textContent());
await chip.click();
await page.waitForTimeout(7000);
await page.screenshot({ path: `${out}/dhl_full.png`, fullPage: true, scale: "css" });
const info2 = await page.evaluate(() => {
  const box = (el) => { const r = el.getBoundingClientRect(); return [Math.round(r.x), Math.round(r.y + scrollY), Math.round(r.width), Math.round(r.height)]; };
  return {
    url: location.href, scrollY, height: document.documentElement.scrollHeight,
    heads: [...document.querySelectorAll("h1,h2,h3,summary,details > *:first-child")].map((h) => [h.tagName, h.textContent.trim().slice(0, 50), ...box(h)]),
    example: [...document.body.innerText.matchAll(/[a-z0-9-]+\.example\b/gi)].map((m) => m[0]),
  };
});
console.log(JSON.stringify(info2));
await browser.close();
