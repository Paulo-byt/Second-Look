import { meta as domainAge } from "./domainAge";
import { meta as linkFollower } from "./linkFollower";
import { meta as lookalikeDomain } from "./lookalikeDomain";
import { meta as officialSite } from "./officialSite";
import { meta as phoneNumber } from "./phoneNumber";
import { meta as safeBrowsing } from "./safeBrowsing";
import { meta as ussdCode } from "./ussdCode";
import { meta as warningPatterns } from "./warningPatterns";

/** Every verification tool's description. Server-only (imports the tools). */
export const TOOL_METAS = [linkFollower, domainAge, safeBrowsing, officialSite, lookalikeDomain, phoneNumber, ussdCode, warningPatterns] as const;
