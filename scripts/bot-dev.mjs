/**
 * npm run bot:dev: runs the Telegram bot locally by long polling, with the DEV bot's token
 * (TELEGRAM_BOT_TOKEN in .env.local; the dev bot never has a webhook). Same handler as the
 * production webhook. Uses Gemini's daily quota for every live check. Ctrl+C to stop.
 *
 * Loads the TypeScript entry through Vite's module runner (already installed with Vitest), so
 * the "@/..." imports resolve exactly as in the app. No extra dependency.
 */
import { fileURLToPath } from "node:url";
import { runnerImport } from "vite";

const root = fileURLToPath(new URL("../", import.meta.url));
const entry = fileURLToPath(new URL("./bot-dev-main.ts", import.meta.url));

const { module } = await runnerImport(entry, {
  configFile: false,
  root,
  cacheDir: "node_modules/.vite-bot",
  logLevel: "error",
  resolve: { alias: { "@": root } },
});
await module.main();
