import { CHECK_LIMIT, createRateLimiter, type RateLimiter } from "@/lib/rate-limit";

/** Live web checks per IP (example chips replay stored results and don't count). */
let limiter: RateLimiter = createRateLimiter(CHECK_LIMIT);

export const webLimiter = () => limiter;

/** Test helper. */
export function resetWebLimiter() {
  limiter = createRateLimiter(CHECK_LIMIT);
}
