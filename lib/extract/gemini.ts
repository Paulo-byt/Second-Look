import { GoogleGenAI } from "@google/genai";
import { pacificDay, recordGeminiRequest } from "@/lib/usage";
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

/** "quota": the model's DAILY free-tier quota is used up (a 429 naming a per-day limit). */
export type AiFailure = "rate_limit" | "quota" | "timeout" | "server" | "bad_output" | "other";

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
const RETRYABLE: ReadonlySet<AiFailure> = new Set(["rate_limit", "quota", "timeout", "server", "bad_output"]);

/** Gemini names the quota that ran out, e.g. "GenerateRequestsPerDayPerProjectPerModel-FreeTier". */
const DAILY_QUOTA = /PerDay|per day|daily/i;

export function classifyError(err: unknown): AiFailure {
  if (err instanceof AiCallError) return err.kind;
  const e = err as { status?: unknown; name?: unknown; code?: unknown; message?: unknown };
  const status = typeof e?.status === "number" ? e.status : undefined;
  const message = String(e?.message ?? "");
  if (status === 429) return DAILY_QUOTA.test(message) ? "quota" : "rate_limit";
  if (status !== undefined && status >= 500) return "server";
  const name = String(e?.name ?? "");
  if (/timeout|abort/i.test(name) || /timed? ?out/i.test(message)) return "timeout";
  if (/RESOURCE_EXHAUSTED|quota/i.test(message)) return DAILY_QUOTA.test(message) ? "quota" : "rate_limit";
  return "other";
}

/**
 * Models whose daily quota ran out, with the Pacific day it happened (the quota resets at
 * Pacific midnight). They're skipped without a request until the day changes, so a spent
 * quota costs no time. In memory, per server instance.
 */
const quotaSpent = new Map<string, string>();
const quotaSpentToday = (model: string) => quotaSpent.get(model) === pacificDay();
/** Test helper. */
export function resetQuotaState() {
  quotaSpent.clear();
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
  /** Not sent: the model's daily quota was already known to be spent. */
  skipped?: true;
}

export type ChainOutcome<T> =
  | { ok: true; data: T; model: string; attempts: number; failures: AttemptFailure[] }
  | { ok: false; failure: AiFailure | "not_configured"; attempts: number; failures: AttemptFailure[] };

export type AiOutcome = ChainOutcome<AiExtraction>;

const quietLogs = () => !!process.env.VITEST && !process.env.SECOND_LOOK_LIVE;

/** Settings for one run of the model chain. */
export interface ChainSettings {
  models: AiDeps["models"];
  budgetMs?: number;
  mainAttemptMs?: number;
  retryDelayMs?: number;
  sleep?: (ms: number) => Promise<void>;
  /** For dev logs only, e.g. "extract", "plan", "explain". */
  label?: string;
}

/**
 * The model chain, shared by every Gemini call (extraction, agent planning, explanation):
 * - 503 on the main model: one retry on the main after ~800 ms, then the next model;
 * - 429 (rate limit): straight to the next model, no retry; a DAILY-quota 429 also marks the
 *   model spent until Pacific midnight, and when every model is spent the outcome is "quota";
 * - timeout, other 5xx or malformed output: the next model;
 * - anything else (e.g. 400): stop, the next model would fail the same way.
 * The whole chain is capped (default ~12 s). Every attempt is counted (lib/usage.ts).
 */
