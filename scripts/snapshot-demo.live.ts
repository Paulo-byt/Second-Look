/**
 * npm run snapshot:demo: runs every tool on the demo links and saves the results, dated,
 * to data/demo/snapshot.json (defanged). If a phishing site is taken down before the demo,
 * the app shows these stored rows instead, each marked "Checked on <date>".
 * Never opens a page body: the same header-only tools as the app.
 */
import { writeFileSync } from "node:fs";
import { expect, test } from "vitest";
import { defangDeep } from "@/lib/demo/defang";
import { runChecks } from "@/lib/tools/checks";
import { defaultToolDeps } from "@/lib/tools/deps";
import type { ToolResult } from "@/lib/tools/types";
import { claimsForLink, DEMO_LINKS } from "./tool-cases";

test("snapshot demo links", async () => {
  const takenAt = new Date().toISOString();
  const entries: Record<string, { url: string; checkedAt: string; rows: ToolResult[] }> = {};
  for (const link of DEMO_LINKS) {
    const checkedAt = new Date().toISOString();
    const rows = (await runChecks(claimsForLink(link), { deps: defaultToolDeps() })).map((r) => ({ ...r, checkedAt }));
    const reached = rows.some((r) => r.name === "Link destination" && /goes straight to|redirects/.test(r.finding));
    entries[link.id] = { url: link.url, checkedAt, rows };
    console.log(`${link.id.padEnd(24)} ${rows.length} rows${reached ? "" : " (link unreachable now)"}`);
  }
  const file = defangDeep({ takenAt, entries });
  writeFileSync("data/demo/snapshot.json", `${JSON.stringify(file, null, 2)}\n`);
  console.log(`\nWrote data/demo/snapshot.json (${Object.keys(entries).length} links, ${takenAt}), defanged.`);
  expect(Object.keys(entries).length).toBe(DEMO_LINKS.length);
});
