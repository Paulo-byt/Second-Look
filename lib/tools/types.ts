/**
 * The shared contract every verification tool returns (CLAUDE.md rule f).
 *
 * kind
 *   "fact"    = checked against an outside source (DNS, RDAP, Safe Browsing, Wikidata, ...).
 *               The UI labels it VERIFIED FACT when it found something (red, amber, green).
 *   "pattern" = inferred from the wording of the message. The UI labels it WARNING PATTERN.
 *   A neutral row (unknown) is labelled CHECKED whatever its kind, or COULDN'T CHECK when the
 *   check couldn't run: see evidenceLabel().
 *
 * status
 *   "red"     = a red flag
 *   "amber"   = a warning sign worth weighing
 *   "green"   = matches the claimed brand's official website. Nothing else is green (an old
 *               domain or "not on Safe Browsing" is neutral). Never a promise of safety.
 *   "unknown" = no signal either way: the check couldn't run, or what it found neither raises
 *               nor lowers suspicion (e.g. "Not on Google's known-threat list"). Grey in the UI.
 */
export const TOOL_KINDS = ["fact", "pattern"] as const;
export const TOOL_STATUSES = ["red", "amber", "green", "unknown"] as const;

export type ToolKind = (typeof TOOL_KINDS)[number];
export type ToolStatus = (typeof TOOL_STATUSES)[number];

export interface ToolResult {
  /** Short human label for the check, e.g. "Domain registration". */
  name: string;
  kind: ToolKind;
  status: ToolStatus;
  /** One plain-English sentence: what the check found. */
  finding: string;
  /** The raw value the user can verify, shown in mono. Empty when nothing was found. Never invented. */
  evidence: string;
  /** Where the fact came from, e.g. "RDAP registry lookup". */
  source: string;
  /**
   * Only for a stored result (demo snapshot): when it was checked, ISO 8601. The UI then says
   * "Checked on <date>". Live results leave it out.
   */
  checkedAt?: string;
  /**
   * The check couldn't run (timeout, network or service error, not configured). Always with
   * status "unknown". The verdict uses it to say which checks are incomplete.
   */
  unavailable?: boolean;
}

export type EvidenceLabel = "Verified fact" | "Warning pattern" | "Checked" | "Couldn't check";

/**
 * The label every surface shows on a row (web, bot, agent prompt). "Verified fact" only for a
 * fact that found something (red, amber or green); a neutral row says "Checked", and a check that
 * couldn't run says "Couldn't check", so nothing neutral reads like a verified finding.
 */
export function evidenceLabel(r: Pick<ToolResult, "kind" | "status" | "unavailable">): EvidenceLabel {
  if (r.status === "unknown") return r.unavailable ? "Couldn't check" : "Checked";
  return r.kind === "fact" ? "Verified fact" : "Warning pattern";
}

const isNonEmptyString = (v: unknown): v is string => typeof v === "string" && v.trim().length > 0;

/** Runtime guard for anything that claims to be a ToolResult (e.g. model or network output). */
export function isToolResult(value: unknown): value is ToolResult {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    isNonEmptyString(v.name) &&
    (TOOL_KINDS as readonly unknown[]).includes(v.kind) &&
    (TOOL_STATUSES as readonly unknown[]).includes(v.status) &&
    isNonEmptyString(v.finding) &&
    typeof v.evidence === "string" &&
    isNonEmptyString(v.source) &&
    (v.checkedAt === undefined || (typeof v.checkedAt === "string" && !Number.isNaN(Date.parse(v.checkedAt)))) &&
    (v.unavailable === undefined || (v.unavailable === true && v.status === "unknown"))
  );
}

/** Builds a ToolResult and throws if it breaks the contract. Use in every tool. */
export function toolResult(input: ToolResult): ToolResult {
  if (!isToolResult(input)) {
    throw new TypeError(`Invalid ToolResult from "${String((input as { name?: unknown })?.name)}"`);
  }
  return {
    name: input.name,
    kind: input.kind,
    status: input.status,
    finding: input.finding,
    evidence: input.evidence,
    source: input.source,
    ...(input.checkedAt ? { checkedAt: input.checkedAt } : {}),
    ...(input.unavailable ? { unavailable: true } : {}),
  };
}

/** Static description of a tool. */
export interface ToolMeta {
  id: string;
  name: string;
  kind: ToolKind;
  source: string;
}

/** Honest placeholder result for a tool that has not been built yet. */
export function notCheckedYet(meta: ToolMeta): ToolResult {
  return toolResult({
    name: meta.name,
    kind: meta.kind,
    status: "unknown",
    finding: "This check isn't connected yet.",
    evidence: "",
    source: meta.source,
  });
}
