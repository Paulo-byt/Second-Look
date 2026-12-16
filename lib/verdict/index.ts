import type { Verdict } from "@/lib/check/types";
import type { Claims } from "@/lib/extract/types";
import type { ToolResult } from "@/lib/tools/types";
import type { ActionId, ActionVars, CautionId } from "./text";

/**
 * The verdict, decided by code from the evidence. Pure: no network, no model.
 * The AI only explains it afterwards; it can never change it.
 *
 * Rules, in order:
 * 1. LIKELY SCAM: at least one red FACT. A red pattern alone is never enough.
 * 2. SUSPICIOUS: a high-risk request together with a red/amber pattern, OR an amber fact
 *    while nothing matched the claimed brand's official site, OR an investment or earnings pitch
 *    with a lure (too good to be true, guaranteed returns, someone else's payout as proof).
 * 3. CAN'T CONFIRM: says money was received (fake credit alerts look identical to real ones).
 * 4. CHECKS INCOMPLETE: key checks (Safe Browsing, domain age, official site) couldn't run.
 * 5. NO SCAM SIGNS FOUND: everything else. Never "safe".
 */
export interface VerdictInput {
  claims: Claims;
  evidence: readonly ToolResult[];
}

export interface VerdictResult {
  verdict: Verdict;
  /** Machine-readable reasons, e.g. "red_fact:Google Safe Browsing" (tests and the trace). */
  reasons: string[];
  /** 1–3 steps, strongest first. */
  actions: Array<{ id: ActionId; vars: ActionVars }>;
  caution: CautionId | null;
  /** Names of key checks that couldn't run (shown to the user). */
  incomplete: string[];
}

/** Requests that hand something over. */
const HIGH_RISK_ACTIONS = new Set(["send_money", "pay", "share_code", "share_personal_info", "install_app"]);
/** A "log in / verify" message with a link counts as a high-risk request too. */
const LOGIN_KINDS = new Set(["login_or_verify", "account_problem"]);
/** With an investment or earnings pitch, any of these makes it Suspicious at least. */
const INVESTMENT_LURES = new Set(["too_good_to_be_true", "guaranteed_returns", "fake_testimonial"]);

export function investmentLure(claims: Claims): boolean {
  return claims.claimKind === "investment_or_earnings" && claims.patterns.some((p) => INVESTMENT_LURES.has(p.type));
}

/** Checks whose failure leaves a real gap. A link that didn't answer doesn't (decision 4). */
const KEY_CHECKS: Record<string, string> = {
  "Google Safe Browsing": "Google Safe Browsing",
  "Domain registration": "domain age",
  "Official website": "official website lookup",
};

export function highRiskRequest(claims: Claims): boolean {
  const acts = claims.requestedActions;
  return acts.some((a) => HIGH_RISK_ACTIONS.has(a)) || (acts.includes("click_link") && !!claims.claimKind && LOGIN_KINDS.has(claims.claimKind));
}

/** The official domain named in an "Official website" row ("official: dhl.com, ..."), if any. */
function officialDomain(evidence: readonly ToolResult[]): string | null {
  for (const r of evidence) {
    if (r.name !== "Official website") continue;
    const m = /official: ([^,\s]+)/.exec(r.evidence) ?? (r.status === "unknown" ? /^([a-z0-9.-]+\.[a-z]{2,})(?:,|$)/i.exec(r.evidence) : null);
    if (m) return m[1];
  }
  return null;
}

function forwardingCode(evidence: readonly ToolResult[]): string | null {
  const r = evidence.find((x) => x.name === "USSD code" && x.kind === "fact" && x.status === "red");
  return r ? r.evidence.split(" · ")[0] : null;
}

export function decideVerdict({ claims, evidence }: VerdictInput): VerdictResult {
  const reasons: string[] = [];
  const redFacts = evidence.filter((r) => r.kind === "fact" && r.status === "red");
  const amberFacts = evidence.filter((r) => r.kind === "fact" && r.status === "amber");
  const warnPatterns = evidence.filter((r) => r.kind === "pattern" && (r.status === "red" || r.status === "amber"));
  const officialMatch = evidence.some((r) => r.name === "Official website" && r.status === "green");
  const risky = highRiskRequest(claims);
  const lure = investmentLure(claims);
  const incomplete = [...new Set(evidence.filter((r) => r.unavailable && KEY_CHECKS[r.name]).map((r) => KEY_CHECKS[r.name]))];

  let verdict: Verdict;
  if (redFacts.length) {
    verdict = "likely_scam";
    reasons.push(...redFacts.map((r) => `red_fact:${r.name}`));
  } else if ((risky && warnPatterns.length) || (amberFacts.length && !officialMatch) || lure) {
    verdict = "suspicious";
    if (risky && warnPatterns.length) reasons.push("high_risk_request_with_pattern");
    if (lure) reasons.push("investment_lure");
    if (amberFacts.length && !officialMatch) reasons.push(...amberFacts.map((r) => `amber_fact:${r.name}`));
  } else if (claims.claimKind === "money_received") {
    verdict = "cant_confirm";
    reasons.push("money_received");
  } else if (incomplete.length) {
    verdict = "checks_incomplete";
    reasons.push(...incomplete.map((c) => `incomplete:${c}`));
  } else {
    verdict = "no_scam_signs";
    reasons.push("no_signs");
  }

  return { verdict, reasons, actions: pickActions(verdict, claims, evidence), caution: pickCaution(verdict, claims), incomplete };
}

function pickCaution(verdict: Verdict, claims: Claims): CautionId | null {
  if (verdict === "likely_scam") return null;
  const promo = claims.claimKind === "marketing" || claims.claimKind === "prize_or_airdrop" || claims.patterns.some((p) => p.type === "prize");
  return promo ? "promotion" : null;
}

/** 1–3 steps picked by rules, strongest first. */
function pickActions(verdict: Verdict, claims: Claims, evidence: readonly ToolResult[]): VerdictResult["actions"] {
  const out: VerdictResult["actions"] = [];
  const add = (id: ActionId, vars: ActionVars = {}) => {
    if (!out.some((a) => a.id === id)) out.push({ id, vars });
  };
  const acts = new Set(claims.requestedActions);
  const patterns = new Set(claims.patterns.map((p) => p.type));
  const warned = verdict === "likely_scam" || verdict === "suspicious";
  const asksMoney = acts.has("send_money") || acts.has("pay");
  const code = forwardingCode(evidence);
  const domain = officialDomain(evidence);
  const brand = claims.claimedSender.name;

  if (code) add("dont_dial_forward", { code });
  if (claims.claimKind === "money_received" && !code) add("check_balance");
  if (warned && claims.claimKind === "investment_or_earnings") {
    add("no_deposit");
    add("receipts_prove_nothing");
  }
  if (warned) {
    if (patterns.has("new_number") && asksMoney) add("call_known_number");
    if (claims.claimKind === "job_offer" && acts.has("pay")) add("no_job_fee");
    if (claims.links.length) add("dont_click");
    if (acts.has("share_code") || acts.has("share_personal_info") || patterns.has("credential_request")) add("never_share_codes");
    if (asksMoney) add("dont_pay");
    if (domain && brand) add("official_route", { domain, brand });
    if (verdict === "likely_scam") add("already_acted");
  } else if (verdict === "checks_incomplete") {
    add("retry");
  }
  if (domain && brand && !warned) add("official_route", { domain, brand });
  if (!out.length || (verdict !== "likely_scam" && out.length < 3 && !out.some((a) => a.id === "trusted_channel"))) add("trusted_channel");
  return out.slice(0, 3);
}

export * from "./text";
export * from "./scam-type";
