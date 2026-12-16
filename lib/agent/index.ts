import type { CheckEvent, CheckResponse, EvidenceItem, Highlight, TraceEntry } from "@/lib/check/types";
import { extractMessage, type ExtractInput } from "@/lib/extract";
import {
  AiCallError,
  defaultAiDeps,
  geminiCallTools,
  runModelChain,
  type AiDeps,
  type AttemptFailure,
  type CallToolsFn,
  type FunctionCall,
} from "@/lib/extract/gemini";
import { makeNonce, type InputPart } from "@/lib/extract/prompt";
import type { Claims, Extraction } from "@/lib/extract/types";
import { displayUrl } from "@/lib/net/url";
import { scrubEvent, scrubResult } from "./scrub";
import { fetchableUrl, sortEvidence } from "@/lib/tools/checks";
import { defaultToolDeps, type ToolDeps } from "@/lib/tools/deps";
import type { ToolResult } from "@/lib/tools/types";
import { actionText, cautionText, decideVerdict, headlineText, namedScamType, scamType, templateLang } from "@/lib/verdict";
import { createExecutor, hostOf, siteKey } from "./executor";
import { templateExplanation, validateExplanation, type ExplainRejection } from "./explain";
import { capSpecs, countsAsCall, dedupeSpecs, guardrailSpecs, linkGuardrails, MAX_TOOL_CALLS, quickSpecs } from "./guardrails";
import {
  buildExplainInput,
  buildFollowUpInput,
  buildPlanInput,
  EXPLAIN_SYSTEM_INSTRUCTION,
  explanationJsonSchema,
  ExplanationSchema,
  FOLLOW_UP_SYSTEM_INSTRUCTION,
  PLAN_SYSTEM_INSTRUCTION,
  type AiExplanation,
} from "./prompt";
import { allowedTargets, planTools, resolveCall, type CheckSpec } from "./tools";

/**
 * One check, end to end. A real tool-using agent picks the checks; code decides the verdict;
 * the AI only explains it.
 *
 *   1. extraction (lib/extract)                                  ≤ ~12 s
 *   2. planning: Gemini function calling over the tools           ≤ ~8 s
 *      + guardrails: checks that always run, whatever it picks
 *   3. tools, in parallel                                         ≤ ~6 s
 *   4. optional follow-up round (only when a redirect reveals a new site): one more planning
 *      call and one more tool round. Max 2 rounds, max 12 tool calls.
 *   5. verdict (lib/verdict, pure code)
 *   6. explanation: Gemini writes it in the message's language, the server validates it, or
 *      the template is used                                       ≤ ~8 s
 * The whole request is capped at ~30 s. If the agent can't plan (AI busy), a fixed set of
 * checks runs instead ("Quick check"). The user always gets a verdict backed by evidence.
 * Nothing here logs or stores the message (rule d).
 */
export const BUDGETS = {
  totalMs: 30_000,
  extractMs: 12_000,
  planMs: 8_000,
  /** Cap for the main model's attempt inside a planning or explanation call. */
  mainAttemptMs: 5_000,
  toolsMs: 6_000,
  explainMs: 8_000,
  /** Not worth starting the explanation with less than this left. */
  minExplainMs: 2_500,
  /** Not worth starting a planning call with less than this. */
  minPlanMs: 2_000,
  /** Not worth starting a tool round with less than this. */
  minToolsMs: 1_500,
};

export interface CheckDeps {
  /** Extraction and explanation (structured output) + the model chain. */
  ai: AiDeps;
  /** Function-calling turn for the agent. null = no agent (quick checks). */
  callTools: CallToolsFn | null;
  /** Tool deps for one round, with its own deadline. */
  toolDeps: (budgetMs: number) => ToolDeps;
  snapshotFor?: (url: string) => ToolResult[] | null;
  budgets?: Partial<typeof BUDGETS>;
  nonce?: () => string;
}

export function defaultCheckDeps(snapshotFor?: CheckDeps["snapshotFor"]): CheckDeps {
  const key = process.env.GEMINI_API_KEY;
  return { ai: defaultAiDeps(), callTools: key ? geminiCallTools(key) : null, toolDeps: defaultToolDeps, snapshotFor };
}

