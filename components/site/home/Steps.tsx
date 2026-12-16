import { ArrowDownRight } from "lucide-react";
import { ClaimsPanel } from "@/components/checker/ClaimsPanel";
import { CheckList } from "@/components/checker/CheckList";
import { Card, EvidenceRow, VerdictBanner } from "@/components/ui";
import type { CachedResult } from "@/lib/check/example-cache";
import { Section, SectionHead } from "../Section";
import { StepTabs, type StepTab } from "./StepTabs";

/** Step 05's panel: the explanation as the result page shows it, each point tied to its evidence. */
function ExplanationPanel({ result }: { result: CachedResult }) {
  const byId = new Map(result.evidence.map((e) => [e.id, e]));
  return (
    <Card className="p-5 sm:p-7">
      <p className="font-mono text-label uppercase text-subtle">Explanation · written by the AI, checked by code</p>
      <p lang={result.explanation.lang} className="mt-4 text-lg leading-relaxed text-text">
        {result.explanation.headline}
      </p>
      <ul lang={result.explanation.lang} className="mt-5 space-y-2">
        {result.explanation.bullets.map((b) => (
          <li key={b.text} className="flex items-start gap-3 rounded-card border border-hairline bg-surface-2 px-4 py-3.5 sm:px-5">
            <span className="flex-1 text-base leading-snug text-text-2">{b.text}</span>
            <span className="mt-0.5 inline-flex shrink-0 items-center gap-1 font-mono text-[0.75rem] uppercase tracking-label text-subtle">
              {b.evidenceRefs.map((r) => byId.get(r)?.name ?? r).slice(0, 1)}
              <ArrowDownRight aria-hidden className="size-3.5" />
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-5 text-[0.9375rem] text-muted">
        A point without valid evidence is dropped. Wording that softens the verdict, or calls anything safe, is replaced by our own.
      </p>
    </Card>
  );
}

/**
 * "How it works": five numbered steps whose panels are the real result components, rendered
 * with a stored example's real data (sample). Rendered on the server; the tabs only switch.
 */
export function Steps({ sample }: { sample: CachedResult | null }) {
  if (!sample) return null;
  const shown = sample.evidence.filter((e) => e.status !== "unknown").slice(0, 3);
  const steps: StepTab[] = [
    {
      id: "read",
      label: "Read",
      title: "What it claims",
      body: "The AI reads who the message says it's from, what it wants, and every link, number and code. Screenshots too.",
      panel: <ClaimsPanel claims={sample.claims} aiOk />,
    },
    {
      id: "plan",
      label: "Plan",
      title: "The agent picks checks",
      body: "An agent chooses what to verify and says why, on top of checks that always run. It can only check what's in the message.",
      panel: (
        <Card className="p-5 sm:p-7">
          <p className="font-mono text-label uppercase text-subtle">The agent&apos;s plan · {sample.trace.length} checks</p>
          <div className="mt-4">
            <CheckList entries={sample.trace} doneIds={[]} evidence={sample.evidence} compact />
          </div>
        </Card>
      ),
    },
    {
      id: "check",
      label: "Check",
      title: "Evidence from real sources",
      body: "Links are followed by their headers only, never opened. Each finding is labelled: verified fact or warning pattern.",
      panel: (
        <ol className="space-y-3">
          {shown.map((r) => (
            <li key={r.id}>
              <EvidenceRow result={r} />
            </li>
          ))}
        </ol>
      ),
    },
    {
      id: "decide",
      label: "Decide",
      title: "Rules give the verdict",
      body: "Fixed rules decide from the evidence. Likely scam needs a verified fact; the AI can't change the verdict.",
      panel: (
        <VerdictBanner
          still
          verdict={sample.verdict}
          headline={sample.explanation.headline}
          whatToDo={sample.whatToDo}
          caution={sample.caution}
          lang={sample.explanation.lang}
          checkedAt={sample.checkedAt}
          className="shadow-none"
        />
      ),
    },
    {
      id: "explain",
      label: "Explain",
      title: "In your language",
      body: "The AI explains the verdict in the message's own language and tone, Nigerian Pidgin included, citing the evidence.",
      panel: <ExplanationPanel result={sample} />,
    },
  ];

  return (
    <Section id="how-it-works" labelledBy="how-heading">
      <SectionHead
        id="how-heading"
        eyebrow="How it works"
        dim="Then it decides by rules, not by the AI."
        lede="A stored example, step by step. These panels are the same components you see when you run a check."
      >
        It verifies first.
      </SectionHead>
      <StepTabs steps={steps} />
    </Section>
  );
}
