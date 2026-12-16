import { row } from "./deps";
import type { ToolMeta, ToolResult } from "./types";

/**
 * USSD codes (*123#), checked deterministically against the GSM supplementary-service codes
 * for call forwarding (3GPP TS 22.030). A code that turns on forwarding to a number is a red
 * FACT: scammers use it to receive your WhatsApp and bank verification calls.
 * No carrier-specific codes are added: only the GSM standard ones (see docs/DECISIONS.md).
 */
export const meta: ToolMeta = {
  id: "ussd-code",
  name: "USSD code",
  kind: "fact",
  source: "GSM call-forwarding codes (3GPP TS 22.030)",
};

/** GSM call-forwarding service codes. */
const FORWARDING: Record<string, string> = {
  "21": "all your calls",
  "67": "your calls when you're busy",
  "61": "your calls when you don't answer",
  "62": "your calls when your phone is off or unreachable",
  "002": "all your calls (every forwarding type)",
  "004": "your calls whenever you don't take them",
};

export type UssdKind = "forward_to_number" | "forward_on" | "forward_off" | "forward_status" | "service";

export interface UssdAnalysis {
  kind: UssdKind;
  code: string;
  /** For forwarding: which calls. */
  what?: string;
  /** The number calls would go to, when the code includes one. */
  number?: string;
}

/** Normalises "* 21 * 0803 #" to "*21*0803#". */
export function normalizeUssd(raw: string): string {
  return raw.replace(/\s+/g, "");
}

export function analyzeUssd(raw: string): UssdAnalysis {
  const code = normalizeUssd(raw);
  // Procedures (TS 22.030): ** register, * activate, # deactivate, ## erase, *# interrogate.
  const m = /^(\*\*|\*#|\*|##|#)(\d{2,3})(?:\*([^#*]*))?(?:\*[^#]*)?#$/.exec(code);
  if (m && FORWARDING[m[2]]) {
    const [, proc, sc, sia] = m;
    const what = FORWARDING[sc];
    const number = sia && /\d{4,}/.test(sia) ? sia : undefined;
    if ((proc === "**" || proc === "*") && number) return { kind: "forward_to_number", code, what, number };
    if (proc === "**" || proc === "*") return { kind: "forward_on", code, what };
    if (proc === "*#") return { kind: "forward_status", code, what };
    return { kind: "forward_off", code, what };
  }
  return { kind: "service", code };
}

export function run(input: { code: string; requestsMoney?: boolean }): ToolResult[] {
  const a = analyzeUssd(input.code);
  const rows: ToolResult[] = [];
  switch (a.kind) {
    case "forward_to_number":
      rows.push(
        row(meta, {
          status: "red",
          finding: `Dialling ${a.code} forwards ${a.what} to ${a.number}. Scammers use this to take over WhatsApp and bank verification calls.`,
          evidence: `${a.code} · GSM call forwarding to ${a.number}`,
        }),
      );
      break;
    case "forward_on":
      rows.push(
        row(meta, {
          status: "amber",
          finding: `Dialling ${a.code} turns on call forwarding for ${a.what} to a number already set on the line. Only dial it if you set that up yourself.`,
          evidence: `${a.code} · GSM call forwarding on`,
        }),
      );
      break;
    case "forward_off":
      rows.push(row(meta, { status: "unknown", finding: `${a.code} switches call forwarding off. It doesn't forward your calls.`, evidence: `${a.code} · GSM call forwarding off` }));
      break;
    case "forward_status":
      rows.push(row(meta, { status: "unknown", finding: `${a.code} only checks whether call forwarding is on. It doesn't change anything.`, evidence: `${a.code} · GSM call forwarding status` }));
      break;
    default:
      rows.push(
        row(meta, {
          status: "unknown",
          finding: `${a.code} is a USSD service code: dialling it sends a request to your network or a service on it. It isn't a call-forwarding code.`,
          evidence: a.code,
        }),
      );
      // A long digit group (like a 10-digit account number) inside a code sent with a money request.
      if (input.requestsMoney && /\d{10,}/.test(a.code)) {
        rows.push(
          row(meta, {
            kind: "pattern",
            status: "amber",
            finding: `This code includes a long number, like a bank account. Bank USSD codes with an account number in them can send money as soon as you dial.`,
            evidence: a.code,
            source: "Inferred from the code and the message's request",
          }),
        );
      }
  }
  return rows;
}
