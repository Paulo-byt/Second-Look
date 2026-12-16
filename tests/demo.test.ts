import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { TEST_MESSAGES } from "@/lib/check/examples";
import { DEMO_LINKS, REPORTED_LINKS } from "@/lib/demo/links";
import { snapshotFor } from "@/lib/demo/snapshot";
import { isToolResult } from "@/lib/tools/types";

const raw = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

describe("demo links", () => {
  it("has 4-6 real reported phishing links plus 2 official controls, each with a feed and date", () => {
    const phishing = DEMO_LINKS.filter((l) => l.kind === "phishing");
    expect(phishing.length).toBeGreaterThanOrEqual(4);
    expect(phishing.length).toBeLessThanOrEqual(6);
    expect(DEMO_LINKS.filter((l) => l.kind === "official")).toHaveLength(2);
    for (const l of phishing) {
      expect(["openphish", "phishunt", "urlhaus"]).toContain(l.feed);
      expect(l.fetchedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });

  it.each(["data/demo/links.json", "data/demo/snapshot.json", "data/examples-cache.json", "data/test-messages.json", "data/demo/README.md"])(
    "%s holds no clickable phishing URL",
    (path) => {
      const text = raw(path);
      for (const l of [...DEMO_LINKS.filter((x) => x.kind === "phishing"), ...REPORTED_LINKS]) {
        expect(text).not.toContain(new URL(l.url).hostname);
      }
    },
  );

  it("no source, test, script or doc file holds a phishing hostname in clickable form", () => {
    const hosts = [...DEMO_LINKS.filter((x) => x.kind === "phishing"), ...REPORTED_LINKS].map((l) => new URL(l.url).hostname);
    const files = ["README.md", "CLAUDE.md", ...["docs", "tests", "lib", "scripts", "components", "app"].flatMap((dir) =>
      (readdirSync(new URL(`../${dir}`, import.meta.url), { recursive: true }) as string[])
        .filter((f) => /\.(ts|tsx|md|json|mjs)$/.test(f))
        .map((f) => `${dir}/${f.replace(/\\/g, "/")}`),
    )];
    const offenders = files.filter((f) => hosts.some((h) => raw(f).includes(h)));
    expect(offenders).toEqual([]);
  });

  it("keeps reported scam links (from real messages) defanged, dated and separate from the feed links", () => {
    expect(REPORTED_LINKS.length).toBeGreaterThan(0);
    for (const l of REPORTED_LINKS) {
      expect(l.kind).toBe("reported");
      expect(l.fetchedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(DEMO_LINKS.some((d) => d.id === l.id)).toBe(false);
    }
    expect(raw("data/demo/links.json")).toContain("hxxps://minecoree[.]com");
  });

  it("fills test-message placeholders in memory", () => {
    for (const m of TEST_MESSAGES) expect(m.text).not.toMatch(/\{\{demo:/);
    expect(TEST_MESSAGES.find((m) => m.id === "courier-fee")?.text).toContain(DEMO_LINKS.find((l) => l.id === "dhl-mydhlapp")!.url);
  });
});

describe("demo snapshot", () => {
  it("has dated, valid rows for every phishing link", () => {
    for (const l of DEMO_LINKS.filter((x) => x.kind === "phishing")) {
      const rows = snapshotFor(l.url);
      expect(rows?.length, l.id).toBeGreaterThan(0);
      for (const r of rows!) {
        expect(isToolResult(r)).toBe(true);
        expect(r.checkedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
      }
      expect(rows!.some((r) => r.kind === "fact" && r.status === "red"), l.id).toBe(true);
    }
  });

  it("refangs stored rows in memory", () => {
    const link = DEMO_LINKS.find((l) => l.kind === "phishing")!;
    const rows = snapshotFor(link.url)!;
    expect(rows.map((r) => r.finding).join(" ")).toContain(new URL(link.url).hostname);
  });
});
