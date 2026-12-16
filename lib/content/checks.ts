import type { CheckTool } from "@/lib/check/types";

/**
 * The eight checks, for /how-it-works: what each asks, where the answer comes from, and what
 * its colours mean. Keep in line with the tool files' headers (lib/tools/*.ts).
 * Green means ONE thing: a match with the claimed brand's official website.
 */
export interface CheckInfo {
  tool: CheckTool;
  asks: string;
  source: string;
  kind: "fact" | "pattern";
  red?: string;
  amber?: string;
  green?: string;
  neutral: string;
}

export const CHECKS: readonly CheckInfo[] = [
  {
    tool: "official_site",
    asks: "Does the link go to the claimed brand's official website?",
    source: "Our curated list, then Wikidata (official website, P856). Never a web search.",
    kind: "fact",
    red: "The link goes somewhere other than the brand's official website.",
    amber: "An email address isn't on the brand's official domain.",
    green: "The link goes to (or ends at) the official website. The only green there is.",
    neutral: "No official website could be confirmed, or no brand was named.",
  },
  {
    tool: "safe_browsing",
    asks: "Is the link on Google's list of known dangerous sites?",
    source: "Google Safe Browsing (Lookup API).",
    kind: "fact",
    red: "Google lists it as phishing, malware or unwanted software.",
    neutral: "Not listed. New scam sites often aren't yet, so this is never a clean bill of health.",
  },
  {
    tool: "domain_age",
    asks: "When was the link's domain registered?",
    source: "The domain's registry, over RDAP.",
    kind: "fact",
    red: "Registered under 30 days ago, or the domain can't exist.",
    amber: "Registered under 180 days ago.",
    neutral: "Older, or the registry doesn't publish dates.",
  },
  {
    tool: "lookalike_domain",
    asks: "Does the domain imitate a known brand's?",
    source: "Compared with official domains (curated list, Wikidata).",
    kind: "fact",
    red: "Look-alike letters, a typo of the brand, or the brand dressed up in a subdomain.",
    amber: "The brand's name inside another domain or path, or a bare IP address.",
    neutral: "It doesn't imitate any brand we check against.",
  },
  {
    tool: "follow_link",
    asks: "Where does the link really go?",
    source: "Its redirects, followed by hand: headers only, at most 5 hops, never the page.",
    kind: "fact",
    amber: "A shortener, a redirect loop, a bad certificate, or a private address.",
    neutral: "Where it ends, or that it doesn't resolve right now.",
  },
  {
    tool: "phone_check",
    asks: "Is the number real, and what kind of line is it?",
    source: "Google's libphonenumber data.",
    kind: "fact",
    amber: "It can't be dialled, or the line type doesn't fit who the message claims to be.",
    neutral: "A valid number of an ordinary type.",
  },
  {
    tool: "ussd_check",
    asks: "What would dialling this code do?",
    source: "GSM call-forwarding codes (3GPP TS 22.030).",
    kind: "fact",
    red: "It turns on call forwarding to a number: your calls, and bank verification calls, go to a stranger.",
    amber: "It changes call forwarding in another way.",
    neutral: "An ordinary service code.",
  },
  {
    tool: "warning_patterns",
    asks: "Does the wording use a scam's tricks?",
    source: "The message's own words, read by the AI. Every quote must appear in the message.",
    kind: "pattern",
    red: "It asks for a code, PIN, password or recovery phrase.",
    amber: "Urgency, threats, secrecy, a fee, a prize, guaranteed returns, someone else's payout as proof.",
    neutral: "Nothing in the wording stood out.",
  },
];
