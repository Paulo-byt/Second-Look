import { OctagonAlert, SearchCheck, TriangleAlert } from "lucide-react";
import { VERDICT_LABEL, type Verdict } from "@/lib/check/types";
import type { ToolResult } from "@/lib/tools/types";
import { cx } from "@/lib/cx";
import { Eyebrow } from "./Eyebrow";
import { statusStyles } from "./status";

const config = {
  likely_scam: { status: "red", Icon: OctagonAlert },
  suspicious: { status: "amber", Icon: TriangleAlert },
  no_red_flags: { status: "green", Icon: SearchCheck },
} as const;

function plural(n: number, one: string, many: string) {
  return `${n} ${n === 1 ? one : many}`;
}

export function VerdictBanner({
  verdict,
  summary,
  evidence,
  className,
}: {
  verdict: Verdict;
  summary: string;
  evidence?: readonly ToolResult[];
  className?: string;
}) {
  const { status, Icon } = config[verdict];
  const s = statusStyles[status];
  const count = (st: ToolResult["status"]) => evidence?.filter((e) => e.status === st).length ?? 0;

  return (
    <section
      aria-label={`Verdict: ${VERDICT_LABEL[verdict]}`}
      className={cx("rounded-card-lg border p-5 sm:p-8", s.tint, className)}
    >
      <div className="flex flex-col gap-5 sm:flex-row sm:gap-6">
        <Icon aria-hidden className={cx("size-8 shrink-0 sm:mt-1", s.text)} strokeWidth={1.75} />
        <div className="min-w-0">
          <Eyebrow className="text-muted">Verdict</Eyebrow>
          <h2
            className={cx("mt-2 text-[2.5rem] font-semibold leading-none tracking-display sm:text-[3.25rem]", s.text)}
          >
            {VERDICT_LABEL[verdict]}
          </h2>
          <p className="mt-4 max-w-[60ch] text-lg leading-relaxed text-text-2">{summary}</p>
          {evidence && evidence.length > 0 && (
            <p className="mt-5 flex flex-wrap gap-x-4 gap-y-1 font-mono text-label uppercase text-muted">
              <span>{plural(evidence.length, "check", "checks")}</span>
              {count("red") > 0 && <span className="text-red-text">{plural(count("red"), "red flag", "red flags")}</span>}
              {count("amber") > 0 && <span className="text-amber">{plural(count("amber"), "warning", "warnings")}</span>}
              {count("unknown") > 0 && <span>{count("unknown")} unconfirmed</span>}
            </p>
          )}
          {verdict === "no_red_flags" && (
            <p className="mt-4 text-base text-text-2">
              No red flags isn&apos;t a guarantee. If anything feels off, contact them through a channel you already trust.
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
