/**
 * npm run eval:tools: runs the REAL verification tools (network: redirects by hand with
 * headers only, RDAP, DNS, Safe Browsing, Wikidata) on the demo links and the test messages.
 * No Gemini: claims come from the regex pass plus the sender the test data expects.
 * Never opens a page body. Prints a table and checks the Phase 2 acceptance rules.
 */
import { expect, test } from "vitest";
import { runChecks } from "@/lib/tools/checks";
import { defaultToolDeps } from "@/lib/tools/deps";
import type { ToolResult } from "@/lib/tools/types";
import { claimsForLink, DEMO_LINKS, messageCases } from "./tool-cases";

const pad = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + "…" : s.padEnd(n));
const by = (rows: ToolResult[], name: string) => rows.filter((r) => r.name === name);
const short = (rows: ToolResult[], name: string, fmt: (r: ToolResult) => string) => by(rows, name).map(fmt).join(" | ") || "-";
const dot = (r: ToolResult) => ({ red: "R", amber: "A", green: "G", unknown: "·" })[r.status];

function finalDomain(rows: ToolResult[]): string {
  const f = by(rows, "Link destination")[0];
  const m = f && /ends at ([^\s,]+?)[,.]? |goes straight to ([^\s]+?)\. |redirects \d+ times? to ([^\s]+?)\. /.exec(f.finding + " ");
  if (m && /couldn't|doesn't resolve|invalid/i.test(f.finding) && m[3]) return `${m[3]} (stopped)`;
  if (m) return m[1] ?? m[2] ?? m[3];
  if (f && /doesn't resolve/.test(f.finding)) return "(no DNS)";
  if (f && /Couldn't reach|refused/.test(f.finding)) return "(unreachable)";
  return f ? "(?)" : "-";
}

function age(rows: ToolResult[]): string {
  return short(rows, "Domain registration", (r) => {
    const m = /registered (.+?) \(/.exec(r.finding);
    if (m) return `${dot(r)} ${m[1]}`;
    if (/doesn't exist|can't exist/.test(r.finding)) return `${dot(r)} doesn't exist`;
    if (/free hosting/.test(r.finding)) return `${dot(r)} free hosting`;
    if (/doesn't offer RDAP/.test(r.finding)) return "· no RDAP";
    return `${dot(r)} ?`;
  });
}

const sb = (rows: ToolResult[]) =>
  short(rows, "Google Safe Browsing", (r) => (r.status === "red" ? "R listed" : /Not on/.test(r.finding) ? "· not listed" : /isn't set up/.test(r.finding) ? "· no key" : "· error"));
const official = (rows: ToolResult[]) =>
  short(rows, "Official website", (r) => `${dot(r)} ${r.status === "green" ? "official" : r.status === "red" ? "not official" : "unconfirmed"}`);
const trick = (rows: ToolResult[]) =>
  short(rows, "Look-alike domain", (r) => (r.status === "unknown" ? "· none" : `${dot(r)} ${r.finding.replace(/^\S+ /, "").slice(0, 44)}`));
const ussd = (rows: ToolResult[]) => short(rows, "USSD code", (r) => `${dot(r)} ${r.status === "red" ? "forwarding" : "service"}`);
const redFacts = (rows: ToolResult[]) => rows.filter((r) => r.kind === "fact" && r.status === "red");
const statuses = (rows: ToolResult[]) => rows.map(dot).join("");

test("live tools eval", async () => {
  const header = [pad("case", 24), pad("kind", 8), pad("final domain", 30), pad("age", 22), pad("Safe Browsing", 14), pad("official", 15), pad("look-alike", 48), pad("USSD", 13), pad("rows", 12), "result"].join(" ");
  const lines = [header, "-".repeat(header.length + 10)];
  const failures: string[] = [];

  const line = (id: string, kind: string, rows: ToolResult[], verdict: string) =>
    [pad(id, 24), pad(kind, 8), pad(finalDomain(rows), 30), pad(age(rows), 22), pad(sb(rows), 14), pad(official(rows), 15), pad(trick(rows), 48), pad(ussd(rows), 13), pad(statuses(rows), 12), verdict].join(" ");

  for (const link of DEMO_LINKS) {
    const rows = await runChecks(claimsForLink(link), { deps: defaultToolDeps() });
    const reds = redFacts(rows);
    let verdict: string;
    if (link.kind === "phishing") {
      verdict = reds.length ? `ok (${reds.length} red fact${reds.length > 1 ? "s" : ""})` : "FAIL: no red fact";
    } else {
      const green = by(rows, "Official website").some((r) => r.status === "green");
      verdict = green && !reds.length ? "ok (official, no red)" : `FAIL:${green ? "" : " no official match"}${reds.length ? " red facts" : ""}`;
    }
    if (verdict.startsWith("FAIL")) failures.push(`${link.id}: ${verdict}`);
    lines.push(line(link.id, link.kind, rows, verdict));
    console.log(lines.at(-1));
    if (process.env.EVAL_VERBOSE) for (const r of rows) console.log(`      ${dot(r)} ${r.kind === "fact" ? "FACT" : "PATT"} ${r.name}: ${r.finding}`);
  }

  for (const m of messageCases()) {
    const rows = await runChecks(m.claims, { deps: defaultToolDeps() });
    const reds = redFacts(rows);
    const miss: string[] = [];
    if (m.expect.noRedFacts && reds.length) miss.push(`red facts: ${reds.map((r) => r.name).join(", ")}`);
    for (const code of m.expect.ussd ?? []) if (!m.claims.ussdCodes.some((u) => u.code === code)) miss.push(`USSD ${code} not found`);
    if (m.id === "call-forward" && !reds.some((r) => r.name === "USSD code")) miss.push("no red USSD fact");
    const verdict = miss.length ? `FAIL: ${miss.join("; ")}` : `ok${reds.length ? ` (${reds.length} red)` : " (no red facts)"}`;
    if (miss.length) failures.push(`${m.id}: ${verdict}`);
    lines.push(line(m.id, "message", rows, verdict));
    console.log(lines.at(-1));
    if (process.env.EVAL_VERBOSE) for (const r of rows) console.log(`      ${dot(r)} ${r.kind === "fact" ? "FACT" : "PATT"} ${r.name}: ${r.finding}`);
  }

  console.log(`\n${lines.join("\n")}\n`);
  console.log("rows: R red · A amber · G green · · neutral/unknown (strongest first). Links never opened: headers only.");
  console.log(`Safe Browsing key: ${process.env.SAFE_BROWSING_API_KEY ? "set" : "NOT set"}`);
  expect(failures, failures.join("\n")).toEqual([]);
});
