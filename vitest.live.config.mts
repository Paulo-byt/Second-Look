import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";
import { defineConfig } from "vitest/config";

/**
 * Opt-in LIVE scripts that call the real Gemini API (npm run eval:extract,
 * npm run cache:examples). Never part of npm test. Keys come from .env.local.
 */
const env = existsSync(".env.local") ? parseEnv(readFileSync(".env.local", "utf8")) : {};

export default defineConfig({
  // Separate cache from npm test, so a live run and the unit tests can't trip over each other.
  cacheDir: "node_modules/.vite-live",
  resolve: {
    alias: { "@": fileURLToPath(new URL("./", import.meta.url)) },
  },
  test: {
    environment: "node",
    include: ["scripts/**/*.live.ts"],
    env: { ...(env as Record<string, string>), SECOND_LOOK_LIVE: "1" },
    testTimeout: 15 * 60_000,
    disableConsoleIntercept: true,
    reporters: ["dot"],
    fileParallelism: false,
  },
});
