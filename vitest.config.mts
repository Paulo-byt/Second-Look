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
  },
});
