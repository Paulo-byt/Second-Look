import type { CheckTool } from "@/lib/check/types";
import type { FunctionCall, FunctionDecl } from "@/lib/extract/gemini";
import type { Claims } from "@/lib/extract/types";
import { linkKey } from "@/lib/demo/links";
import { domainInfo } from "@/lib/net/domain";
import { findOfficialByName, isBrandName } from "@/lib/official/registry";
import { fetchableUrl } from "@/lib/tools/checks";
import { siteKey } from "./executor";
import { isUnsafeText } from "./safety";

/**
 * What the agent may call: the Phase 2 tools, each with a required one-line `reason`.
 * The model only ever names a tool and a target; the server checks that the target came from
 * the message (or from a redirect it followed) before anything runs. The model can't add a URL,
 * number or brand of its own, and its reason is shown only after the same wording checks as
 * the explanation.
 */
const reason = { type: "string", description: "One short sentence (max 15 words): why this check helps here." };

export const AGENT_TOOLS: FunctionDecl[] = [
  {
    name: "follow_link",
    description: "Follow a link's redirects by hand (headers only, the page is never opened) and report where it really ends up.",
    parameters: { type: "object", properties: { url: { type: "string", description: "A link exactly as listed in the data." }, reason }, required: ["url", "reason"] },
  },
  {
    name: "domain_age",
    description: "Look up when a domain was registered (RDAP). Brand-new domains are a strong scam sign.",
    parameters: { type: "object", properties: { domain: { type: "string", description: "A domain from the data." }, reason }, required: ["domain", "reason"] },
  },
  {
    name: "safe_browsing",
    description: "Check a link against Google Safe Browsing's list of known phishing and malware sites.",
    parameters: { type: "object", properties: { url: { type: "string" }, reason }, required: ["url", "reason"] },
  },
  {
    name: "lookalike_domain",
    description: "Check whether a link's domain imitates a known brand (look-alike letters, brand in a subdomain, brand plus extra words).",
    parameters: { type: "object", properties: { url: { type: "string" }, reason }, required: ["url", "reason"] },
  },
  {
    name: "official_site",
    description: "Find a brand's official website (curated list or Wikidata, never web search) and compare the message's links and emails with it.",
    parameters: { type: "object", properties: { brand: { type: "string", description: "The brand or organisation the message claims to be from." }, reason }, required: ["brand", "reason"] },
  },
  {
    name: "phone_check",
    description: "Check a phone number: valid or not, country, and line type (mobile, landline, VoIP, premium-rate).",
    parameters: { type: "object", properties: { number: { type: "string" }, reason }, required: ["number", "reason"] },
  },
  {
    name: "ussd_check",
    description: "Check a USSD code (like *123# or **21*number#): call-forwarding codes let scammers take over WhatsApp and bank calls.",
    parameters: { type: "object", properties: { code: { type: "string" }, reason }, required: ["code", "reason"] },
  },
];

/**
 * The declarations sent with a planning call: only tools that could add something for this
 * message. Safe Browsing, domain age and look-alike run on every link, and the USSD check on every
 * code, as guardrails, so they're never offered; domain age is offered for email domains only.
 * A smaller request keeps the planning call fast (it timed out live with all seven declared).
 */
export function planTools(targets: { links: number; phones: number; emails: number }): FunctionDecl[] {
  const want = new Set<string>(["official_site"]);
  if (targets.links) want.add("follow_link");
  if (targets.phones) want.add("phone_check");
  if (targets.emails) want.add("domain_age");
  return AGENT_TOOLS.filter((t) => want.has(t.name));
}

/** A check to run: one tool on one target. */
export interface CheckSpec {
  /** Dedupe key: tool + normalised target. */
  key: string;
  tool: CheckTool;
  /** Normalised target: fetchable URL, host, brand name, E.164/raw number, code. */
  target: string;
  /** Extra URLs for Safe Browsing (redirect hops). */
  urls?: string[];
  always: boolean;
  reason?: string;
  round: 1 | 2;
}

