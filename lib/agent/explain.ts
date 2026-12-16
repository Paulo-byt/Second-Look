import type { EvidenceItem, Explanation, ExplanationBullet, Verdict } from "@/lib/check/types";
import { stepText } from "@/lib/check/view";
import { headlineText, templateLang, type ScamType } from "@/lib/verdict";
import type { AiExplanation } from "./prompt";
import { contradictsVerdict, isUnsafeText } from "./safety";

/**
 * Checks the model's explanation before anyone sees it:
 * - a bullet without valid evidence refs is dropped (nothing unsupported is shown);
 * - any text with a banned word ("safe", "legit", "guaranteed", Pidgin and other-language
 *   equivalents) or that contradicts the code's verdict rejects the whole explanation;
 * - "What to do" must keep the same number of steps, else the server's own wording is used.
 * Anything rejected falls back to the template. The verdict label always comes from code.
 */
export const MAX_BULLETS = 4;
const MAX_HEADLINE = 200;
const MAX_BULLET = 280;
const MAX_STEP = 280;

export type ExplainRejection = "unsafe_wording" | "contradicts_verdict" | "no_valid_bullets" | "empty_headline";

export interface ValidatedExplanation {
  ok: true;
  explanation: Explanation;
  whatToDo: string[] | null;
  caution: string | null;
  droppedBullets: number;
}

const clean = (s: string) => s.replace(/\s+/g, " ").trim();
const bad = (s: string, verdict: Verdict) => isUnsafeText(s) || contradictsVerdict(s, verdict);

export function validateExplanation(
  ai: AiExplanation,
  ctx: { verdict: Verdict; evidence: EvidenceItem[]; language: string; steps: number; hasCaution: boolean },
): ValidatedExplanation | { ok: false; reason: ExplainRejection } {
  const ids = new Set(ctx.evidence.map((e) => e.id));
  const headline = clean(ai.headline).slice(0, MAX_HEADLINE);
  if (!headline) return { ok: false, reason: "empty_headline" };
  if (isUnsafeText(headline)) return { ok: false, reason: "unsafe_wording" };
  if (contradictsVerdict(headline, ctx.verdict)) return { ok: false, reason: "contradicts_verdict" };

  let dropped = 0;
  const bullets: ExplanationBullet[] = [];
  for (const b of ai.bullets) {
    const text = clean(b.text).slice(0, MAX_BULLET);
    const refs = [...new Set(b.evidenceRefs.map((r) => r.trim()))].filter((r) => ids.has(r));
    if (!text || !refs.length) {
      dropped++;
      continue;
    }
    if (isUnsafeText(text)) return { ok: false, reason: "unsafe_wording" };
    if (contradictsVerdict(text, ctx.verdict)) return { ok: false, reason: "contradicts_verdict" };
    bullets.push({ text, evidenceRefs: refs });
  }
  // With nothing to cite (no links, numbers or warning signs), the headline stands alone.
  if (!bullets.length && ctx.evidence.length) return { ok: false, reason: "no_valid_bullets" };

  // What to do and the caution: used only if they keep the shape and pass the same checks.
  const steps = ai.whatToDo.map(clean).map(stepText).map((s) => s.slice(0, MAX_STEP));
  const whatToDo = steps.length === ctx.steps && steps.every((s) => s && !bad(s, ctx.verdict)) ? steps : null;
  const cautionText = ai.caution ? clean(ai.caution).slice(0, MAX_STEP) : "";
  const caution = ctx.hasCaution && cautionText && !bad(cautionText, ctx.verdict) ? cautionText : null;

  return {
    ok: true,
    explanation: { headline, bullets: bullets.slice(0, MAX_BULLETS), source: "ai", lang: ctx.language },
    whatToDo,
    caution,
    droppedBullets: dropped + Math.max(0, bullets.length - MAX_BULLETS),
  };
}

/**
 * The server's own explanation: the verdict headline plus the strongest evidence findings,
 * which are plain English (rule h: evidence lines stay English). Used when the AI is busy,
 * fails, or writes something we can't show.
 */
export function templateExplanation(verdict: Verdict, evidence: EvidenceItem[], language: string, type: ScamType | null = null): Explanation {
  const lang = templateLang(language);
  const strong = evidence.filter((e) => e.status === "red" || e.status === "amber" || e.status === "green");
  const picked = (strong.length ? strong : evidence.filter((e) => e.unavailable)).slice(0, 3);
  return {
    headline: headlineText(verdict, lang, type),
    bullets: picked.map((e) => ({ text: e.finding, evidenceRefs: [e.id] })),
    source: "template",
    // Bullets are evidence findings (English); the headline follows the template language.
    lang,
  };
}
