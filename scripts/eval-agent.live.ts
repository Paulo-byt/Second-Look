/**
 * npm run eval:agent: runs every test message through the REAL check (Gemini extraction,
 * agent planning, live tools, code verdict, Gemini explanation) once, and prints verdict vs
 * expected, the checks the agent chose, rounds, Gemini calls, time and models. About 3–4
 * Gemini requests per message (~40 in all): run it once a day at most.
 * If every example chip gets a full agent result, it also refreshes data/examples-cache.json.
 * These are our own made-up messages; nothing about them is logged on a server.
 */
import { expect, test } from "vitest";
import { defaultCheckDeps, runCheck, type CheckDiagnostics } from "@/lib/agent";
import { isUnsafeText } from "@/lib/agent/safety";
import { TEST_MESSAGES } from "@/lib/check/examples";
import type { CheckResponse } from "@/lib/check/types";
import { snapshotFor } from "@/lib/demo/snapshot";
import { usageForDay } from "@/lib/usage";
import { writeExampleCache } from "./example-cache-file";

const GAP_MS = 6000; // stay well under the per-minute limit (3–4 requests per message)
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const pad = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + "…" : s.padEnd(n));
const short = (m: string | null) => (m ? m.replace(/^gemini-/, "") : "-");
const SHORT_TOOL: Record<string, string> = {
  follow_link: "follow",
  domain_age: "age",
  safe_browsing: "sb",
  lookalike_domain: "lookalike",
  official_site: "official",
  phone_check: "phone",
  ussd_check: "ussd",
};

function modelText(r: CheckResponse): string[] {
  return [r.explanation.headline, ...(r.explanation.source === "ai" ? r.explanation.bullets.map((b) => b.text) : []), ...r.whatToDo, r.caution ?? ""];
}

test("live agent eval", async () => {
  if (!process.env.GEMINI_API_KEY) throw new Error("Set GEMINI_API_KEY in .env.local to run the live eval.");
  const header = [
    pad("message", 20), pad("verdict", 16), pad("expected", 16), pad("ok", 3), pad("agent chose", 30), pad("rounds", 6), pad("calls", 5),
    pad("time", 6), pad("mode", 6), pad("expl", 20), pad("lang", 9), pad("models (extract/plan/explain)", 52),
  ].join(" ");
  const lines = [header, "-".repeat(header.length)];
  const results = new Map<string, CheckResponse>();
  const times: number[] = [];
  const calls: number[] = [];
  const problems: string[] = [];

  // EVAL_ONLY=id1,id2 runs just those messages (the cache is only written when every chip ran).
  const only = (process.env.EVAL_ONLY ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const messages = only.length ? TEST_MESSAGES.filter((m) => only.includes(m.id)) : TEST_MESSAGES;
  if (only.length && messages.length !== only.length) throw new Error(`Unknown message id in EVAL_ONLY: ${only.join(", ")}`);

  for (const m of messages) {
    const { result: r, diagnostics: d } = await runCheck({ text: m.text }, defaultCheckDeps(snapshotFor));
    if (only.length) console.log(`    ${m.id}: headline (${r.explanation.source}): ${r.explanation.headline}`);
    results.set(m.id, r);
    times.push(r.stats.ms);
    calls.push(r.stats.geminiCalls);
    const expected = m.expect.verdict;
    const chose = d.agentChose.map((c) => SHORT_TOOL[c.split(" ")[0]] ?? c).join(",") || "-";
    const lang = `${r.language}/${r.explanation.source === "ai" ? r.explanation.lang : "tpl"}`;
    lines.push(
      [
        pad(m.id, 20), pad(r.verdict, 16), pad(expected, 16), pad(r.verdict === expected ? "y" : "N", 3), pad(chose, 30),
        pad(String(r.stats.toolRounds), 6), pad(String(r.stats.geminiCalls), 5), pad(`${(r.stats.ms / 1000).toFixed(1)}s`, 6), pad(r.mode, 6),
        pad(d.explanation, 20), pad(lang, 9), pad(`${short(d.models.extract)} / ${short(d.models.plan)} / ${short(d.models.explain)}`, 52),
      ].join(" "),
    );
    console.log(lines.at(-1));
    for (const f of d.failures) console.log(`    ${m.id}: ${f.model} failed: ${f.kind}${f.status ? ` ${f.status}` : ""}`);
    if (d.rejectedCalls) console.log(`    ${m.id}: ${d.rejectedCalls} agent call(s) refused (target not in the message)`);
    report(m.id, r, d, expected, problems);
    if (m !== messages.at(-1)) await sleep(GAP_MS);
  }

  const sorted = [...times].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)];
  console.log(`\n${lines.join("\n")}\n`);
  console.log(`Time: median ${(median / 1000).toFixed(1)} s, max ${(sorted.at(-1)! / 1000).toFixed(1)} s`);
  console.log(`Gemini calls per check: ${calls.join(", ")} (mean ${(calls.reduce((a, b) => a + b, 0) / calls.length).toFixed(1)})`);
  const missing = writeExampleCache(results);
  console.log(missing.length ? `Example cache NOT written (no full agent result for: ${missing.join(", ")})` : "Example cache written: data/examples-cache.json");
  console.log(`Gemini requests today (PT): ${JSON.stringify(usageForDay())}`);
  if (problems.length) console.log(`\nProblems:\n- ${problems.join("\n- ")}`);
  expect(problems).toEqual([]);
});

function report(id: string, r: CheckResponse, d: CheckDiagnostics, expected: string, problems: string[]) {
  if (r.verdict !== expected) problems.push(`${id}: verdict ${r.verdict}, expected ${expected}`);
  for (const t of modelText(r)) if (isUnsafeText(t)) problems.push(`${id}: banned wording shown: ${t}`);
  if (id === "mum-new-number" && !(r.language === "pcm" && r.explanation.source === "ai" && r.explanation.lang === "pcm")) {
    problems.push(`${id}: no Pidgin explanation (language ${r.language}, explanation ${d.explanation})`);
  }
}