/** Everything a call may legitimately point at. */
export interface AllowedTargets {
  urls: string[];
  hosts: string[];
  brands: string[];
  phones: Array<{ raw: string; e164: string | null }>;
  codes: string[];
}

const digits = (s: string) => s.replace(/\D/g, "");
const squash = (s: string) => s.replace(/\s+/g, "");

export function allowedTargets(claims: Claims, extraUrls: string[] = []): AllowedTargets {
  const urls = [...new Set([...claims.links.map((l) => fetchableUrl(l.url)), ...extraUrls])];
  const hosts = new Set<string>();
  for (const u of urls) {
    try {
      const h = new URL(u).hostname;
      hosts.add(h);
      const reg = domainInfo(h).registrable;
      if (reg) hosts.add(reg);
    } catch {
      /* not a URL */
    }
  }
  for (const e of claims.emails) hosts.add(e.domain);
  const brands = new Set<string>();
  if (isBrandName(claims.claimedSender.name)) brands.add(claims.claimedSender.name);
  return { urls, hosts: [...hosts], brands: [...brands], phones: claims.phoneNumbers.map((p) => ({ raw: p.raw, e164: p.e164 })), codes: claims.ussdCodes.map((c) => c.code) };
}

export const specKey = (tool: CheckTool, target: string) => `${tool}|${target.toLowerCase()}`;

function cleanReason(r: unknown): string | undefined {
  if (typeof r !== "string") return undefined;
  const one = r.replace(/\s+/g, " ").trim().slice(0, 140);
  if (!one || isUnsafeText(one)) return undefined;
  return one;
}

/**
 * Turns the model's function call into a CheckSpec, or null if the tool is unknown or the
 * target isn't one the message (or a followed redirect) gave us.
 */
export function resolveCall(call: FunctionCall, allowed: AllowedTargets, messageText: string, round: 1 | 2): CheckSpec | null {
  const a = call.arguments ?? {};
  const str = (k: string) => (typeof a[k] === "string" ? (a[k] as string).trim() : "");
  const why = cleanReason(a.reason) ?? "Picked by the agent.";
  const spec = (tool: CheckTool, target: string): CheckSpec => ({ key: specKey(tool, target), tool, target, always: false, reason: why, round });

  switch (call.name) {
    case "follow_link":
    case "safe_browsing":
    case "lookalike_domain": {
      const want = str("url");
      if (!want) return null;
      const key = linkKey(fetchableUrl(want));
      const url = allowed.urls.find((u) => linkKey(u) === key);
      return url ? spec(call.name, url) : null;
    }
    case "domain_age": {
      const want = str("domain").toLowerCase().replace(/^[a-z]+:\/\//, "").split("/")[0];
      const host = allowed.hosts.find((h) => h.toLowerCase() === want);
      // One lookup per site: "www.x.com" and "x.com" are the same registration.
      return host ? spec("domain_age", siteKey(host)) : null;
    }
    case "official_site": {
      const want = str("brand");
      if (!want || want.length > 80) return null;
      // The claimed sender, or a brand that is literally named in the message.
      const sender = allowed.brands.find((b) => b.toLowerCase() === want.toLowerCase());
      if (sender) return spec("official_site", sender);
      const listed = findOfficialByName(want);
      if (listed && isBrandName(want) && messageText.toLowerCase().includes(want.toLowerCase())) return spec("official_site", want);
      return null;
    }
    case "phone_check": {
      const d = digits(str("number"));
      if (d.length < 6) return null;
      const p = allowed.phones.find((x) => digits(x.raw) === d || (x.e164 && digits(x.e164) === d) || (x.e164 && digits(x.e164).endsWith(d.replace(/^0/, ""))));
      return p ? spec("phone_check", p.e164 ?? p.raw) : null;
    }
    case "ussd_check": {
      const c = squash(str("code"));
      const code = allowed.codes.find((x) => squash(x) === c);
      return code ? spec("ussd_check", code) : null;
    }
    default:
      return null;
  }
}
