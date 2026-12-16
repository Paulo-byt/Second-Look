/**
 * Splits an "Official website" evidence line into the part before the official domains and the
 * domains themselves, so the row can show the primary domain and fold the rest ("and 3 more").
 *   "dhl-parcel.example · official: dhl.com, dhl.de, dhl.co.uk" -> prefix "dhl-parcel.example · ", 3 domains
 *   "bet9ja.com, mybet9ja.com"                                       -> prefix "", 2 domains (pointer row)
 * Returns null when there's no list worth folding.
 */
export function splitOfficialDomains(name: string, evidence: string): { prefix: string; label: string; domains: string[] } | null {
  if (name !== "Official website") return null;
  const at = evidence.lastIndexOf("official: ");
  if (at >= 0) {
    const domains = evidence
      .slice(at + "official: ".length)
      .split(",")
      .map((d) => d.trim())
      .filter(Boolean);
    return domains.length > 1 ? { prefix: evidence.slice(0, at), label: "official: ", domains } : null;
  }
  if (/^[\p{L}\p{N}.-]+(, [\p{L}\p{N}.-]+)+$/u.test(evidence)) {
    return { prefix: "", label: "", domains: evidence.split(", ") };
  }
  return null;
}
