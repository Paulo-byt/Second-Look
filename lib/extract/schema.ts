import { z } from "zod";

/**
 * What Gemini must return for one message. This zod schema is the single source:
 * it is sent to the model as a JSON Schema (response_format) and used to validate
 * the reply. Unknown keys are stripped, so a hostile message can't add fields.
 */
export const SENDER_TYPES = [
  "bank",
  "courier",
  "government",
  "telecom",
  "employer",
  "family_or_friend",
  "crypto",
  "retailer",
  "other",
  "unknown",
] as const;

export const CHANNELS = ["sms", "email", "whatsapp", "dm", "unknown"] as const;

export const ACTIONS = [
  "click_link",
  "call_number",
  "dial_code",
  "reply",
  "pay",
  "send_money",
  "share_code",
  "share_personal_info",
  "install_app",
  "other",
] as const;

export const PATTERN_TYPES = [
  "urgency",
  "secrecy",
  "new_number",
  "threat",
  "prize",
  "too_good_to_be_true",
  "payment_redirect",
  "unexpected_fee",
  "credential_request",
  "impersonation",
  "fake_testimonial",
  "guaranteed_returns",
] as const;

/** What the message is about: the kind of claim it makes. */
export const CLAIM_KINDS = [
  "money_received",
  "investment_or_earnings",
  "account_problem",
  "delivery",
  "prize_or_airdrop",
  "job_offer",
  "money_request",
  "login_or_verify",
  "marketing",
  "routine_info",
  "other",
] as const;

export type ClaimKind = (typeof CLAIM_KINDS)[number];
export type SenderType = (typeof SENDER_TYPES)[number];
export type Channel = (typeof CHANNELS)[number];
export type Action = (typeof ACTIONS)[number];
export type PatternType = (typeof PATTERN_TYPES)[number];

const quote = z
  .string()
  .describe("Copied character for character from the message text. Never paraphrased, never invented.");

export const AiExtractionSchema = z.object({
  language: z
    .string()
    .describe('ISO 639-1 code of the message\'s main language, e.g. "en", "fr", "yo", "ha", "ig". Use "pcm" for Nigerian Pidgin.'),
  channelGuess: z.enum(CHANNELS).describe("Most likely channel the message came through."),
  claimKind: z
    .enum(CLAIM_KINDS)
    .describe(
      "What the message is about. money_received only when it says money was sent TO THE READER. Someone else's payout, withdrawal or receipt used to sell a scheme is investment_or_earnings.",
    ),
  claimedSender: z.object({
    name: z.string().nullable().describe("Who the message says it is from, as written. null if not stated."),
    type: z.enum(SENDER_TYPES),
    countryHint: z
      .string()
      .nullable()
      .describe("ISO 3166-1 alpha-2 country the message seems aimed at (from currency, phone format, brand). null if unclear."),
  }),
  links: z.array(z.string()).describe("Every URL or domain exactly as written, including obfuscated forms like hxxp or dhl[.]com."),
  phoneNumbers: z.array(z.string()).describe("Every phone number exactly as written. Not USSD codes."),
  ussdCodes: z.array(z.string()).describe('Every USSD or dial code exactly as written, e.g. "*400*2#", "**21*08031234567#".'),
  emails: z.array(z.string()).describe("Every email address exactly as written."),
  amounts: z
    .array(
      z.object({
        text: quote.describe("The amount exactly as written, e.g. \"₦850\", \"45k\", \"$2,500\"."),
        currency: z.string().nullable().describe("ISO 4217 code (NGN, USD, EUR, GBP...) or null if not stated."),
        value: z.number().nullable().describe("Numeric value, e.g. 45k = 45000."),
      }),
    )
    .describe("Money amounts mentioned."),
  requestedActions: z.array(z.enum(ACTIONS)).describe("What the message asks the reader to do. Empty if nothing."),
  patterns: z
    .array(z.object({ type: z.enum(PATTERN_TYPES), quote }))
    .describe("Scam warning patterns in the wording, each with the exact quote that shows it."),
  highlights: z
    .array(
      z.object({
        quote: quote.describe("Short exact phrase from the message (under 120 characters)."),
        status: z.enum(["red", "amber"]).describe("red = strong scam signal; amber = warning sign."),
        reason: z.string().describe("Plain English, under 8 words, e.g. \"Asks for your PIN\"."),
      }),
    )
    .describe("Exact phrases a careful reader should notice. At most 8. A normal message may have none."),
  extractedText: z
    .string()
    .nullable()
    .describe(
      "Only for a screenshot: the message text in reading order, exactly as shown, without phone interface text. Several messages: one paragraph each, newest last. null for text input.",
    ),
});

export type AiExtraction = z.infer<typeof AiExtractionSchema>;

/** JSON Schema sent to Gemini as response_format. */
export function aiResponseJsonSchema(): Record<string, unknown> {
  const schema = z.toJSONSchema(AiExtractionSchema) as Record<string, unknown>;
  delete schema.$schema;
  return schema;
}
