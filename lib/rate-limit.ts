import { createHash } from "node:crypto";

/**
 * Per-person limit on live checks: the free Gemini quota is shared by everyone, so one person
 * can't spend it all. Best-effort and in memory, per server instance (no paid store): a sliding
 * window of request times per key. Keys are hashed, so no IP address or Telegram id is kept as
 * is, and nothing here is logged.
 */
export interface RateLimiter {
  /** Counts one request for `key` if it's under the limit. */
  take(key: string, now?: number): { ok: true; remaining: number } | { ok: false; retryAfterMs: number };
}

export const CHECK_LIMIT = { limit: 6, windowMs: 10 * 60_000 } as const;

export function createRateLimiter({ limit, windowMs, maxKeys = 20_000 }: { limit: number; windowMs: number; maxKeys?: number }): RateLimiter {
  const hits = new Map<string, number[]>();

  const prune = (now: number) => {
    for (const [k, times] of hits) {
      if (times[times.length - 1] <= now - windowMs) hits.delete(k);
    }
    // Still too many keys (a flood of distinct ones): drop the oldest. Map keeps insertion order.
    for (const k of hits.keys()) {
      if (hits.size <= maxKeys) break;
      hits.delete(k);
    }
  };

  return {
    take(key, now = Date.now()) {
      const k = hashKey(key);
      const recent = (hits.get(k) ?? []).filter((t) => t > now - windowMs);
      if (recent.length >= limit) {
        hits.set(k, recent);
        return { ok: false, retryAfterMs: recent[0] + windowMs - now };
      }
      recent.push(now);
      hits.delete(k); // re-insert: most recently used last
      hits.set(k, recent);
      if (hits.size > maxKeys) prune(now);
      return { ok: true, remaining: limit - recent.length };
    },
  };
}

export function hashKey(key: string): string {
  return createHash("sha256").update(`second-look:${key}`).digest("hex").slice(0, 24);
}

/**
 * The caller's IP for rate limiting. On Vercel, x-forwarded-for is set by the platform (any
 * client-sent value is overwritten); its first entry is the client. "local" when there is none.
 */
export function clientIp(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || headers.get("x-real-ip")?.trim() || "local";
}

/** "8 minutes", "1 minute", "30 seconds": for friendly limit messages. */
export function waitText(ms: number): string {
  const s = Math.max(1, Math.ceil(ms / 1000));
  if (s < 60) return `${s} second${s === 1 ? "" : "s"}`;
  const m = Math.ceil(s / 60);
  return `${m} minute${m === 1 ? "" : "s"}`;
}
