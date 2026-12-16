import { brand } from "@/lib/brand";
import { CHECK_TOOL_LABEL, VERDICT_LABEL, type CheckResponse, type CheckTool, type EvidenceItem, type TraceEntry } from "@/lib/check/types";
import { stepText } from "@/lib/check/view";
import { scrubLinks } from "@/lib/net/url";
import { evidenceLabel, type ToolStatus } from "@/lib/tools/types";

/**
 * The check result as one Telegram message (HTML parse mode). Everything dynamic is escaped,
 * so a scam message that contains <b> or </blockquote> can't change the formatting, and every
 * domain or link is defanged (dhl[.]com), so Telegram never turns a scam link into a tap
 * target (rule a). The full evidence and the agent trace sit in an expandable blockquote: the
 * whole result travels in the message and nothing is stored server-side (rule d). No emoji.
 */
export const TELEGRAM_MAX_CHARS = 4096;

export const FOOTER = "No checker catches every scam.";

/** Neutral rows carry no status word: their label (CHECKED / COULDN'T CHECK) already says it. */
const STATUS_WORD: Record<Exclude<ToolStatus, "unknown">, string> = {
  red: "red flag",
  amber: "warning",
  green: "official match",
};

const NOT_A_GUARANTEE: Partial<Record<CheckResponse["verdict"], string>> = {
  no_scam_signs: "No scam signs isn't a guarantee. If anything feels off, contact them through a channel you already trust.",
  checks_incomplete: "Some checks couldn't run, so this isn't the full picture.",
};

export function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** A host-like token: labels joined by dots, ending in a 2+ letter TLD ("dhl.com", "x.co.uk"). */
const HOST = /(?<![\p{L}\p{N}-])(?:[\p{L}\p{N}](?:[\p{L}\p{N}-]{0,62})?\.)+\p{L}{2,24}(?![\p{L}\p{N}-])/gu;

