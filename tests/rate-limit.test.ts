import { describe, expect, it } from "vitest";
import { clientIp, createRateLimiter, hashKey, waitText } from "@/lib/rate-limit";

describe("rate limiter", () => {
  it("allows `limit` requests per window, then says how long to wait", () => {
    const rl = createRateLimiter({ limit: 3, windowMs: 1000 });
    expect(rl.take("a", 0)).toEqual({ ok: true, remaining: 2 });
    expect(rl.take("a", 100)).toEqual({ ok: true, remaining: 1 });
    expect(rl.take("a", 200)).toEqual({ ok: true, remaining: 0 });
    expect(rl.take("a", 300)).toEqual({ ok: false, retryAfterMs: 700 });
    // Sliding window: the first request expires at 1000.
    expect(rl.take("a", 1000).ok).toBe(true);
    expect(rl.take("a", 1001).ok).toBe(false);
  });

  it("keeps people apart", () => {
    const rl = createRateLimiter({ limit: 1, windowMs: 1000 });
    expect(rl.take("ip:1", 0).ok).toBe(true);
    expect(rl.take("ip:1", 1).ok).toBe(false);
    expect(rl.take("tg:1", 1).ok).toBe(true);
  });

  it("stays bounded under a flood of distinct keys", () => {
    const rl = createRateLimiter({ limit: 1, windowMs: 60_000, maxKeys: 50 });
    for (let i = 0; i < 500; i++) rl.take(`k${i}`, i);
    // The newest key is still limited; the map was pruned rather than grown without end.
    expect(rl.take("k499", 600).ok).toBe(false);
  });

  it("hashes keys: no raw IP or user id is kept", () => {
    expect(hashKey("ip:203.0.113.7")).toMatch(/^[0-9a-f]{24}$/);
    expect(hashKey("ip:203.0.113.7")).not.toContain("203");
  });

  it("reads the client IP from the platform headers", () => {
    expect(clientIp(new Headers({ "x-forwarded-for": "203.0.113.7, 10.0.0.1" }))).toBe("203.0.113.7");
    expect(clientIp(new Headers({ "x-real-ip": "198.51.100.2" }))).toBe("198.51.100.2");
    expect(clientIp(new Headers())).toBe("local");
  });

  it("words the wait", () => {
    expect(waitText(400)).toBe("1 second");
    expect(waitText(30_000)).toBe("30 seconds");
    expect(waitText(61_000)).toBe("2 minutes");
    expect(waitText(60_000)).toBe("1 minute");
  });
});
