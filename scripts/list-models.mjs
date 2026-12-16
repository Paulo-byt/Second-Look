// npm run models: lists the Gemini models your key can use and checks the
// GEMINI_MODEL / GEMINI_FALLBACK_MODEL / GEMINI_FALLBACK_MODEL_2 IDs from .env.local. Prints no secrets.
import { GoogleGenAI } from "@google/genai";

try {
  process.loadEnvFile(".env.local");
} catch {
  /* fall back to the real environment */
}
if (!process.env.GEMINI_API_KEY) {
  console.error("GEMINI_API_KEY is not set (.env.local).");
  process.exit(1);
}

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
const models = [];
for await (const m of await ai.models.list({ config: { pageSize: 200 } })) models.push(m);

const filter = new RegExp(process.argv[2] ?? "flash", "i");
console.log(`${models.length} models visible; showing names matching /${filter.source}/\n`);
for (const m of models.filter((m) => filter.test(m.name ?? ""))) {
  console.log(
    `${(m.name ?? "").replace(/^models\//, "").padEnd(44)} in ${String(m.inputTokenLimit ?? "?").padStart(8)}  out ${String(m.outputTokenLimit ?? "?").padStart(6)}  ${m.thinking ? "thinking" : ""}`,
  );
}
console.log("");
for (const key of ["GEMINI_MODEL", "GEMINI_FALLBACK_MODEL", "GEMINI_FALLBACK_MODEL_2"]) {
  const id = process.env[key];
  const found = models.some((m) => m.name === `models/${id}`);
  console.log(`${key.padEnd(22)} ${String(id).padEnd(32)} ${found ? "FOUND" : "NOT FOUND"}`);
}
