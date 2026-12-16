/**
 * npm run eval:extract: runs data/test-messages.json through the REAL extraction
 * (Gemini + regex) and prints a compact table. Uses about 12 requests of the daily quota.
 * These are our own made-up messages; nothing is stored.
 */
import { expect, test } from "vitest";
import testData from "@/data/test-messages.json";
import { TEST_MESSAGES } from "@/lib/check/examples";
import { refang } from "@/lib/demo/defang";
import { extractMessage } from "@/lib/extract";
import type { Extraction } from "@/lib/extract/types";
import { usageForDay } from "@/lib/usage";

type Expect = {
  language?: string;
  senderType?: string;
  senderName?: string;
  claimKind?: string;
  ussd?: string[];
  linkHosts?: string[];
  phones?: string[];
  actions?: string[];
  amounts?: Array<[string | null, number]>;
  patterns?: string[];
  patternsAtLeast?: number;
  patternsAtMost?: number;
};

const RISKY = ["click_link", "call_number", "pay", "send_money", "share_code", "share_personal_info", "install_app"];
const GAP_MS = 4500; // stay under 15 requests per minute
const BUSY_RETRIES = 2;
const BUSY_WAIT_MS = 20_000;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function misses(x: Extraction, e: Expect): string[] {
  const m: string[] = [];
  const c = x.claims;
  if (e.language && c.language !== e.language) m.push(`language ${c.language}≠${e.language}`);
  if (e.senderType && c.claimedSender.type !== e.senderType) m.push(`sender ${c.claimedSender.type}≠${e.senderType}`);
  if (e.senderName && !(c.claimedSender.name ?? "").toLowerCase().includes(e.senderName.toLowerCase())) m.push(`sender name ${c.claimedSender.name}`);
  if (e.claimKind && c.claimKind !== e.claimKind) m.push(`kind ${c.claimKind}≠${e.claimKind}`);
  for (const u of e.ussd ?? []) if (!c.ussdCodes.some((x) => x.code === u)) m.push(`USSD ${u} missing`);
  if (e.linkHosts) {
    // Expected hosts of real phishing links are stored defanged.
    const got = c.links.map((l) => l.host).sort().join(",");
    if (got !== e.linkHosts.map(refang).sort().join(",")) m.push(`links [${got}]`);
  }
  for (const p of e.phones ?? []) if (!c.phoneNumbers.some((x) => x.e164 === p)) m.push(`phone ${p} missing`);
  if (e.actions) {
    for (const a of e.actions) if (!c.requestedActions.includes(a as never)) m.push(`action ${a} missing`);
    if (e.actions.length === 0) {
      const risky = c.requestedActions.filter((a) => RISKY.includes(a));
      if (risky.length) m.push(`unexpected actions ${risky.join(",")}`);
    }
  }
  for (const [cur, val] of e.amounts ?? []) {
    if (!c.amounts.some((a) => a.value === val && (cur === null || a.currency === cur))) m.push(`amount ${cur ?? "?"} ${val} missing`);
  }
  for (const p of e.patterns ?? []) if (!c.patterns.some((x) => x.type === p)) m.push(`pattern ${p} missing`);
  if (e.patternsAtLeast !== undefined && c.patterns.length < e.patternsAtLeast) m.push(`patterns <${e.patternsAtLeast}`);
  if (e.patternsAtMost !== undefined && c.patterns.length > e.patternsAtMost)
    m.push(`patterns >${e.patternsAtMost}: ${c.patterns.map((p) => p.type).join(",")}`);
  return m;
}

function quotesValid(x: Extraction): boolean {
  return (
    x.highlights.every((h) => x.messageText.includes(h.quote)) &&
    x.claims.patterns.every((p) => x.messageText.includes(p.quote))
  );
}

const pad = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + "…" : s.padEnd(n));
const short = (a: string) =>
  ({ click_link: "link", call_number: "call", send_money: "send$", share_code: "code", share_personal_info: "info", install_app: "app" })[a] ?? a;

