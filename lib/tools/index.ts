import * as domainAge from "./domainAge";
import * as linkFollower from "./linkFollower";
import * as lookalikeDomain from "./lookalikeDomain";
import * as officialSite from "./officialSite";
import * as phoneNumber from "./phoneNumber";
import * as safeBrowsing from "./safeBrowsing";
import * as warningPatterns from "./warningPatterns";

export * from "./types";

/** Every verification tool. The agent (lib/agent, Phase 1) chooses which to call. */
export const tools = {
  linkFollower,
  domainAge,
  safeBrowsing,
  officialSite,
  lookalikeDomain,
  phoneNumber,
  warningPatterns,
} as const;
