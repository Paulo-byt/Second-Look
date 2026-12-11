import { GoogleGenAI } from "@google/genai";
import { recordGeminiRequest } from "@/lib/usage";
import { buildInput, makeNonce, SYSTEM_INSTRUCTION, type InputPart } from "./prompt";
import { aiResponseJsonSchema, AiExtractionSchema, type AiExtraction } from "./schema";

/** One model call. Returns the raw JSON text. Injected so tests never touch the network. */
export type GenerateFn = (args: {
  model: string;
  systemInstruction: string;
  input: InputPart[];
  schema: Record<string, unknown>;
  timeoutMs: number;
}) => Promise<string>;

export type AiFailure = "rate_limit" | "timeout" | "server" | "bad_output" | "other";

export class AiCallError extends Error {
  constructor(
    readonly kind: AiFailure,
    message: string,
  ) {
    super(message);
    this.name = "AiCallError";
  }
}

/** Failures worth one more try on the fallback model. */
const RETRYABLE: ReadonlySet<AiFailure> = new Set(["rate_limit", "timeout", "server", "bad_output"]);

export function classifyError(err: unknown): AiFailure {
  if (err instanceof AiCallError) return err.kind;
  const e = err as { status?: unknown; name?: unknown; code?: unknown; message?: unknown };
  const status = typeof e?.status === "number" ? e.status : undefined;
  if (status === 429) return "rate_limit";
  if (status !== undefined && status >= 500) return "server";
  const name = String(e?.name ?? "");
  if (/timeout|abort/i.test(name) || /timed? ?out/i.test(String(e?.message ?? ""))) return "timeout";
  if (/RESOURCE_EXHAUSTED|quota/i.test(String(e?.message ?? ""))) return "rate_limit";
  return "other";
}

/** Real Gemini call via the Interactions API. `store: false`: nothing is kept server-side (rule d). */
export function geminiGenerate(apiKey: string): GenerateFn {
  const ai = new GoogleGenAI({ apiKey });
  return async ({ model, systemInstruction, input, schema, timeoutMs }) => {
    const interaction = await ai.interactions.create(
      {
        model,
        system_instruction: systemInstruction,
        input,
        response_format: { type: "text", mime_type: "application/json", schema },
        // Gemini 3+: no temperature/top_p/top_k. Low thinking is enough for extraction.
        generation_config: { thinking_level: "low", max_output_tokens: 4096 },
        store: false,
      },
      { timeout_ms: timeoutMs, retries: { strategy: "none" }, signal: AbortSignal.timeout(timeoutMs + 1000) },
    );
    const text = interaction.output_text;
    if (!text) throw new AiCallError("bad_output", `empty output (status ${interaction.status ?? "?"})`);
    return text;
  };
}

/** Parses the model's reply. Unknown keys are stripped; anything off-schema is a failure. */
export function parseAiOutput(raw: string): AiExtraction {
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    throw new AiCallError("bad_output", "reply is not JSON");
  }
  const parsed = AiExtractionSchema.safeParse(json);
  if (!parsed.success) throw new AiCallError("bad_output", `reply doesn't match the schema: ${parsed.error.issues[0]?.message}`);
  return parsed.data;
}

export interface AiDeps {
  generate: GenerateFn | null;
  models: { main: string; fallback?: string };
  /** Per-attempt timeouts. The fallback gets longer: by then the service is under load. */
  timeoutMs?: { main: number; fallback: number };
  nonce?: () => string;
}

/** One failed attempt. Kind and HTTP status only: never message content (rule d). */
export interface AttemptFailure {
  model: string;
  kind: AiFailure;
  status?: number;
  /** Short error text for local diagnostics (eval script). Not logged on the server. */
  detail?: string;
}

export type AiOutcome =
  | { ok: true; data: AiExtraction; model: string; attempts: number; failures: AttemptFailure[] }
  | { ok: false; failure: AiFailure | "not_configured"; attempts: number; failures: AttemptFailure[] };

/** Main model, then once on the fallback for 429 / timeout / 5xx / malformed output. */
export async function runAiExtraction(
  input: { text?: string; image?: { data: string; mimeType: string } },
  deps: AiDeps,
): Promise<AiOutcome> {
  if (!deps.generate || !deps.models.main) return { ok: false, failure: "not_configured", attempts: 0, failures: [] };
  const chain = [deps.models.main];
  if (deps.models.fallback && deps.models.fallback !== deps.models.main) chain.push(deps.models.fallback);

  const schema = aiResponseJsonSchema();
  let failure: AiFailure = "other";
  let attempts = 0;
  const failures: AttemptFailure[] = [];
  for (const [i, model] of chain.entries()) {
    attempts++;
    recordGeminiRequest(model);
    try {
      const raw = await deps.generate({
        model,
        systemInstruction: SYSTEM_INSTRUCTION,
        input: buildInput({ ...input, nonce: (deps.nonce ?? makeNonce)() }),
        schema,
        timeoutMs: (i === 0 ? deps.timeoutMs?.main : deps.timeoutMs?.fallback) ?? (i === 0 ? 15_000 : 20_000),
      });
      return { ok: true, data: parseAiOutput(raw), model, attempts, failures };
    } catch (err) {
      failure = classifyError(err);
      const status = typeof (err as { status?: unknown })?.status === "number" ? (err as { status: number }).status : undefined;
      failures.push({ model, kind: failure, status, detail: String((err as Error)?.message ?? err).slice(0, 160) });
      if (!process.env.VITEST || process.env.SECOND_LOOK_LIVE) {
        console.warn(`[gemini] ${model} failed: ${failure}${status ? ` (${status})` : ""}`);
      }
      if (!RETRYABLE.has(failure)) break;
    }
  }
  return { ok: false, failure, attempts, failures };
}

/** Deps from the environment. Keys are read server-side only (rule e). */
export function defaultAiDeps(): AiDeps {
  const key = process.env.GEMINI_API_KEY;
  return {
    generate: key ? geminiGenerate(key) : null,
    models: { main: process.env.GEMINI_MODEL ?? "", fallback: process.env.GEMINI_FALLBACK_MODEL || undefined },
  };
}
