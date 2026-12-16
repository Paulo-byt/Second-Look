import type { Highlight } from "@/lib/check/types";
import type { Action, Channel, ClaimKind, PatternType, SenderType } from "./schema";

/** Where a find came from. Regex finds are never dropped; AI-only finds must appear in the text. */
export type FindSource = "regex" | "ai" | "both";

export interface LinkFind {
  /** Exactly as written in the message. */
  raw: string;
  /** De-obfuscated, e.g. "hxxps://dhl[.]com" -> "https://dhl.com". Never fetched here. */
  url: string;
  host: string;
  obfuscated: boolean;
  source: FindSource;
}

export interface PhoneFind {
  raw: string;
  /** E.164, e.g. "+2348030000001". null if it couldn't be parsed. */
  e164: string | null;
  /** ISO 3166-1 alpha-2, e.g. "NG". */
  country: string | null;
  /** false when the number is possible in length but not in an assigned range (or unparseable). */
  valid: boolean;
  source: FindSource;
}

export interface EmailFind {
  raw: string;
  address: string;
  domain: string;
  source: FindSource;
}

export interface AmountFind {
  raw: string;
  /** ISO 4217 or null when the message doesn't say. */
  currency: string | null;
  value: number | null;
  source: FindSource;
}

export interface UssdFind {
  /** Exactly as written. */
  raw: string;
  /** Without spaces, e.g. "*400*2#". */
  code: string;
  source: FindSource;
}

export interface PatternFind {
  type: PatternType;
  quote: string;
}

export interface Claims {
  language: string;
  channelGuess: Channel;
  /** What the message is about. null when the AI was busy. */
  claimKind: ClaimKind | null;
  claimedSender: { name: string | null; type: SenderType; countryHint: string | null };
  links: LinkFind[];
  phoneNumbers: PhoneFind[];
  ussdCodes: UssdFind[];
  emails: EmailFind[];
  amounts: AmountFind[];
  requestedActions: Action[];
  patterns: PatternFind[];
}

/** "limit": the AI is out because today's free quota is used up on every model. */
export type AiStatus = "ok" | "busy" | "limit";

export interface Extraction {
  /** The text every quote refers to: the pasted text, the text read from a screenshot, or both. */
  messageText: string;
  source: "text" | "screenshot" | "text+screenshot";
  claims: Claims;
  highlights: Highlight[];
  aiStatus: AiStatus;
  /** Model that produced the AI part, or null for regex-only. Not sent to the client. */
  model: string | null;
  /** Quotes from the model that weren't exact substrings and were dropped. Diagnostics only. */
  droppedQuotes: number;
  /** Failed model attempts (kind/status only). Diagnostics; not sent to the client. */
  aiFailures: Array<{ model: string; kind: string; status?: number; detail?: string; skipped?: true }>;
}

export type { Action, Channel, ClaimKind, PatternType, SenderType };
