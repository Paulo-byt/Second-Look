/**
 * Shared by the live tool scripts (eval:tools, snapshot:demo): turns a demo link or a test
 * message into the claims the tools run on, without Gemini (regex finds plus the sender the
 * test data says the message claims). Live scripts only; never part of npm test.
 */
import testData from "@/data/test-messages.json";
import { DEMO_LINKS, fillDemoLinks, type DemoLink } from "@/lib/demo/links";
import type { SenderType } from "@/lib/extract/schema";
import { regexOnlyClaims } from "@/lib/extract/merge";
import { regexPrepass } from "@/lib/extract/regex";
import type { Claims } from "@/lib/extract/types";

const BRAND_TYPE: Record<string, SenderType> = {
  DHL: "courier",
  FedEx: "courier",
  UPS: "courier",
  Binance: "crypto",
  Coinbase: "crypto",
};

export function claimsForLink(link: DemoLink): Claims {
  const finds = regexPrepass(link.url);
  return {
    ...regexOnlyClaims(finds),
    claimedSender: { name: link.brand, type: BRAND_TYPE[link.brand] ?? "other", countryHint: null },
  };
}

export interface MessageCase {
  id: string;
  text: string;
  claims: Claims;
  expect: { noRedFacts?: boolean; ussd?: string[] };
}

export function messageCases(): MessageCase[] {
  return testData.messages.map((m) => {
    const text = fillDemoLinks(m.text);
    const e = m.expect as { senderName?: string; senderType?: string; noRedFacts?: boolean; ussd?: string[] };
    const claims = regexOnlyClaims(regexPrepass(text));
    claims.claimedSender = { name: e.senderName ?? null, type: (e.senderType as SenderType) ?? (e.senderName ? "other" : "unknown"), countryHint: "NG" };
    // Money requests matter to the USSD check; the AI normally supplies these.
    if (/\bpay\b|send (me|am)|fee/i.test(text)) claims.requestedActions = ["pay"];
    return { id: m.id, text, claims, expect: { noRedFacts: e.noRedFacts, ussd: e.ussd } };
  });
}

export { DEMO_LINKS };