export async function runModelChain<T>(
  settings: ChainSettings,
  attempt: (model: string, timeoutMs: number) => Promise<T>,
): Promise<ChainOutcome<T>> {
  if (!settings.models.main) return { ok: false, failure: "not_configured", attempts: 0, failures: [] };
  const chain = [...new Set([settings.models.main, settings.models.fallback, settings.models.fallback2].filter((m): m is string => !!m))];
  const deadline = Date.now() + (settings.budgetMs ?? CHAIN_BUDGET_MS);
  const sleep = settings.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const retryDelay = settings.retryDelayMs ?? 800;
  const tag = settings.label ? `${settings.label} ` : "";

  let failure: AiFailure = "other";
  let attempts = 0;
  let retriedMain = false;
  const failures: AttemptFailure[] = [];
  for (let i = 0; i < chain.length; i++) {
    const model = chain[i];
    if (quotaSpentToday(model)) {
      failure = "quota";
      failures.push({ model, kind: "quota", skipped: true, detail: "daily quota already used up today" });
      continue;
    }
    const left = deadline - Date.now();
    if (left < MIN_ATTEMPT_MS) {
      failure = "timeout";
      break;
    }
    attempts++;
    recordGeminiRequest(model);
    try {
      const data = await attempt(model, i === 0 ? Math.min(left, settings.mainAttemptMs ?? 8000) : left);
      if (process.env.NODE_ENV === "development") console.info(`[gemini] ${tag}answered by ${model}`);
      return { ok: true, data, model, attempts, failures };
    } catch (err) {
      failure = classifyError(err);
      const status = typeof (err as { status?: unknown })?.status === "number" ? (err as { status: number }).status : undefined;
      failures.push({ model, kind: failure, status, detail: String((err as Error)?.message ?? err).slice(0, 160) });
      if (!quietLogs()) console.warn(`[gemini] ${tag}${model} failed: ${failure}${status ? ` (${status})` : ""}`);
      if (failure === "quota") quotaSpent.set(model, pacificDay());
      if (!RETRYABLE.has(failure)) break;
      // Main model "high demand" 503s are often momentary: one quick retry before moving on.
      if (i === 0 && status === 503 && !retriedMain && deadline - Date.now() > retryDelay + MIN_ATTEMPT_MS) {
        retriedMain = true;
        await sleep(retryDelay);
        i--; // same model again
      }
    }
  }
  // "quota" only when EVERY model's daily quota is spent: then the AI is out until tomorrow.
  const allSpent = chain.every((m) => failures.some((f) => f.model === m && f.kind === "quota"));
  if (failure === "quota" && !allSpent) failure = "rate_limit";
  return { ok: false, failure: allSpent ? "quota" : failure, attempts, failures };
}

/** The extraction call, run through the model chain. */
export async function runAiExtraction(
  input: { text?: string; image?: { data: string; mimeType: string } },
  deps: AiDeps,
): Promise<AiOutcome> {
  const generate = deps.generate;
  if (!generate || !deps.models.main) return { ok: false, failure: "not_configured", attempts: 0, failures: [] };
  const schema = aiResponseJsonSchema();
  return runModelChain({ ...deps, label: "extract" }, async (model, timeoutMs) => {
    const raw = await generate({
      model,
      systemInstruction: SYSTEM_INSTRUCTION,
      input: buildInput({ ...input, nonce: (deps.nonce ?? makeNonce)() }),
      schema,
      timeoutMs,
    });
    return parseAiOutput(raw);
  });
}

// ---------------------------------------------------------------- function calling (agent)

/** A function the agent may call. `parameters` is a JSON Schema object. */
export interface FunctionDecl {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

export interface FunctionCall {
  name: string;
  arguments: Record<string, unknown>;
}

/** One function-calling turn. Returns the calls the model asked for (possibly none). */
export type CallToolsFn = (args: {
  model: string;
  systemInstruction: string;
  input: InputPart[];
  tools: FunctionDecl[];
  timeoutMs: number;
}) => Promise<FunctionCall[]>;

/** Real function-calling call via the Interactions API. Stateless (`store: false`): no conversation kept. */
export function geminiCallTools(apiKey: string): CallToolsFn {
  const ai = new GoogleGenAI({ apiKey });
  return async ({ model, systemInstruction, input, tools, timeoutMs }) => {
    const interaction = await ai.interactions.create(
      {
        model,
        system_instruction: systemInstruction,
        input,
        tools: tools.map((t) => ({ type: "function" as const, name: t.name, description: t.description, parameters: t.parameters })),
        // Planning only names tools and targets: the lowest thinking level is enough, and "low"
        // timed out live on both models. Gemini 2.x has no thinking_level.
        generation_config: /^gemini-2\./.test(model)
          ? { max_output_tokens: 1024, tool_choice: "auto" }
          : { thinking_level: "minimal", max_output_tokens: 1024, tool_choice: "auto" },
        store: false,
      },
      { timeout_ms: timeoutMs, retries: { strategy: "none" }, signal: AbortSignal.timeout(timeoutMs + 1000) },
    );
    const calls: FunctionCall[] = [];
    for (const step of interaction.steps ?? []) {
      if (step.type === "function_call") calls.push({ name: step.name, arguments: (step.arguments ?? {}) as Record<string, unknown> });
    }
    if (!calls.length && interaction.status && interaction.status !== "completed") {
      throw new AiCallError("bad_output", `no tool calls (status ${interaction.status})`);
    }
    return calls;
  };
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