/** For the eval script and tests only; never sent to the client, never logged with content. */
export interface CheckDiagnostics {
  models: { extract: string | null; plan: string | null; followUp: string | null; explain: string | null };
  /** "tool target" for each check the agent asked for and the server accepted. */
  agentChose: string[];
  /** Calls the server refused (unknown tool, target not in the message). */
  rejectedCalls: number;
  explanation: "ai" | "template" | ExplainRejection | "busy";
  failures: AttemptFailure[];
}

export interface RunCheckOptions {
  /** A reading already done (stored example): skips the extraction call. */
  extraction?: Extraction;
  emit?: (event: CheckEvent) => void;
}

const quoteOf = (evidence: string) => evidence.replace(/^“|”$/g, "");

export async function runCheck(
  input: ExtractInput,
  deps: CheckDeps,
  opts: RunCheckOptions = {},
): Promise<{ result: CheckResponse; diagnostics: CheckDiagnostics }> {
  const b = { ...BUDGETS, ...deps.budgets };
  const started = Date.now();
  const deadline = started + b.totalMs;
  const left = () => deadline - Date.now();
  // Every event leaves through scrubEvent(): no tracking parameters in anything shown.
  const emitRaw = opts.emit ?? (() => {});
  const emit = (event: CheckEvent) => emitRaw(scrubEvent(event));
  const nonce = deps.nonce ?? makeNonce;
  const diag: CheckDiagnostics = {
    models: { extract: null, plan: null, followUp: null, explain: null },
    agentChose: [],
    rejectedCalls: 0,
    explanation: "template",
    failures: [],
  };
  let geminiCalls = 0;
  const chain = (label: string, budgetMs: number) => ({
    models: deps.ai.models,
    budgetMs,
    mainAttemptMs: Math.min(b.mainAttemptMs, budgetMs),
    retryDelayMs: deps.ai.retryDelayMs,
    sleep: deps.ai.sleep,
    label,
  });

  // 1. Read the message.
  emit({ type: "stage", stage: "reading" });
  const x = opts.extraction ?? (await extractMessage(input, { ...deps.ai, budgetMs: Math.min(b.extractMs, left()) }));
  if (!opts.extraction) {
    geminiCalls += x.aiFailures.filter((f) => !f.skipped).length + (x.model ? 1 : 0);
    diag.failures.push(...x.aiFailures.map((f) => ({ ...f, kind: f.kind as AttemptFailure["kind"] })));
  }
  diag.models.extract = x.model;
  const claims = x.claims;
  const messageText = x.messageText;
  emit({ type: "reading", message: { text: messageText, source: x.source }, highlights: x.highlights, claims, language: claims.language, aiStatus: x.aiStatus });

  const executor = createExecutor(claims, { snapshotFor: deps.snapshotFor });
  const quotes = quoteFinder(claims, messageText);
  const evidence: EvidenceItem[] = [];
  const trace: TraceEntry[] = [];
  const rowIds = new Map<string, string>();
  const ran = new Set<string>();
  let rounds = 0;

  const plan = async (system: string, partsFor: (nonce: string) => InputPart[], label: "plan" | "followUp", links: number) => {
    const budget = Math.min(b.planMs, left() - b.toolsMs - b.minExplainMs);
    if (!deps.callTools || budget < b.minPlanMs) return null;
    const callTools = deps.callTools;
    const tools = planTools({ links, phones: claims.phoneNumbers.length, emails: claims.emails.length });
    const out = await runModelChain(chain(label, budget), (model, timeoutMs) =>
      callTools({ model, systemInstruction: system, input: partsFor(nonce()), tools, timeoutMs }),
    );
    geminiCalls += out.attempts;
    diag.failures.push(...out.failures);
    if (!out.ok) {
      if (out.failure === "quota") quotaOut = true;
      return null;
    }
    diag.models[label] = out.model;
    return out.data;
  };
  let quotaOut = x.aiStatus === "limit";
  const quickReason = (): CheckResponse["quickReason"] => (quotaOut ? "limit" : "busy");

  const accept = (calls: FunctionCall[], allowed: ReturnType<typeof allowedTargets>, round: 1 | 2): CheckSpec[] => {
    const specs: CheckSpec[] = [];
    for (const c of calls) {
      const s = resolveCall(c, allowed, messageText, round);
      if (!s) diag.rejectedCalls++;
      else specs.push(s);
    }
    diag.agentChose.push(...specs.map((s) => `${s.tool} ${s.target}`));
    return specs;
  };

  const runRound = async (specs: CheckSpec[], round: 1 | 2, mode: CheckResponse["mode"]) => {
    rounds = round;
    const toolDeps = deps.toolDeps(Math.max(0, Math.min(b.toolsMs, left() - b.minExplainMs)));
    const entries = specs.map((spec, i) => {
      ran.add(spec.key);
      const entry: TraceEntry = {
        id: `c${trace.length + i + 1}`,
        tool: spec.tool,
        target: /^https?:\/\//i.test(spec.target) ? displayUrl(spec.target) : spec.target,
        round,
        always: spec.always,
        ...(spec.reason ? { reason: spec.reason } : {}),
      };
      return { spec, entry };
    });
    trace.push(...entries.map((e) => e.entry));
    emit({ type: "plan", round, mode, ...(mode === "quick" ? { quickReason: quickReason() } : {}), checks: entries.map((e) => ({ ...e.entry })) });
    emit({ type: "stage", stage: round === 1 ? "checking" : "following_up" });

    await Promise.all(
      entries.map(async ({ spec, entry }) => {
        const t0 = Date.now();
        const rows = await executor.run(spec, toolDeps);
        entry.ms = Date.now() - t0;
        const fresh: EvidenceItem[] = [];
        const ids: string[] = [];
        for (const r of rows) {
          const key = `${r.name}|${r.kind}|${r.finding}`;
          let id = rowIds.get(key);
          if (!id) {
            id = `e${rowIds.size + 1}`;
            rowIds.set(key, id);
            const q = quotes(spec, r);
            const item: EvidenceItem = { ...r, id, ...(q.length ? { quotes: q } : {}) };
            evidence.push(item);
            fresh.push(item);
          }
          ids.push(id);
        }
        entry.evidenceIds = ids;
        if (rows.some((r) => r.unavailable)) entry.unavailable = true;
        emit({ type: "check", entry: { ...entry }, rows: fresh });
      }),
    );
  };

  // 2–3. Plan and run round 1.
  let mode: CheckResponse["mode"] = x.aiStatus === "ok" && deps.callTools ? "agent" : "quick";
  const guard = guardrailSpecs(claims);
  const allowed1 = allowedTargets(claims);
  let round1: CheckSpec[];
  if (mode === "quick") {
    round1 = quickSpecs(claims);
  } else if (!claims.links.length && !claims.phoneNumbers.length && !claims.emails.length) {
    // Nothing for the agent to investigate beyond the guardrails: no planning call needed.
    round1 = guard;
  } else {
    emit({ type: "stage", stage: "planning" });
    const linkUrls = allowed1.urls;
    const calls = await plan(PLAN_SYSTEM_INSTRUCTION, (n) => buildPlanInput({ claims, linkUrls, always: guard, nonce: n }), "plan", linkUrls.length);
    if (calls === null) {
      mode = "quick";
      round1 = quickSpecs(claims);
    } else {
      round1 = capSpecs(dedupeSpecs([...guard, ...accept(calls, allowed1, 1)]), MAX_TOOL_CALLS);
    }
  }
  await runRound(round1, 1, mode);

  // 4. Follow-up round, only when a redirect revealed a different site.
  const origins = new Map<string, string>();
  const newUrls: string[] = [];
  const hopUrls = new Map<string, string[]>();
  for (const [url, f] of executor.follows()) {
    const start = hostOf(url);
    const end = hostOf(f.finalUrl);
    if (!start || !end || siteKey(start) === siteKey(end)) continue;
    if (f.outcome.kind === "error" && f.outcome.error.kind === "blocked") continue;
    if (allowed1.urls.includes(f.finalUrl) || newUrls.includes(f.finalUrl)) continue;
    newUrls.push(f.finalUrl);
    origins.set(f.finalUrl, url);
    hopUrls.set(f.finalUrl, [...new Set(f.hops.map((h) => h.url))].filter((u) => u !== f.finalUrl));
  }
  quotes.setOrigins(origins);
  const callsSoFar = () => trace.filter((t) => t.tool !== "warning_patterns").length;
  if (newUrls.length && left() >= b.minToolsMs + b.minExplainMs && callsSoFar() < MAX_TOOL_CALLS) {
    const guard2 = newUrls.flatMap((u) => linkGuardrails(u, 2, hopUrls.get(u)));
    let agent2: CheckSpec[] = [];
    if (mode === "agent") {
      emit({ type: "stage", stage: "following_up" });
      const allowed2 = allowedTargets(claims, newUrls);
      const ranSpecs = round1.filter(countsAsCall);
      const results = evidence.filter((e) => e.status !== "unknown" || e.name === "Link destination").map((e) => ({ name: e.name, status: e.status, finding: e.finding }));
      const calls = await plan(
        FOLLOW_UP_SYSTEM_INSTRUCTION,
        (n) => buildFollowUpInput({ claims, linkUrls: allowed1.urls, ran: ranSpecs, results, newTargets: newUrls, always: guard2, nonce: n }),
        "followUp",
        newUrls.length,
      );
      if (calls) agent2 = accept(calls, allowed2, 2);
    }
    const round2 = capSpecs(
      dedupeSpecs([...guard2, ...agent2]).filter((s) => !ran.has(s.key)),
      MAX_TOOL_CALLS - callsSoFar(),
    );
    if (round2.some(countsAsCall) && left() >= b.minToolsMs + b.minExplainMs) await runRound(round2, 2, mode);
  }

  // 5. Verdict, by code.
  emit({ type: "stage", stage: "deciding" });
  const sorted = sortEvidence(evidence) as EvidenceItem[];
  const v = decideVerdict({ claims, evidence: sorted });
  const lang = templateLang(claims.language);
  const steps = v.actions.map((a) => actionText(a.id, lang, a.vars));
  const caution0 = v.caution ? cautionText(v.caution, lang) : null;
  emit({ type: "verdict", verdict: v.verdict, whatToDo: steps, caution: caution0, incomplete: v.incomplete });

  // 6. Explanation: the AI's, if it passes every check; otherwise the template.
  // The scam it looks like (if any) sharpens the headline; it never changes the verdict.
  const type = namedScamType(v.verdict, scamType(claims, sorted));
  let explanation = templateExplanation(v.verdict, sorted, claims.language, type);
  let whatToDo = steps;
  let caution = caution0;
  const explainBudget = Math.min(b.explainMs, left() - 300);
  if (mode === "agent" && deps.ai.generate && explainBudget >= b.minExplainMs) {
    emit({ type: "stage", stage: "explaining" });
    const generate = deps.ai.generate;
    const schema = explanationJsonSchema();
    // Languages without our own wording get the steps rewritten by the model (validated).
    const translate = lang === "en" && claims.language !== "en" && claims.language !== "und";
    const enSteps = v.actions.map((a) => actionText(a.id, "en", a.vars));
    const out = await runModelChain(chain("explain", explainBudget), async (model, timeoutMs) => {
      const raw = await generate({
        model,
        systemInstruction: EXPLAIN_SYSTEM_INSTRUCTION,
        input: buildExplainInput({
          messageText,
          verdict: v.verdict,
          headline: type ? headlineText(v.verdict, "en", type) : null,
          evidence: sorted,
          whatToDo: translate ? enSteps : steps,
          caution: v.caution ? cautionText(v.caution, translate ? "en" : lang) : null,
          language: claims.language,
          nonce: nonce(),
        }),
        schema,
        timeoutMs,
      });
      return parseExplanation(raw);
    });
    geminiCalls += out.attempts;
    diag.failures.push(...out.failures);
    if (!out.ok) {
      diag.explanation = "busy";
    } else {
      diag.models.explain = out.model;
      const checked = validateExplanation(out.data, {
        verdict: v.verdict,
        evidence: sorted,
        language: claims.language,
        steps: steps.length,
        hasCaution: !!v.caution,
      });
      if (!checked.ok) {
        diag.explanation = checked.reason;
      } else {
        diag.explanation = "ai";
        explanation = checked.explanation;
        if (translate) {
          if (checked.whatToDo) whatToDo = checked.whatToDo;
          if (checked.caution) caution = checked.caution;
        }
      }
    }
  }

  const result: CheckResponse = scrubResult({
    verdict: v.verdict,
    explanation,
    whatToDo,
    caution,
    incomplete: v.incomplete,
    language: claims.language,
    evidence: sorted,
    highlights: linkHighlights(x.highlights, sorted),
    message: { text: messageText, source: x.source },
    claims,
    aiStatus: x.aiStatus,
    mode,
    ...(mode === "quick" ? { quickReason: quickReason() } : {}),
    trace,
    stats: { geminiCalls, toolRounds: rounds, checks: callsSoFar(), ms: Date.now() - started },
  });
  emit({ type: "result", result });
  return { result, diagnostics: diag };
}

