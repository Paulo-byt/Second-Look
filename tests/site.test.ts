import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import sitemap from "@/app/sitemap";
import { footerColumns, NAV_LINKS } from "@/components/site/links";
import { arrivalIndex, checkState, litHighlights, scanning } from "@/lib/check/choreo";
import { CACHE_VERSION, SAMPLE_EXAMPLE_ID, storedExample, storedExampleDefanged } from "@/lib/check/example-cache";
import { CHIP_EXAMPLES, EXAMPLES, exampleFromSearch } from "@/lib/check/examples";
import { REPLAY_TOTAL_MS, replayEvents, replaySchedule } from "@/lib/check/replay";
import type { CheckView } from "@/lib/check/view";
import { applyEvent, EMPTY_VIEW } from "@/lib/check/view";
import { FAQ, FAQ_PREVIEW_IDS, faqJsonLd, faqStructuredData } from "@/lib/content/faq";
import { SCAMS } from "@/lib/content/scams";
import { DEMO_LINKS } from "@/lib/demo/links";
import { snapshotStats } from "@/lib/demo/stats";
import { SHARE_FIXED_TEXT, shareCardContent, shareCardLines } from "@/lib/share/card";
import { PUBLIC_SITE_URL } from "@/lib/site";
import { sameAmount } from "@/lib/labels";
import { nextTab } from "@/lib/tabs";
import { SCAM_TYPES } from "@/lib/verdict/scam-type";

const read = (p: string) => readFileSync(p, "utf8");

/** Every stored example, with the events a replay sends. */
const stored = EXAMPLES.map((e) => ({ example: e, result: storedExample(e.id)! }));

describe("stored examples (chips + scam guide)", () => {
  it("every example has a stored result for the current prompt versions", () => {
    expect(EXAMPLES.length).toBe(8);
    expect(read("data/examples-cache.json")).toContain(`"version": "${CACHE_VERSION}"`);
    for (const { example, result } of stored) expect(result, example.id).toBeTruthy();
  });

  it("chips are a subset; the guide's examples are all stored", () => {
    expect(CHIP_EXAMPLES.length).toBe(4);
    expect(CHIP_EXAMPLES.every((c) => EXAMPLES.includes(c))).toBe(true);
    for (const s of SCAMS) expect(EXAMPLES.map((e) => e.id), s.id).toContain(s.exampleId);
  });

  it("the chips are four real-link or no-link examples; BVN stays a guide topic only (no live BVN link in the feeds)", () => {
    expect(CHIP_EXAMPLES.map((c) => c.id)).toEqual(["courier-fee", "mum-new-number", "paypal-limited", "job-upfront-fee"]);
    expect(CHIP_EXAMPLES.find((c) => c.id === "paypal-limited")?.label).toBe("Account limited alert");
    expect(EXAMPLES.some((e) => e.id === "bvn-suspended")).toBe(false);
    expect(SCAMS.find((s) => s.id === "account-suspension")?.exampleId).toBe("paypal-limited");
  });

  it("one tap on a chip loads the example into the box and runs it", () => {
    const src = read("components/checker/Checker.tsx");
    const pick = src.slice(src.indexOf("function pickExample"), src.indexOf("function checkAnother"));
    expect(pick).toContain("setText(exampleText)");
    expect(pick).toContain("void check(exampleText, null)");
  });

  it("?example=<id> loads that example; anything else loads nothing", () => {
    expect(exampleFromSearch("?example=courier-fee")?.id).toBe("courier-fee");
    expect(exampleFromSearch("?x=1&example=call-forward")?.text).toBe(EXAMPLES.find((e) => e.id === "call-forward")!.text);
    expect(exampleFromSearch("?example=nope")).toBeNull();
    expect(exampleFromSearch("?example=")).toBeNull();
    expect(exampleFromSearch("")).toBeNull();
    // Only built-in examples: a test message that isn't one is never loaded.
    expect(exampleFromSearch("?example=legit-marketing")).toBeNull();
  });

  it("the scam guide's 'Try this example' links point at /?example=<id>", () => {
    const src = read("components/site/ScamGuide.tsx");
    expect(src).toContain("href={`/?example=${s.exampleId}`}");
    expect(new Set(SCAMS.map((s) => s.id)).size).toBe(8);
    expect(new Set(SCAMS.map((s) => s.type))).toEqual(new Set(SCAM_TYPES));
  });

  it("no built-in example a visitor can run or see uses a reserved .example domain", () => {
    for (const { example, result } of stored) {
      expect(example.text, example.id).not.toMatch(/\.example\b|\[\.\]example\b/);
      expect(JSON.stringify(result), example.id).not.toMatch(/\.example\b|\[\.\]example\b/);
    }
  });

  it("the home sample is a real reported phishing link (DHL), shown defanged on the page", () => {
    const sample = storedExample(SAMPLE_EXAMPLE_ID)!;
    expect(sample.verdict).toBe("likely_scam");
    expect(sample.evidence.some((r) => r.kind === "fact" && r.status === "red" && r.name === "Google Safe Browsing")).toBe(true);
    const shown = JSON.stringify(storedExampleDefanged(SAMPLE_EXAMPLE_ID));
    expect(sample.claims.links.length).toBeGreaterThan(0);
    for (const l of sample.claims.links) {
      expect(l.host).not.toMatch(/\.example$/);
      expect(shown).not.toContain(l.host);
      expect(shown).toContain(l.host.replace(/\./g, "[.]"));
    }
    // No reported phishing host appears ready to click or copy; the official site stays readable.
    for (const l of DEMO_LINKS.filter((d) => d.kind !== "official")) expect(shown).not.toContain(new URL(l.url).hostname);
    expect(shown).toContain("dhl.com");
    expect(shown).not.toContain("hxxps://dhl");
  });
});

