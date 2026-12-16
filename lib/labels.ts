import type { Action, Channel, ClaimKind, PatternType, SenderType } from "@/lib/extract/schema";

export const CLAIM_KIND_LABEL: Record<ClaimKind, string> = {
  money_received: "Money received",
  investment_or_earnings: "An investment or earnings scheme",
  account_problem: "A problem with your account",
  delivery: "A delivery",
  prize_or_airdrop: "A prize or airdrop",
  job_offer: "A job offer",
  money_request: "A request for money",
  login_or_verify: "Log in or verify details",
  marketing: "A promotion",
  routine_info: "Routine information",
  other: "Something else",
};

/** Plain-English UI labels for extraction values. */
export const SENDER_LABEL: Record<SenderType, string> = {
  bank: "Bank",
  courier: "Courier or delivery",
  government: "Government agency",
  telecom: "Mobile network",
  employer: "Employer or recruiter",
  family_or_friend: "Family or friend",
  crypto: "Crypto or investment",
  retailer: "Shop or retailer",
  other: "Other",
  unknown: "Not stated",
};

export const CHANNEL_LABEL: Record<Channel, string> = {
  sms: "SMS",
  email: "Email",
  whatsapp: "WhatsApp",
  dm: "Social media DM",
  unknown: "Not sure",
};

export const ACTION_LABEL: Record<Action, string> = {
  click_link: "Click a link",
  call_number: "Call a number",
  dial_code: "Dial a code",
  reply: "Reply",
  pay: "Pay a fee",
  send_money: "Send money",
  share_code: "Share a code (OTP, PIN)",
  share_personal_info: "Share personal details",
  install_app: "Install an app",
  other: "Something else",
};

export const PATTERN_LABEL: Record<PatternType, string> = {
  urgency: "Urgency",
  secrecy: "Secrecy",
  new_number: "New number",
  threat: "Threat",
  prize: "Prize or reward",
  too_good_to_be_true: "Too good to be true",
  payment_redirect: "Payment to a new account",
  unexpected_fee: "Unexpected fee",
  credential_request: "Asks for codes or passwords",
  impersonation: "Impersonation",
  fake_testimonial: "Someone else's payout as proof",
  guaranteed_returns: "Guaranteed returns",
};

/** Actions that hand something to the sender. */
export const RISKY_ACTIONS: ReadonlySet<Action> = new Set([
  "pay",
  "send_money",
  "share_code",
  "share_personal_info",
  "install_app",
]);

export function languageName(code: string): string | null {
  if (!code || code === "und") return null;
  if (code === "pcm") return "Nigerian Pidgin";
  try {
    return new Intl.DisplayNames(["en"], { type: "language" }).of(code) ?? code;
  } catch {
    return code;
  }
}

export function countryName(code: string | null): string | null {
  if (!code) return null;
  try {
    return new Intl.DisplayNames(["en"], { type: "region" }).of(code) ?? code;
  } catch {
    return code;
  }
}

export function formatAmount(currency: string | null, value: number | null): string | null {
  if (value === null) return null;
  if (!currency) return value.toLocaleString("en");
  try {
    return new Intl.NumberFormat("en", { style: "currency", currency, currencyDisplay: "code", minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(value);
  } catch {
    return `${currency} ${value.toLocaleString("en")}`;
  }
}

/**
 * The raw text already states the amount ("₦850", "NGN 45,000.00"), so the formatted form would
 * only repeat it. "15k" or "fifty thousand" still get the formatted amount beside them.
 */
export function sameAmount(raw: string, value: number | null): boolean {
  const digits = raw.replace(/[^\d.]/g, "");
  return digits !== "" && Number(digits) === value;
}