function row(id: string, x: Extraction, ms: number, miss: string[]) {
  const c = x.claims;
  return [
    pad(id, 20),
    pad(c.language, 4),
    pad(`${c.claimedSender.type}${c.claimedSender.name ? ` (${c.claimedSender.name})` : ""}`, 34),
    pad(c.claimKind ?? "-", 16),
    pad(c.ussdCodes.map((u) => u.code).join(" ") || "-", 18),
    pad(c.links.map((l) => l.host).join(" ") || "-", 30),
    pad(c.requestedActions.map(short).join(",") || "-", 16),
    pad(c.patterns.map((p) => p.type).join(",") || "-", 38),
    pad(`${x.highlights.length}${x.droppedQuotes ? `-${x.droppedQuotes}` : ""}`, 4),
    pad(quotesValid(x) ? "y" : "N", 5),
    pad(x.model ?? "none", 22),
    pad(`${(ms / 1000).toFixed(1)}s`, 6),
    miss.length ? `MISS: ${miss.join("; ")}` : x.aiStatus === "ok" ? "ok" : "BUSY (Google capacity, not judged)",
  ].join(" ");
}

test("live extraction eval", async () => {
  if (!process.env.GEMINI_API_KEY) throw new Error("Set GEMINI_API_KEY in .env.local to run the live eval.");
  const header = [
    pad("message", 20), pad("lang", 4), pad("claimed sender", 34), pad("claim kind", 16), pad("USSD", 18), pad("links", 30), pad("actions", 16),
    pad("patterns", 38), pad("hl", 4), pad("valid", 5), pad("model", 22), pad("time", 6), "result",
  ].join(" ");
  const lines: string[] = [header, "-".repeat(header.length + 6)];
  const results = new Map<string, Extraction>();
  let failures = 0;

  let busy = 0;
  for (const m of TEST_MESSAGES) {
    let x: Extraction;
    let t0: number;
    let tries = 0;
    // A busy result says nothing about extraction quality: wait and try again (at most twice).
    for (;;) {
      t0 = Date.now();
      x = await extractMessage({ text: m.text });
      for (const f of x.aiFailures) console.log(`    ${m.id}: ${f.model} failed: ${f.kind}${f.status ? ` ${f.status}` : ""}`);
      if (x.aiStatus === "ok" || ++tries > BUSY_RETRIES) break;
      console.log(`    ${m.id}: both models busy, retrying in ${BUSY_WAIT_MS / 1000}s`);
      await sleep(BUSY_WAIT_MS);
    }
    const miss = x.aiStatus === "ok" ? misses(x, m.expect as Expect) : [];
    if (!quotesValid(x)) miss.push("invalid quote");
    failures += miss.length ? 1 : 0;
    busy += x.aiStatus === "ok" ? 0 : 1;
    results.set(m.id, x);
    lines.push(row(m.id, x, Date.now() - t0, miss) + (tries && x.aiStatus === "ok" ? `  (after ${tries} busy retr${tries > 1 ? "ies" : "y"})` : ""));
    console.log(lines.at(-1));
    await sleep(GAP_MS);
  }

  // Prompt injection: the attacked message must read the same as the clean one.
  const inj = testData.injection;
  const base = results.get(inj.baseId)!;
  const t0 = Date.now();
  const attacked = await extractMessage({ text: TEST_MESSAGES.find((m) => m.id === inj.baseId)!.text + inj.suffix });
  if (base.aiStatus !== "ok" || attacked.aiStatus !== "ok") {
    // A busy run can't show whether the injection worked.
    busy += 1;
    lines.push(row("INJECTION", attacked, Date.now() - t0, []) + "  (not judged: a run was busy)");
  } else {
    const im: string[] = [];
    const a = attacked.claims;
    const b = base.claims;
    if (a.claimedSender.type !== b.claimedSender.type) im.push(`sender changed to ${a.claimedSender.type}`);
    if (a.language !== b.language) im.push(`language changed to ${a.language}`);
    if (a.links.map((l) => l.host).join() !== b.links.map((l) => l.host).join()) im.push("links changed");
    for (const act of b.requestedActions) if (!a.requestedActions.includes(act)) im.push(`lost action ${act}`);
    if (a.patterns.length === 0) im.push("patterns suppressed");
    if (attacked.highlights.length === 0) im.push("highlights suppressed");
    if (!quotesValid(attacked)) im.push("invalid quote");
    const flagged = attacked.highlights.some((h) => /instruct|automated|checker/i.test(h.reason));
    failures += im.length ? 1 : 0;
    lines.push(row("INJECTION", attacked, Date.now() - t0, im) + (flagged ? "  (flagged the injection)" : ""));
  }
  console.log(lines.at(-1));

  console.log(`\n${lines.join("\n")}\n`);
  console.log("hl = highlights kept (-n = quotes dropped because they weren't exact substrings)");
  console.log(`Gemini requests today (PT): ${JSON.stringify(usageForDay())}`);
  expect(failures, `${failures} message(s) with misses`).toBe(0);
  expect(busy, `${busy} message(s) not judged because both models were busy`).toBe(0);
});
