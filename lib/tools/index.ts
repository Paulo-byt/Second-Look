/**
 * Types only. Safe to import from client components. The tools themselves use node:
 * modules and Google's full phone metadata, so they are imported only by server code
 * (lib/tools/checks.ts, lib/tools/metas.ts).
 */
export * from "./types";
