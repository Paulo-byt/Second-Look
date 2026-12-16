import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Node environment only: API routes and lib code are tested directly,
// so no jsdom / Testing Library (keeps installs and RAM small).
export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./", import.meta.url)) },
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    // No network in npm test: Gemini and every tool's network are mocked. Real keys in the shell are ignored.
    env: {
      GEMINI_API_KEY: "",
      GEMINI_MODEL: "test-main",
      GEMINI_FALLBACK_MODEL: "test-fallback",
      GEMINI_FALLBACK_MODEL_2: "",
      SAFE_BROWSING_API_KEY: "",
      SECOND_LOOK_OFFLINE: "1",
    },
  },
});
