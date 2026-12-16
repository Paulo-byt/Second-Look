import type { Verdict } from "@/lib/check/types";
import type { ScamType } from "./scam-type";

/**
 * The server's own wording: headlines, "What to do" steps and caution lines, in English and
 * Nigerian Pidgin. Used as-is when the AI explanation is unavailable or rejected, and given to
 * the model as the meaning it must keep when it rewrites them in the message's language.
 * Never "safe", "legit" or "genuine" (CLAUDE.md rule c).
 */
export type TemplateLang = "en" | "pcm";

export const ACTION_IDS = [
  "dont_dial_forward",
  "dont_click",
  "never_share_codes",
  "call_known_number",
  "no_job_fee",
  "dont_pay",
  "no_deposit",
  "receipts_prove_nothing",
  "check_balance",
  "official_route",
  "already_acted",
  "retry",
  "trusted_channel",
] as const;
export type ActionId = (typeof ACTION_IDS)[number];

export interface ActionVars {
  code?: string;
  domain?: string;
  brand?: string;
}

const ACTIONS: Record<ActionId, Record<TemplateLang, (v: ActionVars) => string>> = {
  dont_dial_forward: {
    en: (v) => `Don't dial ${v.code ?? "the code"}. If you already did, dial ##002# to cancel call forwarding.`,
    pcm: (v) => `No dial ${v.code ?? "that code"}. If you don dial am, dial ##002# make e cancel call forwarding.`,
  },
  dont_click: {
    en: () => "Don't open the link or enter any details on it.",
    pcm: () => "No open the link, and no put any details for there.",
  },
  never_share_codes: {
    en: () => "Never share an OTP, PIN, password or recovery phrase. No real company will ask you for it.",
    pcm: () => "No ever give anybody your OTP, PIN, password or recovery phrase. No real company go ask you for am.",
  },
  call_known_number: {
    en: () => "Call them on the number you already have for them before sending anything.",
    pcm: () => "Call dem for the number wey you don get for dem before you send anything.",
  },
  no_job_fee: {
    en: () => "Real employers don't charge you to get a job. Don't pay the fee.",
    pcm: () => "Real employer no dey collect money before dem give you work. No pay that fee.",
  },
  dont_pay: {
    en: () => "Don't pay or send money because of this message.",
    pcm: () => "No pay or send any money because of dis message.",
  },
  no_deposit: {
    en: () => "Don't deposit money. Platforms that show big withdrawals to get new deposits usually stop paying once you've paid in.",
    pcm: () => "No deposit any money. Platform wey dey show big withdrawal make people pay in, dem dey stop to pay once you don pay.",
  },
  receipts_prove_nothing: {
    en: () => "Screenshots of receipts are easy to fake; they prove nothing.",
    pcm: () => "Screenshot of receipt easy to fake; e no prove anything.",
  },
  check_balance: {
    en: () => "Check your balance in your bank's app. Don't release goods or money until the money shows there.",
    pcm: () => "Check your balance for your bank app. No release goods or money until the money show for there.",
  },
  official_route: {
    en: (v) => `If you want to check, go to ${v.domain} yourself or use the official ${v.brand} app, not anything in this message.`,
    pcm: (v) => `If you wan check, go ${v.domain} by yourself or use the official ${v.brand} app. No use anything wey dey dis message.`,
  },
  already_acted: {
    en: () => "If you already clicked, paid or shared details, call your bank or the company now on a number you trust.",
    pcm: () => "If you don already click, pay or give details, call your bank or the company now now for number wey you trust.",
  },
  retry: {
    en: () => "Try again in a minute so every check can run.",
    pcm: () => "Try again after small time make all the check fit run.",
  },
  trusted_channel: {
    en: () => "If anything still feels off, contact the sender using a number or website you already trust.",
    pcm: () => "If anything still dey worry you, contact the sender with number or website wey you already trust.",
  },
};

export function actionText(id: ActionId, lang: TemplateLang, vars: ActionVars = {}): string {
  return ACTIONS[id][lang](vars);
}

const HEADLINES: Record<Verdict, Record<TemplateLang, string>> = {
  likely_scam: {
    en: "This message shows clear signs of a scam.",
    pcm: "Dis message get clear sign say na scam.",
  },
  suspicious: {
    en: "Some things in this message don't add up. Be careful.",
    pcm: "Some tins for dis message no add up. Shine your eye.",
  },
  cant_confirm: {
    en: "A message like this can't prove that money arrived. Fake alerts look exactly like real ones.",
    pcm: "Message like dis no fit prove say money land. Fake alert dey look exactly like real one.",
  },
  checks_incomplete: {
    en: "We couldn't finish every check, and what we could check showed no scam signs.",
    pcm: "We no fit finish all the check, and wetin we check no show scam sign.",
  },
  no_scam_signs: {
    en: "We found no scam signs in what we checked.",
    pcm: "We no see any scam sign for wetin we check.",
  },
};

/**
 * Sharper headlines that name the scam, used for "Likely scam" and "Suspicious" when the scam
 * type is known (lib/verdict/scam-type.ts). They describe what the message looks like; the
 * verdict label above them stays the code's.
 */
const SCAM_HEADLINES: Record<Exclude<ScamType, "fake_credit_alert">, Record<TemplateLang, string>> = {
  parcel_fee: {
    en: "This looks like a fake delivery notice made to get a fee or your card details.",
    pcm: "Dis one resemble fake delivery message wey wan collect fee or your card details.",
  },
  account_suspension: {
    en: "This looks like a fake account alert made to get your login or bank details.",
    pcm: "Dis one resemble fake account alert wey wan collect your login or bank details.",
  },
  new_number: {
    en: "This looks like someone pretending to be a person you know, to get money from you.",
    pcm: "Dis one resemble person wey dey pretend say na your person, make you send am money.",
  },
  fake_investment: {
    en: "This looks like a fake payout used to get you to deposit.",
    pcm: "Dis one resemble fake payout wey dem dey use make you deposit money.",
  },
  job_fee: {
    en: "This looks like a fake job offer that wants you to pay first.",
    pcm: "Dis one resemble fake job offer wey wan make you pay money first.",
  },
  fake_prize: {
    en: "This looks like a fake prize used to get your money or your details.",
    pcm: "Dis one resemble fake prize wey dem dey use collect your money or your details.",
  },
  call_forwarding: {
    en: "This code would forward your calls to a stranger, who could then take over your accounts.",
    pcm: "Dis code go forward your calls go another person, wey fit use am enter your accounts.",
  },
};

export function headlineText(verdict: Verdict, lang: TemplateLang, type: ScamType | null = null): string {
  if (type && type !== "fake_credit_alert" && (verdict === "likely_scam" || verdict === "suspicious")) return SCAM_HEADLINES[type][lang];
  return HEADLINES[verdict][lang];
}

export const CAUTION_IDS = ["promotion"] as const;
export type CautionId = (typeof CAUTION_IDS)[number];

const CAUTIONS: Record<CautionId, Record<TemplateLang, string>> = {
  promotion: {
    en: "This looks like a promotion. Only use the company's official app or website, and never pay a fee to claim a prize.",
    pcm: "Dis one resemble promo. Use only the company official app or website, and no pay any fee to collect prize.",
  },
};

export function cautionText(id: CautionId, lang: TemplateLang): string {
  return CAUTIONS[id][lang];
}

/** Template language for a message language: Pidgin gets Pidgin, everything else English. */
export const templateLang = (language: string): TemplateLang => (language === "pcm" ? "pcm" : "en");
