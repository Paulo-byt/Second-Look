import type { CheckTool } from "@/lib/check/types";
import type { Claims } from "@/lib/extract/types";
import type { SenderType } from "@/lib/extract/schema";
import { isBrandName } from "@/lib/official/registry";
import { fetchableUrl } from "@/lib/tools/checks";
import { hostOf, siteKey } from "./executor";
import { specKey, type CheckSpec } from "./tools";

/**
 * Must-run checks. Whatever the agent picks, the server always runs:
 * - Safe Browsing, domain age and look-alike for every link (first GUARD_MAX_LINKS);
 * - the USSD check for every code;
 * - the official-site lookup when the message claims to be from an organisation;
 * - the warning patterns found while reading.
 * The agent can add checks, never skip these.
 */
export const GUARD_MAX_LINKS = 3;
export const GUARD_MAX_CODES = 2;
/** Hard cap on tool calls per check (guardrails included; the local warning-pattern read isn't one). */
export const MAX_TOOL_CALLS = 12;
export const MAX_ROUNDS = 2;

const ORG_TYPES: ReadonlySet<SenderType> = new Set(["bank", "courier", "government", "telecom", "employer", "crypto", "retailer", "other"]);

const always = (tool: CheckTool, target: string, round: 1 | 2): CheckSpec => ({ key: specKey(tool, target), tool, target, always: true, round });

/** Links worth checking: fetchable, with a host, deduplicated, first few. */
export function checkableUrls(claims: Claims): string[] {
  const urls = claims.links.map((l) => fetchableUrl(l.url)).filter((u) => !!hostOf(u));
  return [...new Set(urls)].slice(0, GUARD_MAX_LINKS);
}

/** Checks for one link: Safe Browsing, look-alike, and domain age of its site. */
export function linkGuardrails(url: string, round: 1 | 2, extraUrls: string[] = []): CheckSpec[] {
  const host = hostOf(url);
  if (!host) return [];
  const sb = always("safe_browsing", url, round);
  if (extraUrls.length) sb.urls = extraUrls;
  return [sb, always("domain_age", siteKey(host), round), always("lookalike_domain", url, round)];
}

export function claimsBrand(claims: Claims): boolean {
  const s = claims.claimedSender;
  return isBrandName(s.name) && ORG_TYPES.has(s.type);
}

export function guardrailSpecs(claims: Claims): CheckSpec[] {
  const specs: CheckSpec[] = [];
  for (const url of checkableUrls(claims)) specs.push(...linkGuardrails(url, 1));
  for (const c of claims.ussdCodes.slice(0, GUARD_MAX_CODES)) specs.push(always("ussd_check", c.code, 1));
  if (claimsBrand(claims)) specs.push(always("official_site", claims.claimedSender.name!, 1));
  if (claims.patterns.length) specs.push(always("warning_patterns", "message wording", 1));
  return dedupeSpecs(specs);
}

/**
 * Quick mode (the AI was busy): the guardrails plus a fixed, sensible set: follow every link,
 * check every phone number. No reasons, no follow-up round.
 */
export function quickSpecs(claims: Claims): CheckSpec[] {
  const specs = guardrailSpecs(claims);
  for (const url of checkableUrls(claims)) specs.push(always("follow_link", url, 1));
  for (const p of claims.phoneNumbers.slice(0, 2)) specs.push(always("phone_check", p.e164 ?? p.raw, 1));
  return capSpecs(dedupeSpecs(specs), MAX_TOOL_CALLS);
}

export function dedupeSpecs(specs: CheckSpec[]): CheckSpec[] {
  const out = new Map<string, CheckSpec>();
  for (const s of specs) {
    const prev = out.get(s.key);
    if (!prev) out.set(s.key, s);
    // The agent also picked a guardrail check: keep it "always", with the agent's reason.
    else out.set(s.key, { ...prev, always: prev.always || s.always, reason: prev.reason ?? s.reason });
  }
  return [...out.values()];
}

/** Keeps guardrail checks first, then the agent's, up to `max` tool calls (pattern reads are free). */
export function capSpecs(specs: CheckSpec[], max: number): CheckSpec[] {
  const free = specs.filter((s) => s.tool === "warning_patterns");
  const paid = specs.filter((s) => s.tool !== "warning_patterns");
  const ordered = [...paid.filter((s) => s.always), ...paid.filter((s) => !s.always)];
  return [...ordered.slice(0, Math.max(0, max)), ...free];
}

export const countsAsCall = (s: CheckSpec) => s.tool !== "warning_patterns";
