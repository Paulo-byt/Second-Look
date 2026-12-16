import { nodeDns, type DnsFn } from "@/lib/net/dns";
import { NetError, nodeHttp, type HttpFn } from "@/lib/net/http";
import { toolResult, type ToolKind, type ToolMeta, type ToolResult, type ToolStatus } from "./types";

/** What a network tool needs. Injected so unit tests never touch the network. */
export interface ToolDeps {
  http: HttpFn;
  dns: DnsFn;
  now: () => Date;
  /** Server-side only (rule e). Undefined = Safe Browsing not set up. */
  safeBrowsingKey?: string;
  /** Epoch ms when the whole tool budget ends. Every call gets at most what's left. */
  deadline: number;
}

/** Total time all tools together may take. */
export const TOOL_BUDGET_MS = 6000;

/** SECOND_LOOK_OFFLINE=1 (set by npm test): every network call fails as "offline". */
const offlineHttp: HttpFn = async () => {
  throw new NetError("network", "offline (tests)");
};
const offlineDns: DnsFn = async () => null;

export function defaultToolDeps(budgetMs = TOOL_BUDGET_MS): ToolDeps {
  const offline = process.env.SECOND_LOOK_OFFLINE === "1";
  return {
    http: offline ? offlineHttp : nodeHttp,
    dns: offline ? offlineDns : nodeDns,
    now: () => new Date(),
    safeBrowsingKey: process.env.SAFE_BROWSING_API_KEY || undefined,
    deadline: Date.now() + budgetMs,
  };
}

/** Time left for one call: its own cap, or what's left of the budget if that's less. */
export function timeLeft(deps: Pick<ToolDeps, "deadline">, capMs: number): number {
  return Math.max(0, Math.min(capMs, deps.deadline - Date.now()));
}

/** Builds a result row for a tool, validated against the contract (rule f). */
export function row(
  meta: ToolMeta,
  r: { status: ToolStatus; finding: string; evidence?: string; kind?: ToolKind; source?: string; name?: string; unavailable?: boolean },
): ToolResult {
  return toolResult({
    name: r.name ?? meta.name,
    kind: r.kind ?? meta.kind,
    status: r.status,
    finding: r.finding,
    evidence: r.evidence ?? "",
    source: r.source ?? meta.source,
    ...(r.unavailable ? { unavailable: true } : {}),
  });
}

/** "1 time" / "3 times". */
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
