import { defaultCheckDeps, runCheck } from "@/lib/agent";
import { cachedExample } from "@/lib/check/example-cache";
import { snapshotFor } from "@/lib/demo/snapshot";
import { CHECK_LIMIT, createRateLimiter } from "@/lib/rate-limit";
import { siteUrl } from "@/lib/site";
import { telegramApi } from "./api";
import { recentIds, type BotDeps } from "./handler";

/**
 * The real bot deps for one token, kept for the life of the server instance (so the rate
 * limiter and the recent update ids carry over between updates). Server-only.
 */
const cache = new Map<string, BotDeps>();

export function botDeps(token: string): BotDeps {
  let deps = cache.get(token);
  if (!deps) {
    deps = {
      api: telegramApi(token),
      // Built-in examples answer from their stored result, like the web chips.
      check: async (input, emit) => {
        const stored = input.text && !input.image ? cachedExample(input.text) : null;
        if (stored) return stored;
        return (await runCheck(input, defaultCheckDeps(snapshotFor), { emit })).result;
      },
      limiter: createRateLimiter(CHECK_LIMIT),
      seen: recentIds(),
      siteUrl: siteUrl(),
    };
    cache.set(token, deps);
  }
  return deps;
}
