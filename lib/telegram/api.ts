/**
 * A tiny Telegram Bot API client: plain fetch, no SDK. Calls only api.telegram.org, a fixed
 * trusted host (like the Gemini SDK, so not through lib/net/http.ts, which guards requests to
 * hosts taken from messages). The token is never logged or put in an error message.
 */
export class TelegramError extends Error {
  constructor(
    readonly method: string,
    readonly code: number,
    readonly description: string,
    /** Seconds to wait (Telegram's flood control, 429). */
    readonly retryAfter?: number,
  ) {
    super(`Telegram ${method} failed: ${code} ${description}`);
    this.name = "TelegramError";
  }
}

export interface TelegramApi {
  call<T = unknown>(method: string, params?: Record<string, unknown>, opts?: { timeoutMs?: number }): Promise<T>;
  /** Downloads a file from getFile's file_path, refusing anything over maxBytes. */
  download(filePath: string, maxBytes: number): Promise<Uint8Array>;
}

const API = "https://api.telegram.org";

export function telegramApi(token: string, fetchImpl: typeof fetch = fetch): TelegramApi {
  return {
    async call<T>(method: string, params: Record<string, unknown> = {}, opts: { timeoutMs?: number } = {}): Promise<T> {
      let res: Response;
      try {
        res = await fetchImpl(`${API}/bot${token}/${method}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(params),
          signal: AbortSignal.timeout(opts.timeoutMs ?? 10_000),
        });
      } catch (err) {
        throw new TelegramError(method, 0, (err as Error)?.name === "TimeoutError" ? "timed out" : "network error");
      }
      const data = (await res.json().catch(() => null)) as
        | { ok: true; result: T }
        | { ok: false; error_code?: number; description?: string; parameters?: { retry_after?: number } }
        | null;
      if (!data) throw new TelegramError(method, res.status, "bad response");
      if (!data.ok) throw new TelegramError(method, data.error_code ?? res.status, data.description ?? "error", data.parameters?.retry_after);
      return data.result;
    },

    async download(filePath, maxBytes) {
      if (!/^[\w./-]+$/.test(filePath)) throw new TelegramError("download", 0, "bad file path");
      let res: Response;
      try {
        res = await fetchImpl(`${API}/file/bot${token}/${filePath}`, { signal: AbortSignal.timeout(10_000) });
      } catch {
        throw new TelegramError("download", 0, "network error");
      }
      if (!res.ok) throw new TelegramError("download", res.status, "download failed");
      const declared = Number(res.headers.get("content-length") ?? "0");
      if (declared > maxBytes) throw new TelegramError("download", 413, "file too large");
      const bytes = new Uint8Array(await res.arrayBuffer());
      if (bytes.byteLength > maxBytes) throw new TelegramError("download", 413, "file too large");
      return bytes;
    },
  };
}
