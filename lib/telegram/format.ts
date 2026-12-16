import { brand } from "@/lib/brand";
import { CHECK_TOOL_LABEL, VERDICT_LABEL, type CheckResponse, type EvidenceItem, type TraceEntry } from "@/lib/check/types";
import type { ToolStatus } from "@/lib/tools/types";

/**
 * The check result as one Telegram message (HTML parse mode). Everything dynamic is escaped,
 * so a scam message that contains <b> or </blockquote> can't change the formatting, and every
 * domain or link is defanged (dhl[.]com), so Telegram never turns a scam link into a tap
 * target (rule a). The full evidence and the agent trace sit in an expandable blockquote: the
 * whole result travels in the message and nothing is stored server-side (rule d). No emoji.
 */
export const TELEGRAM_MAX_CHARS = 4096;

export const FOOTER = "No checker catches every scam.";

const STATUS_WORD: Record<ToolStatus, string> = {
  red: "red flag",
  amber: "warning",
  green: "official match",
  unknown: "no signal",
};

/** "no signal" for a check that ran; "couldn't run" for one that didn't (same as the web). */
const statusWord = (r: EvidenceItem) => (r.status === "unknown" && r.unavailable ? "couldn't run" : STATUS_WORD[r.status]);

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
/** Model, tool or message-derived text: clipped, defanged, escaped (in that order). */
const t = (s: string, n: number) => escapeHtml(defangText(clip(s.replace(/\s+/g, " ").trim(), n)));

const kindLabel = (r: EvidenceItem) => (r.kind === "fact" ? "VERIFIED FACT" : "WARNING PATTERN");

function evidenceLine(r: EvidenceItem, n: number, withName: boolean): string {
  return `<b>${kindLabel(r)}</b> · ${statusWord(r)}${withName ? ` · ${escapeHtml(r.name)}` : ""}\n${t(r.finding, n)}`;
}

function traceLine(e: TraceEntry, n: number): string {
  const how = e.always ? "always checked" : e.reason ? `agent chose: ${t(e.reason, Math.min(n, 140))}` : "agent chose";
  const ms = typeof e.ms === "number" ? ` · ${seconds(e.ms)}` : "";
  return `${escapeHtml(CHECK_TOOL_LABEL[e.tool])} · ${t(e.target, 80)} · ${how}${ms}`;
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
  const total = r.evidence.length + r.trace.length;
  // Shrink until it fits: drop expandable lines from the end (trace first), then shorten texts.
  for (const n of [400, 220, 120]) {
    for (let keep = total; keep >= 0; keep--) {
      const html = build(r, top, n, keep);
      if (html.length <= TELEGRAM_MAX_CHARS) return html;
    }
  }
  return `<b>${escapeHtml(VERDICT_LABEL[r.verdict].toUpperCase())}</b>\n${t(r.explanation.headline, 600)}\n\n<i>${FOOTER}</i>`;
}

/** `keep`: how many expandable lines (evidence rows, then trace entries) to include. */
function build(r: CheckResponse, top: EvidenceItem[], n: number, keep: number): string {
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

  if (r.whatToDo.length) {
    out.push("", "<b>What to do</b>");
    r.whatToDo.forEach((step, i) => out.push(`${i + 1}. ${t(step, n)}`));
  }
  if (r.caution) out.push(t(r.caution, n));

  if (r.evidence.length || r.trace.length) {
    const ev = r.evidence.slice(0, keep).map((e) => evidenceLine(e, n, true));
    const tr = r.trace.slice(0, Math.max(0, keep - r.evidence.length)).map((e) => traceLine(e, n));
    const dropped = r.evidence.length + r.trace.length - ev.length - tr.length;
    const parts = [`<b>All evidence (${r.evidence.length})</b>`, ...ev];
    if (tr.length) parts.push(`<b>How ${escapeHtml(brand.name)} checked this</b>\n${tr.join("\n")}`);
    if (dropped) parts.push(`… ${dropped} more line${dropped === 1 ? "" : "s"} not shown (Telegram's length limit).`);
    else if (r.trace.length) parts.push(statsLine(r));
    out.push("", `<blockquote expandable>${parts.join("\n\n")}</blockquote>`);
  }

  out.push(`<i>${FOOTER} If anything feels wrong, contact the organisation using a number or website you already trust.</i>`);
  return out.join("\n");
}

function formatDay(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(d);
}