function parseExplanation(raw: string): AiExplanation {
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    throw new AiCallError("bad_output", "reply is not JSON");
  }
  const parsed = ExplanationSchema.safeParse(json);
  if (!parsed.success) throw new AiCallError("bad_output", "reply doesn't match the schema");
  return parsed.data;
}

/** Each highlight gets the ids of the evidence rows about the same words. */
export function linkHighlights(highlights: Highlight[], evidence: EvidenceItem[]): Highlight[] {
  return highlights.map((h) => {
    const ids = evidence.filter((e) => e.quotes?.some((q) => h.quote.includes(q) || q.includes(h.quote))).map((e) => e.id);
    return ids.length ? { ...h, evidenceIds: ids } : h;
  });
}

/**
 * Finds the exact words in the message each evidence row is about: the link, number or code
 * it checked, the brand name, or the pattern's quote. Only exact substrings are kept.
 */
function quoteFinder(claims: Claims, messageText: string) {
  let origins = new Map<string, string>();
  const inText = (q: string | null | undefined): q is string => !!q && q.length > 0 && messageText.includes(q);
  const linkRaws = (url: string) => {
    const start = origins.get(url) ?? url;
    return claims.links.filter((l) => fetchableUrl(l.url) === start).map((l) => l.raw);
  };
  const siteRaws = (site: string) =>
    [
      ...claims.links.filter((l) => {
        const h = hostOf(fetchableUrl(l.url));
        return h && siteKey(h) === site;
      }),
      ...[...origins.entries()]
        .filter(([final]) => {
          const h = hostOf(final);
          return h && siteKey(h) === site;
        })
        .flatMap(([, start]) => claims.links.filter((l) => fetchableUrl(l.url) === start)),
      ...claims.emails.filter((e) => siteKey(e.domain) === site),
    ].map((x) => x.raw);

  const find = (spec: CheckSpec, row: ToolResult): string[] => {
    let qs: string[] = [];
    switch (spec.tool) {
      case "follow_link":
      case "safe_browsing":
      case "lookalike_domain":
        qs = linkRaws(spec.target);
        break;
      case "domain_age":
        qs = siteRaws(siteKey(spec.target));
        break;
      case "official_site": {
        const linked = claims.links.filter((l) => {
          const h = hostOf(fetchableUrl(l.url));
          return h && row.evidence.includes(h.replace(/^www\./, ""));
        });
        const emails = claims.emails.filter((e) => row.evidence.includes(e.domain));
        qs = [spec.target, ...linked.map((l) => l.raw), ...emails.map((e) => e.raw)];
        break;
      }
      case "phone_check":
        qs = claims.phoneNumbers.filter((p) => (p.e164 ?? p.raw) === spec.target).map((p) => p.raw);
        break;
      case "ussd_check":
        qs = claims.ussdCodes.filter((c) => c.code === spec.target).map((c) => c.raw);
        break;
      case "warning_patterns":
        qs = [quoteOf(row.evidence)];
        break;
    }
    return [...new Set(qs.filter(inText))];
  };
  return Object.assign(find, {
    setOrigins: (m: Map<string, string>) => {
      origins = m;
    },
  });
}

export type { CheckEvent };