describe("the second look (choreography from streamed events only)", () => {
  const { result } = stored.find((s) => s.example.id === "courier-fee")!;
  const events = replayEvents(result);
  const views: CheckView[] = [];
  let v = EMPTY_VIEW;
  for (const e of events) views.push((v = applyEvent(v, e)));

  it("scans only while the message is being read", () => {
    expect(scanning(EMPTY_VIEW)).toBe(true);
    const afterReading = views[events.findIndex((e) => e.type === "reading")];
    expect(scanning(afterReading)).toBe(false);
  });

  it("phrases light up only when an evidence row about them has arrived, and all by the verdict", () => {
    const afterReading = views[events.findIndex((e) => e.type === "reading")];
    expect(afterReading.highlights.length).toBeGreaterThan(0);
    expect(litHighlights(afterReading).every((x) => !x)).toBe(true);
    const firstLit = views.findIndex((x) => litHighlights(x).some(Boolean));
    expect(events[firstLit].type).toBe("check");
    const atVerdict = views[events.findIndex((e) => e.type === "verdict")];
    expect(litHighlights(atVerdict).every(Boolean)).toBe(true);
  });

  it("checks go pending -> running -> done as the stream says", () => {
    const planIdx = events.findIndex((e) => e.type === "plan");
    const planned = views[planIdx];
    const entry = planned.trace[0];
    expect(checkState(entry, planned)).toBe("pending");
    const running = views[events.findIndex((e, i) => i > planIdx && e.type === "stage" && e.stage === "checking")];
    expect(checkState(entry, running)).toBe("running");
    const done = views[events.findIndex((e) => e.type === "check" && e.entry.id === entry.id)];
    expect(checkState(entry, done)).toBe("done");
    // A follow-up check isn't running while round 1 runs.
    expect(checkState({ ...entry, id: "x", round: 2 }, running)).toBe("pending");
  });

  it("rows from one check stagger in order", () => {
    const trace = [{ id: "t1", tool: "follow_link" as const, target: "x", round: 1 as const, always: true, evidenceIds: ["e1", "e2"] }];
    expect(arrivalIndex("e1", trace)).toBe(0);
    expect(arrivalIndex("e2", trace)).toBe(1);
    expect(arrivalIndex("e9", trace)).toBe(0);
  });

  it("a stored example replays the same events compressed to about 3 seconds, verdict last", () => {
    for (const { example, result: r } of stored) {
      const ev = replayEvents(r);
      const total = replaySchedule(ev).reduce((a, b) => a + b, 0);
      expect(total, example.id).toBeGreaterThan(REPLAY_TOTAL_MS * 0.75);
      expect(total, example.id).toBeLessThan(REPLAY_TOTAL_MS * 1.25);
      const types = ev.map((e) => e.type);
      expect(types.lastIndexOf("check")).toBeLessThan(types.indexOf("verdict"));
      expect(types.at(-1)).toBe("result");
    }
  });

  it("reduced motion: no sweep, no scale, no pulse; appearing things fade", () => {
    const css = read("app/globals.css");
    const block = css.slice(css.indexOf("@media (prefers-reduced-motion: reduce)"));
    const first = block.slice(0, block.indexOf("@media", 10));
    expect(first).toMatch(/\.scan-line\s*\{\s*display:\s*none !important;/);
    expect(first).toMatch(/\.animate-stamp,\s*\.animate-rise,\s*\.animate-tick\s*\{\s*animation:\s*var\(--animate-fade\) !important;/);
    expect(first).toMatch(/\.animate-phrase-pulse\s*\{\s*animation:\s*none !important;/);
    // The fade itself has no transform.
    const fade = css.slice(css.indexOf("@keyframes fade"), css.indexOf("@keyframes scan"));
    expect(fade).not.toContain("transform");
    // The verdict lands with the stamp; the result view never waits on a timer to show state.
    expect(read("components/ui/VerdictBanner.tsx")).toContain('"animate-stamp"');
    expect(read("components/checker/ResultView.tsx")).not.toMatch(/setTimeout\([^)]*set(View|State)/);
  });
});

describe("steps tabs keyboard", () => {
  it("arrows move and wrap, Home/End jump, other keys are ignored", () => {
    expect(nextTab("ArrowRight", 0, 5)).toBe(1);
    expect(nextTab("ArrowDown", 4, 5)).toBe(0);
    expect(nextTab("ArrowLeft", 0, 5)).toBe(4);
    expect(nextTab("ArrowUp", 2, 5)).toBe(1);
    expect(nextTab("Home", 3, 5)).toBe(0);
    expect(nextTab("End", 0, 5)).toBe(4);
    expect(nextTab("Enter", 0, 5)).toBeNull();
    expect(nextTab("a", 0, 5)).toBeNull();
    expect(nextTab("ArrowRight", 0, 0)).toBeNull();
  });

  it("uses the tabs pattern with no auto-advance", () => {
    const src = read("components/site/home/StepTabs.tsx");
    for (const s of ['role="tablist"', 'role="tab"', 'role="tabpanel"', "aria-selected", "aria-controls", "tabIndex={selected ? 0 : -1}"]) expect(src).toContain(s);
    expect(src).not.toMatch(/setInterval|setTimeout/);
  });
});

describe("share card: no message text", () => {
  it("contains only labels, fixed wording, the defanged domain and the site", () => {
    for (const { example, result: r } of stored) {
      const card = shareCardContent(r);
      const lines = shareCardLines(card);
      const hosts = r.claims.links.map((l) => l.host.toLowerCase().replace(/^www\./, "").replace(/\./g, "[.]"));
      for (const line of lines) {
        // Every line is fixed wording, the site, or the link's domain (defanged): nothing else.
        if (line === card.site) continue;
        if (line === card.domain) {
          expect(hosts).toContain(line);
          continue;
        }
        expect(SHARE_FIXED_TEXT.has(line), `${example.id}: "${line}"`).toBe(true);
        // No numbers (amounts, phone numbers, codes, account digits).
        expect(line, `${example.id}: "${line}"`).not.toMatch(/\d/);
      }
      for (const h of r.highlights) expect(lines.join("\n")).not.toContain(h.quote);
      for (const p of r.claims.phoneNumbers) expect(lines.join("\n")).not.toContain(p.raw);
      if (r.claims.claimedSender.name) expect(lines.join("\n")).not.toContain(r.claims.claimedSender.name);
      expect(card.site).toBe(PUBLIC_SITE_URL.replace("https://", ""));
      if (card.domain) expect(card.domain).toContain("[.]");
    }
  });

  it("names the scam and the top flag for the investment testimony", () => {
    const r = storedExample("usdt-miner-testimony")!;
    const card = shareCardContent(r);
    expect(card.verdictLabel).toBe("Suspicious");
    expect(card.scamType).toBe("Fake investment payouts");
    expect(card.topFlag).toBeTruthy();
    expect(card.domain).toBe("minecoree[.]com");
  });

  it("the renderer draws only the content object", () => {
    const src = read("components/checker/WarnSomeone.tsx");
    const draw = src.slice(src.indexOf("async function drawCard(card: ShareCardContent)"), src.indexOf("export function WarnSomeone"));
    expect(draw.length).toBeGreaterThan(500);
    expect(draw).not.toMatch(/\b(view|result|claims|evidence|highlights?|quotes?|finding)\b/);
    // Every string it draws is a card field or one of the fixed chrome strings.
    for (const literal of draw.match(/fillText\("([^"]+)"/g) ?? []) expect(SHARE_FIXED_TEXT.has(literal.slice(10, -1)), literal).toBe(true);
  });
});

describe("FAQ", () => {
  it("has the FAQPage structured data for every question", () => {
    const data = faqStructuredData();
    expect(data["@type"]).toBe("FAQPage");
    expect(data.mainEntity).toHaveLength(FAQ.length);
    for (const q of data.mainEntity) {
      expect(q["@type"]).toBe("Question");
      expect(q.acceptedAnswer["@type"]).toBe("Answer");
      expect(q.acceptedAnswer.text.length).toBeGreaterThan(40);
    }
    const json = faqJsonLd();
    expect(json).not.toContain("<");
    expect(JSON.parse(json)).toEqual(data);
    expect(read("app/faq/page.tsx")).toContain('type="application/ld+json"');
  });

  it("deep-linkable ids are unique; the preview uses real ones", () => {
    const ids = FAQ.map((q) => q.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of FAQ_PREVIEW_IDS) expect(ids).toContain(id);
    expect(ids).toContain("already-acted");
  });

  it("'already clicked or paid' gives generic steps: no phone numbers, never 'safe'", () => {
    const acted = FAQ.find((q) => q.id === "already-acted")!.answer.join(" ");
    expect(acted).not.toMatch(/\+?\d[\d\s-]{6,}\d/);
    expect(acted).toMatch(/recover/i);
    for (const q of FAQ) expect((q.answer.join(" ") + q.question).replace(/Safe Browsing/g, "")).not.toMatch(/\bsafe\b|\blegit\b|definitely real/i);
  });
});

describe("routing", () => {
  const pageFor = (href: string) => {
    const path = href.split("#")[0];
    return path === "/" || path === "" ? "app/page.tsx" : `app${path}/page.tsx`;
  };
  const homeAnchors = ["check", "how-it-works", "telegram", "limits", "faq", "scam-guide"];

  it("every page exists, is in the sitemap and has its own title and description", () => {
    const urls = sitemap().map((e) => new URL(e.url).pathname);
    for (const p of ["/how-it-works", "/scams", "/faq", "/about", "/privacy"]) {
      expect(existsSync(pageFor(p)), p).toBe(true);
      expect(urls).toContain(p);
      const src = read(pageFor(p));
      expect(src).toMatch(/title: "[^"]+"/);
      expect(src).toContain("description");
      expect(src).toContain(`canonical: "${p}"`);
    }
  });

  it("nav and footer links go to pages or home anchors that exist", () => {
    const home = [read("app/page.tsx"), read("components/checker/Checker.tsx"), read("components/site/home/HomeSections.tsx"), read("components/site/home/Steps.tsx"), read("components/site/Limits.tsx")].join("\n");
    const links = [...NAV_LINKS, ...footerColumns("Example_bot").flatMap((c) => c.links)];
    expect(NAV_LINKS).toHaveLength(4);
    for (const l of links) {
      if (/^https?:/.test(l.href)) continue;
      expect(existsSync(pageFor(l.href)), l.href).toBe(true);
      const hash = l.href.split("#")[1];
      if (hash && pageFor(l.href) === "app/page.tsx") {
        expect(homeAnchors).toContain(hash);
        expect(home, hash).toMatch(new RegExp(`id(=|: )"${hash}"`));
      }
      if (hash && l.href.startsWith("/faq")) expect(FAQ.map((q) => q.id)).toContain(hash);
    }
  });

  it("the announcement bar's dismissal key matches the pre-paint script", () => {
    expect(read("app/layout.tsx")).toContain('localStorage.getItem("sl-announce-dismissed")');
    expect(read("components/site/AnnouncementBar.tsx")).toContain('ANNOUNCE_KEY = "sl-announce-dismissed"');
  });
});

describe("stats strip", () => {
  it("comes only from the dated snapshot", () => {
    const s = snapshotStats()!;
    expect(s).toMatchObject({ phishing: 6, flagged: 6, onGoogleList: 4, official: 2, officialMatched: 2 });
    expect(s.takenAt).toMatch(/^2026-12-16/);
  });
});

describe("review fixes (Phase 4.6)", () => {
  it("an amount is shown once when the raw text already states it", () => {
    expect(sameAmount("₦850", 850)).toBe(true);
    expect(sameAmount("NGN45,000.00", 45000)).toBe(true);
    expect(sameAmount("₦350,000.00", 350000)).toBe(true);
    // Shorthand still gets the formatted amount beside it.
    expect(sameAmount("15k", 15000)).toBe(false);
    expect(sameAmount("fifty thousand naira", 50000)).toBe(false);
    expect(sameAmount("₦850", null)).toBe(false);
  });

  it("the nav keeps one height while scrolling (nothing below it jumps)", () => {
    const src = read("components/site/SiteNav.tsx");
    expect(src).not.toMatch(/scrolled \? "h-/);
    expect(src).not.toContain("transition-[height]");
    expect(src).toContain("data-site-nav");
  });

  it("every finished result ends with 'Check another message'", () => {
    const src = read("components/checker/ResultView.tsx");
    expect(src).toMatch(/view\.complete && onAnother[\s\S]{0,400}Check another message/);
    expect(read("components/checker/Checker.tsx")).toContain("onAnother={checkAnother}");
  });

  it("credits name every outside service and tool, Claude Code included", () => {
    const src = read("components/site/SiteFooter.tsx");
    for (const c of ["Gemini", "Google Safe Browsing", "RDAP", "Wikidata", "OpenPhish", "phishunt.io", "Claude Code"]) expect(src).toContain(`"${c}"`);
  });
});
