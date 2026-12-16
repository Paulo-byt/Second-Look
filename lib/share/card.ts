import { VERDICT_LABEL, type EvidenceItem, type Verdict } from "@/lib/check/types";
import type { Claims } from "@/lib/extract/types";
import { PATTERN_LABEL } from "@/lib/labels";
import { PUBLIC_SITE_URL } from "@/lib/site";
import { namedScamType, SCAM_TYPE_LABEL, scamType } from "@/lib/verdict/scam-type";

/**
 * "Warn someone": what the share image says. Built ONLY from fixed wording chosen by the
 * result's labels (verdict, scam type, the kind of the strongest finding) plus the link's domain,
 * defanged. Never the message text, a quote, a name, a number or an evidence line (those can
 * carry message content). Nothing is stored or uploaded: the image is drawn in the browser.
 * Pure and client-safe; tests/share.test.ts checks no message text gets in.
 */
export interface ShareCardContent {
  verdict: Verdict;
  verdictLabel: string;
  tone: "red" | "amber" | "neutral";
  scamType: string | null;
  /** The strongest red (else amber) finding, in plain fixed words. */
  topFlag: string | null;
  /** The message's first link's domain, defanged ("example[.]com"). */
  domain: string | null;
  /** The site, without the scheme. */
  site: string;
}

/** Fact rows by check name: plain words, no values. */
const FACT_FLAG: Record<string, Partial<Record<"red" | "amber", string>>> = {
  "Google Safe Browsing": { red: "Google lists the link as dangerous." },
  "Domain registration": { red: "The link's website is brand new or can't exist.", amber: "The link's website was registered only recently." },
  "Look-alike domain": { red: "The link imitates a well-known brand's name.", amber: "The link looks like a well-known brand's name." },
  "Official website": { red: "The link isn't the brand's official website.", amber: "The link isn't on the brand's official website." },
  "Link destination": { red: "The link secretly sends you somewhere else.", amber: "The link redirects somewhere else." },
  "Link shortener": { red: "The link hides where it goes.", amber: "The link hides where it goes behind a shortener." },
  "Phone number": { red: "The phone number doesn't fit who it claims to be.", amber: "The phone number doesn't fit who it claims to be." },
  "USSD code": { red: "The code would forward your calls to a stranger.", amber: "It asks you to dial a code." },
};

/** Pattern rows by pattern label: plain words. */
const PATTERN_FLAG: Record<string, string> = {
  [PATTERN_LABEL.urgency]: "It rushes you with a deadline.",
  [PATTERN_LABEL.secrecy]: "It asks you to keep it secret.",
  [PATTERN_LABEL.new_number]: "It claims to be someone you know on a new number.",
  [PATTERN_LABEL.threat]: "It threatens a block or a loss if you don't act.",
  [PATTERN_LABEL.prize]: "It offers a prize or reward.",
  [PATTERN_LABEL.too_good_to_be_true]: "The offer is too good to be true.",
  [PATTERN_LABEL.payment_redirect]: "It asks you to pay into an unusual account.",
  [PATTERN_LABEL.unexpected_fee]: "It asks for a fee first.",
  [PATTERN_LABEL.credential_request]: "It asks for a code, PIN, password or recovery phrase.",
  [PATTERN_LABEL.impersonation]: "It pretends to be someone it may not be.",
  [PATTERN_LABEL.fake_testimonial]: "It uses someone else's payout as proof.",
  [PATTERN_LABEL.guaranteed_returns]: "It promises guaranteed profits.",
};

function flagFor(row: EvidenceItem): string | null {
  if (row.status !== "red" && row.status !== "amber") return null;
  if (row.kind === "pattern") return PATTERN_FLAG[row.name] ?? null;
  return FACT_FLAG[row.name]?.[row.status] ?? null;
}

const defangHost = (host: string) => host.replace(/\./g, "[.]");

export function shareCardContent(r: { verdict: Verdict; claims: Claims; evidence: readonly EvidenceItem[] }): ShareCardContent {
  const type = namedScamType(r.verdict, scamType(r.claims, r.evidence));
  const ranked = [...r.evidence].sort((a, b) => rank(a) - rank(b));
  const topFlag = ranked.map(flagFor).find((f): f is string => !!f) ?? null;
  const host = r.claims.links[0]?.host?.toLowerCase().replace(/^www\./, "") || null;
  return {
    verdict: r.verdict,
    verdictLabel: VERDICT_LABEL[r.verdict],
    tone: r.verdict === "likely_scam" ? "red" : r.verdict === "suspicious" || r.verdict === "cant_confirm" ? "amber" : "neutral",
    scamType: type ? SCAM_TYPE_LABEL[type] : null,
    topFlag,
    domain: host && /^[a-z0-9.-]+$/.test(host) ? defangHost(host) : null,
    site: PUBLIC_SITE_URL.replace(/^https?:\/\//, ""),
  };
}

/** Red facts first, then red patterns, amber facts, amber patterns. */
function rank(e: EvidenceItem): number {
  const s = e.status === "red" ? 0 : e.status === "amber" ? 2 : 4;
  return s + (e.kind === "fact" ? 0 : 1);
}

const CHROME = ["Second Look", "CHECKED A MESSAGE", "A WARNING, PASSED ON", "TOP RED FLAG", "LINK IN THE MESSAGE", "Got one too? Check it free at", "No checker catches every scam."];

/** Every fixed string a share image can contain (all but the domain and the site). */
export const SHARE_FIXED_TEXT: ReadonlySet<string> = new Set([
  ...CHROME,
  ...Object.values(VERDICT_LABEL),
  ...Object.values(SCAM_TYPE_LABEL),
  ...Object.values(PATTERN_FLAG),
  ...Object.values(FACT_FLAG).flatMap((f) => Object.values(f)),
]);

/** Every string the image will contain, in order (the renderer draws only these). */
export function shareCardLines(c: ShareCardContent): string[] {
  return [
    "Second Look",
    c.tone === "neutral" ? "CHECKED A MESSAGE" : "A WARNING, PASSED ON",
    c.verdictLabel,
    ...(c.scamType ? [c.scamType] : []),
    ...(c.topFlag ? ["TOP RED FLAG", c.topFlag] : []),
    ...(c.domain ? ["LINK IN THE MESSAGE", c.domain] : []),
    "Got one too? Check it free at",
    c.site,
    "No checker catches every scam.",
  ];
}
