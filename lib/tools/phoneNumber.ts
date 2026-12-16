import { parsePhoneNumberFromString, type CountryCode, type NumberType } from "libphonenumber-js/max";
import type { SenderType } from "@/lib/extract/schema";
import type { PhoneFind } from "@/lib/extract/types";
import { row } from "./deps";
import type { ToolMeta, ToolResult } from "./types";

/**
 * Phone number facts from Google's libphonenumber data (max metadata, server-side only):
 * valid or not, country, and line type. Inferences from those facts ("a bank giving a personal
 * mobile number") are separate WARNING PATTERN rows, never facts.
 */
export const meta: ToolMeta = {
  id: "phone-number",
  name: "Phone number",
  kind: "fact",
  source: "libphonenumber (Google's phone numbering data)",
};

export const TYPE_LABEL: Record<NumberType & string, string> = {
  MOBILE: "mobile",
  FIXED_LINE: "landline",
  FIXED_LINE_OR_MOBILE: "landline or mobile",
  VOIP: "internet (VoIP)",
  TOLL_FREE: "toll-free",
  PREMIUM_RATE: "premium-rate",
  SHARED_COST: "shared-cost",
  PERSONAL_NUMBER: "personal (call-forwarding)",
  PAGER: "pager",
  UAN: "company (UAN)",
  VOICEMAIL: "voicemail",
};

const ORG_LABEL: Partial<Record<SenderType, string>> = {
  bank: "a bank",
  government: "a government agency",
  courier: "a delivery company",
  telecom: "a mobile network",
  crypto: "a crypto company",
  retailer: "a shop",
};

const countryName = (code: string | undefined) => {
  if (!code) return null;
  try {
    return new Intl.DisplayNames(["en"], { type: "region" }).of(code) ?? code;
  } catch {
    return code;
  }
};

export function run(
  input: { phone: Pick<PhoneFind, "raw" | "e164">; region?: string | null; sender?: { type: SenderType; countryHint: string | null } },
): ToolResult[] {
  const { phone } = input;
  const region = (input.region && /^[A-Z]{2}$/.test(input.region) ? input.region : "NG") as CountryCode;
  const parsed = parsePhoneNumberFromString(phone.e164 ?? phone.raw, region);
  if (!parsed) {
    return [row(meta, { status: "amber", finding: `${phone.raw} isn't a phone number that can be dialled anywhere.`, evidence: phone.raw })];
  }
  const country = countryName(parsed.country);
  const e164 = parsed.number as string;
  if (!parsed.isValid()) {
    return [
      row(meta, {
        status: "amber",
        finding: `${phone.raw} isn't a valid ${country ? `${country} ` : ""}number: no phone network has been given that number range.`,
        evidence: `${e164} · not in an assigned range`,
      }),
    ];
  }
  const type = parsed.getType();
  const typeLabel = type ? TYPE_LABEL[type] : "number of an unknown type";
  const rows: ToolResult[] = [];
  const costly = type === "PREMIUM_RATE" || type === "SHARED_COST";
  rows.push(
    row(meta, {
      status: costly || type === "PERSONAL_NUMBER" ? "amber" : "unknown",
      finding: `${phone.raw} is a valid ${country ?? "international"} ${typeLabel}${type ? " number" : ""}.${costly ? " Calling it can cost much more than a normal call." : ""}${type === "PERSONAL_NUMBER" ? " These numbers forward calls anywhere, so they hide who answers." : ""}`,
      evidence: `${e164} · ${parsed.country ?? "?"} · ${type ?? "UNKNOWN_TYPE"}`,
    }),
  );

  const org = input.sender ? ORG_LABEL[input.sender.type] : undefined;
  if (org && type === "MOBILE") {
    rows.push(
      row(meta, {
        name: "Phone number",
        kind: "pattern",
        status: "amber",
        finding: `The message claims to be from ${org} but gives a personal mobile number. Organisations usually use official lines listed on their website.`,
        evidence: e164,
        source: "Inferred from the claimed sender and the number type",
      }),
    );
  }
  const hint = input.sender?.countryHint;
  if (hint && parsed.country && hint !== parsed.country && parsed.countryCallingCode) {
    rows.push(
      row(meta, {
        name: "Phone number",
        kind: "pattern",
        status: "amber",
        finding: `The message seems aimed at ${countryName(hint)}, but the number is from ${country}.`,
        evidence: e164,
        source: "Inferred from the message's country and the number",
      }),
    );
  }
  return rows;
}
