"use client";

import { useState } from "react";
import { splitOfficialDomains } from "@/lib/check/official-list";

/**
 * The mono evidence value of a row. An official-website list shows the primary domain, then
 * "and N more", which expands on tap.
 */
export function EvidenceValue({ name, evidence }: { name: string; evidence: string }) {
  const [open, setOpen] = useState(false);
  const split = splitOfficialDomains(name, evidence);
  if (!split) return <>{evidence}</>;
  const [first, ...rest] = split.domains;
  return (
    <>
      {split.prefix}
      {split.label}
      {open ? split.domains.join(", ") : first}
      {!open && (
        <>
          {" "}
          <button
            type="button"
            onClick={() => setOpen(true)}
            aria-label={`Show ${rest.length} more official domain${rest.length === 1 ? "" : "s"}`}
            className="-my-3 inline-flex min-h-11 items-center rounded-control px-1 font-mono text-detail text-muted underline decoration-border-strong underline-offset-4 hover:text-text"
          >
            and {rest.length} more
          </button>
        </>
      )}
    </>
  );
}