/** Makes links and domains unclickable: "https://dhl.com" -> "hxxps://dhl[.]com". */
export function defangText(s: string): string {
  return s.replace(/\bhttp(s?):\/\//gi, "hxxp$1://").replace(HOST, (m) => m.replace(/\./g, "[.]"));
}

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
/**
 * Model, tool or message-derived text: tracking parameters removed, clipped, defanged, escaped
 * (in that order). The server already scrubs links; this is a second line of defence.
 */
const t = (s: string, n: number) => escapeHtml(defangText(clip(scrubLinks(s.replace(/\s+/g, " ").trim()), n)));

function evidenceLine(r: EvidenceItem, n: number, withName: boolean): string {
  const status = r.status === "unknown" ? "" : ` · ${STATUS_WORD[r.status]}`;
  return `<b>${evidenceLabel(r).toUpperCase()}</b>${status}${withName ? ` · ${escapeHtml(r.name)}` : ""}\n${t(r.finding, n)}`;
}

/** Checks about a whole domain: one line per domain, however many links point at it. */
const DOMAIN_LEVEL: ReadonlySet<CheckTool> = new Set(["domain_age", "lookalike_domain", "official_site"]);
const LINK_LEVEL: ReadonlySet<CheckTool> = new Set(["safe_browsing", "follow_link"]);

/** A link's domain ("www.dhl.com/x?y" -> "dhl.com"); other targets (brands, numbers) as they are. */
function traceTarget(target: string): string {
  if (!/^h(?:tt|xx)ps?:\/\//i.test(target)) return target;
  try {
    return new URL(target.replace(/^hxxp/i, "http")).hostname.replace(/^www\./, "");
  } catch {
    return target;
  }
}

export interface TraceLine {
  tool: CheckTool;
  target: string;
  /** How many trace entries this line stands for (links on the same domain). */
  count: number;
  always: boolean;
  reason?: string;
  unavailable: boolean;
}

/**
 * The trace as the bot shows it: domains instead of full links, and one line per check, with
 * domain-level checks (age, look-alike, official site) merged across links on the same domain.
 * Link-level checks on the same domain merge too, with a count. No per-check timings.
 */
export function traceLines(trace: TraceEntry[]): TraceLine[] {
  const out = new Map<string, TraceLine>();
  const links = new Map<string, Set<string>>();
  for (const e of trace) {
    const target = traceTarget(e.target);
    const key = DOMAIN_LEVEL.has(e.tool) || LINK_LEVEL.has(e.tool) ? `${e.tool}|${target.toLowerCase()}` : `${e.tool}|${e.target.toLowerCase()}|${e.id}`;
    const prev = out.get(key);
    if (!links.has(key)) links.set(key, new Set());
    links.get(key)!.add(e.target.toLowerCase());
    if (!prev) {
      out.set(key, { tool: e.tool, target, count: 1, always: e.always, ...(e.reason ? { reason: e.reason } : {}), unavailable: !!e.unavailable });
    } else {
      // Different links on one domain: "(2 links)". Domain-level checks stay one line, no count.
      if (LINK_LEVEL.has(e.tool)) prev.count = links.get(key)!.size;
      prev.always ||= e.always;
      prev.reason ??= e.reason;
      prev.unavailable ||= !!e.unavailable;
    }
  }
  return [...out.values()];
}

function traceLine(l: TraceLine, n: number): string {
  const how = l.reason ? `agent chose: ${t(l.reason, Math.min(n, 140))}` : l.always ? "always checked" : "agent chose";
  const many = l.count > 1 ? ` (${l.count} links)` : "";
  return `${escapeHtml(CHECK_TOOL_LABEL[l.tool])} · ${t(l.target, 80)}${many} · ${how}${l.unavailable ? " · couldn't run" : ""}`;
}

const seconds = (ms: number) => `${(ms / 1000).toFixed(ms < 10_000 ? 1 : 0)} s`;

function statsLine(r: CheckResponse): string {
  const s = r.stats;
  const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
  return `${plural(s.checks, "check")} · ${plural(s.toolRounds, "round")} · ${plural(s.geminiCalls, "AI call")} · ${seconds(s.ms)}`;
}

/** Red, amber and official-match rows: the ones worth reading first. */
export const shownRows = (r: CheckResponse) => r.evidence.filter((e) => e.status !== "unknown");

export function formatResult(r: CheckResponse): string {
  const top = shownRows(r).slice(0, 3);
  const trace = traceLines(r.trace);
  const total = r.evidence.length + trace.length;
  // Shrink until it fits: drop expandable lines from the end (trace first), then shorten texts.
  for (const n of [400, 220, 120]) {
    for (let keep = total; keep >= 0; keep--) {
      const html = build(r, top, trace, n, keep);
      if (html.length <= TELEGRAM_MAX_CHARS) return html;
    }
  }
  return `<b>${escapeHtml(VERDICT_LABEL[r.verdict].toUpperCase())}</b>\n${t(r.explanation.headline, 600)}\n\n<i>${FOOTER}</i>`;
}

/** `keep`: how many expandable lines (evidence rows, then trace entries) to include. */
function build(r: CheckResponse, top: EvidenceItem[], trace: TraceLine[], n: number, keep: number): string {
  const out: string[] = [];
  out.push(`<b>${escapeHtml(VERDICT_LABEL[r.verdict].toUpperCase())}</b>`);
  out.push(t(r.explanation.headline, n));
  const notes: string[] = [];
  if (r.mode === "quick") notes.push(r.quickReason === "limit" ? "Quick check: the AI is out for today." : "Quick check: the AI was busy.");
  if (r.checkedAt) notes.push(`Stored example, checked on ${formatDay(r.checkedAt)}.`);
  if (notes.length) out.push(`<i>${escapeHtml(notes.join(" "))}</i>`);
  if (r.incomplete.length && r.verdict !== "likely_scam") out.push(`Couldn't run: ${t(r.incomplete.join(", "), n)}. Try again in a minute.`);
  if (NOT_A_GUARANTEE[r.verdict]) out.push(escapeHtml(NOT_A_GUARANTEE[r.verdict]!));

  if (top.length) {
    out.push("", top.map((e) => evidenceLine(e, n, false)).join("\n\n"));
  } else if (r.evidence.length) {
    out.push("", "Nothing we checked came back red, amber or as an official match.");
  }

  // Steps always numbered by us (any marker the model added is removed); the caution line
  // belongs to the same section, after the steps.
  const steps = r.whatToDo.map(stepText).filter(Boolean);
  if (steps.length || r.caution) {
    out.push("", "<b>What to do</b>");
    steps.forEach((step, i) => out.push(`${i + 1}. ${t(step, n)}`));
    if (r.caution) out.push(t(r.caution, n));
  }

  if (r.evidence.length || trace.length) {
    const ev = r.evidence.slice(0, keep).map((e) => evidenceLine(e, n, true));
    const tr = trace.slice(0, Math.max(0, keep - r.evidence.length)).map((l) => traceLine(l, n));
    const dropped = r.evidence.length + trace.length - ev.length - tr.length;
    const parts = [`<b>All evidence (${r.evidence.length})</b>`, ...ev];
    if (tr.length) parts.push(`<b>How ${escapeHtml(brand.name)} checked this</b>\n${tr.join("\n")}`);
    if (dropped) parts.push(`… ${dropped} more line${dropped === 1 ? "" : "s"} not shown (Telegram's length limit).`);
    else if (trace.length) parts.push(statsLine(r));
    out.push("", `<blockquote expandable>${parts.join("\n\n")}</blockquote>`);
  }

  out.push(`<i>${FOOTER} If anything feels wrong, contact the organisation using a number or website you already trust.</i>`);
  return out.join("\n");
}

function formatDay(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(d);
}
