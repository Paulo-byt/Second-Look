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
        // Gemini 2.x has no thinking_level (its Flash-Lite doesn't think by default).
        generation_config: /^gemini-2\./.test(model) ? { max_output_tokens: 4096 } : { thinking_level: "low", max_output_tokens: 4096 },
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
  /** Tried in order: main, then fallback, then fallback2. */
  models: { main: string; fallback?: string; fallback2?: string };
  /** The whole chain stops after this long; then the regex-only "busy" state. Default 12 s. */
  budgetMs?: number;
  /** Cap for one attempt on the main model, so a hang leaves time for the fallbacks. Default 8 s. */
  mainAttemptMs?: number;
  /** Wait before the one retry on the main model after a 503. Default 800 ms. */
  retryDelayMs?: number;
  nonce?: () => string;
  sleep?: (ms: number) => Promise<void>;
}

export const CHAIN_BUDGET_MS = 12_000;
/** An attempt with less time than this left isn't worth starting. */
const MIN_ATTEMPT_MS = 1500;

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

const quietLogs = () => !!process.env.VITEST && !process.env.SECOND_LOOK_LIVE;

/**
 * The model chain:
 * - 503 on the main model: one retry on the main after ~800 ms, then the next model;
 * - 429 (rate limit): straight to the next model, no retry;
 * - timeout, other 5xx or malformed output: the next model;
 * - anything else (e.g. 400): stop, the next model would fail the same way.
 * The whole chain is capped at ~12 s; after that, the caller returns the regex-only "busy" state.
 */
export async function runAiExtraction(
  input: { text?: string; image?: { data: string; mimeType: string } },
  deps: AiDeps,
): Promise<AiOutcome> {
  if (!deps.generate || !deps.models.main) return { ok: false, failure: "not_configured", attempts: 0, failures: [] };
  const chain = [...new Set([deps.models.main, deps.models.fallback, deps.models.fallback2].filter((m): m is string => !!m))];
  const deadline = Date.now() + (deps.budgetMs ?? CHAIN_BUDGET_MS);
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));

  const schema = aiResponseJsonSchema();
  let failure: AiFailure = "other";
  let attempts = 0;
  let retriedMain = false;
  const failures: AttemptFailure[] = [];
  for (let i = 0; i < chain.length; i++) {
    const model = chain[i];
    const left = deadline - Date.now();
    if (left < MIN_ATTEMPT_MS) {
      failure = "timeout";
      break;
    }
    attempts++;
    recordGeminiRequest(model);
    try {
      const raw = await deps.generate({
        model,
        systemInstruction: SYSTEM_INSTRUCTION,
        input: buildInput({ ...input, nonce: (deps.nonce ?? makeNonce)() }),
        schema,
        timeoutMs: i === 0 ? Math.min(left, deps.mainAttemptMs ?? 8000) : left,
      });
      const data = parseAiOutput(raw);
      if (process.env.NODE_ENV === "development") console.info(`[gemini] answered by ${model}`);
      return { ok: true, data, model, attempts, failures };
    } catch (err) {
      failure = classifyError(err);
      const status = typeof (err as { status?: unknown })?.status === "number" ? (err as { status: number }).status : undefined;
      failures.push({ model, kind: failure, status, detail: String((err as Error)?.message ?? err).slice(0, 160) });
      if (!quietLogs()) console.warn(`[gemini] ${model} failed: ${failure}${status ? ` (${status})` : ""}`);
      if (!RETRYABLE.has(failure)) break;
      // Main model "high demand" 503s are often momentary: one quick retry before moving on.
      if (i === 0 && status === 503 && !retriedMain && deadline - Date.now() > (deps.retryDelayMs ?? 800) + MIN_ATTEMPT_MS) {
        retriedMain = true;
        await sleep(deps.retryDelayMs ?? 800);
        i--; // same model again
      }
    }
  }
  return { ok: false, failure, attempts, failures };
}

/** Deps from the environment. Keys are read server-side only (rule e). */
export function defaultAiDeps(): AiDeps {
  const key = process.env.GEMINI_API_KEY;
  return {
    generate: key ? geminiGenerate(key) : null,
    models: {
      main: process.env.GEMINI_MODEL ?? "",
      fallback: process.env.GEMINI_FALLBACK_MODEL || undefined,
      fallback2: process.env.GEMINI_FALLBACK_MODEL_2 || undefined,
    },
  };
}
