"use client";

import { ArrowRight, CircleAlert, ImagePlus, RotateCcw, X } from "lucide-react";
import { useEffect, useId, useRef, useState, type ClipboardEvent, type FormEvent, type ReactNode } from "react";
import { CHIP_EXAMPLES, exampleFromSearch } from "@/lib/check/examples";
import { MAX_ORIGINAL_IMAGE_BYTES, MAX_TEXT_CHARS } from "@/lib/check/limits";
import type { CheckError, CheckEvent } from "@/lib/check/types";
import { applyEvent, EMPTY_VIEW, parseLines, type CheckView } from "@/lib/check/view";
import { ImagePrepError, prepareScreenshot } from "@/lib/image/downscale";
import { brand } from "@/lib/brand";
import { FOCUS_CHECKER_EVENT } from "@/lib/site";
import { Button, Card, Chip, Eyebrow } from "@/components/ui";
import dynamic from "next/dynamic";

/**
 * The result view only appears after a check starts, so its code stays out of the first load
 * (less JavaScript to run before the page is usable) and is fetched when the browser is idle.
 */
const loadResultView = () => import("./ResultView").then((m) => m.ResultView);
const ResultView = dynamic(loadResultView);

type State =
  | { phase: "idle" }
  | { phase: "streaming"; view: CheckView; slow: boolean }
  | { phase: "error"; error: string }
  /** Too many live checks from this person: stored examples still work. */
  | { phase: "limited"; error: string };

/** After this, tell the user the AI is slow rather than leave them guessing. */
const SLOW_AFTER_MS = 6000;
const FAILED = "Something went wrong. Please try again.";

function formatBytes(n: number) {
  return n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`;
}

export function Checker() {
  const [text, setText] = useState("");
  const [image, setImage] = useState<File | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [state, setState] = useState<State>({ phase: "idle" });
  /** What the running check was given: the stage while the message is read. */
  const [submitted, setSubmitted] = useState<{ text: string; image: boolean } | undefined>(undefined);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const resultsRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const ids = { label: useId(), hint: useId(), error: useId() };

  useEffect(() => () => abortRef.current?.abort(), []);

  // The nav's "Check a message" (and /#check links) scroll here and put the cursor in the box.
  useEffect(() => {
    const focusBox = () => {
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      formRef.current?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "center" });
      textareaRef.current?.focus({ preventScroll: true });
    };
    if (window.location.hash === "#check") focusBox();
    window.addEventListener(FOCUS_CHECKER_EVENT, focusBox);
    return () => window.removeEventListener(FOCUS_CHECKER_EVENT, focusBox);
  }, []);

  // /?example=<id> (the scam guide's "Try this example"): load that built-in example and run
  // it. Its stored result replays, so it doesn't use the AI or count towards the limit.
  useEffect(() => {
    const ex = exampleFromSearch(window.location.search);
    if (!ex) return;
    const t = setTimeout(() => {
      setText(ex.text);
      void check(ex.text, null);
    }, 0);
    return () => clearTimeout(t);
  }, []);

  // Fetch the result view's code once the page is idle, so the first check doesn't wait for it.
  useEffect(() => {
    const idle = window.requestIdleCallback ?? ((cb: () => void) => window.setTimeout(cb, 1500));
    idle(() => void loadResultView());
  }, []);

  // A check started: bring its status card up to just under the sticky nav, and move focus to
  // the result (which also closes a phone's keyboard, so the scroll isn't cut short by a resize).
  const [run, setRun] = useState(0);
  useEffect(() => {
    if (!run) return;
    const el = resultsRef.current;
    if (el) {
      el.focus({ preventScroll: true });
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const nav = document.querySelector<HTMLElement>("[data-site-nav]");
      const top = el.getBoundingClientRect().top + window.scrollY - (nav?.offsetHeight ?? 64) - 16;
      window.scrollTo({ top: Math.max(0, top), behavior: reduce ? "auto" : "smooth" });
    }
    const t = setTimeout(() => setState((s) => (s.phase === "streaming" && !s.view.message ? { ...s, slow: true } : s)), SLOW_AFTER_MS);
    return () => clearTimeout(t);
  }, [run]);

  async function pickImage(file: File | undefined) {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setFieldError("That isn't an image. Add a screenshot (PNG, JPEG or WebP), or paste the text.");
      return;
    }
    if (file.size > MAX_ORIGINAL_IMAGE_BYTES) {
      setFieldError(`That image is ${formatBytes(file.size)}. Try a screenshot under 25 MB, or paste the text.`);
      return;
    }
    setFieldError(null);
    setPreparing(true);
    try {
      // Shrink in the browser: longest side 2000px, ~85% WebP/JPEG, aiming under 1.5 MB.
      setImage(await prepareScreenshot(file));
    } catch (err) {
      setImage(null);
      setFieldError(err instanceof ImagePrepError ? err.message : "Couldn't read that image. Try another, or paste the text.");
    } finally {
      setPreparing(false);
    }
  }

  function onPaste(e: ClipboardEvent<HTMLTextAreaElement>) {
    const file = Array.from(e.clipboardData.files).find((f) => f.type.startsWith("image/"));
    if (file) {
      e.preventDefault();
      void pickImage(file);
    }
  }

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (preparing) return;
    const message = text.trim();
    if (!message && !image) {
      setFieldError("Paste a message or add a screenshot first.");
      textareaRef.current?.focus();
      return;
    }
    setFieldError(null);
    void check(message, image);
  }

  /**
   * Example chips: one tap loads the example into the box (so you see what was checked) and runs
   * it. Its stored result replays, so it doesn't use the AI or count towards the limit.
   */
  function pickExample(exampleText: string) {
    setText(exampleText);
    setImage(null);
    setFieldError(null);
    void check(exampleText, null);
  }

  /** "Check another message": clear the box and the result, back to an empty checker. */
  function checkAnother() {
    abortRef.current?.abort();
    setState({ phase: "idle" });
    setSubmitted(undefined);
    setText("");
    setImage(null);
    setFieldError(null);
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    formRef.current?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "center" });
    textareaRef.current?.focus({ preventScroll: true });
  }

  async function check(message: string, image: File | null) {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setState({ phase: "streaming", view: EMPTY_VIEW, slow: false });
    setSubmitted({ text: message, image: !!image });
    setRun((n) => n + 1);

    let body: BodyInit;
    let headers: HeadersInit | undefined;
    if (image) {
      const form = new FormData();
      if (message) form.set("text", message);
      form.set("image", image);
      body = form;
    } else {
      body = JSON.stringify({ text: message });
      headers = { "Content-Type": "application/json" };
    }

    // The checker streams NDJSON events: each one updates the view as it lands.
    let view = EMPTY_VIEW;
    const apply = (event: CheckEvent) => {
      if (event.type === "error") {
        setState({ phase: "error", error: event.error || FAILED });
        return false;
      }
      view = applyEvent(view, event);
      setState((s) => (s.phase === "streaming" ? { ...s, view } : s));
      return true;
    };
    try {
      const res = await fetch("/api/check", { method: "POST", body, headers, signal: controller.signal });
      if (!res.ok || !res.body) {
        const data = (await res.json().catch(() => ({}))) as CheckError;
        setState({ phase: data.code === "rate_limited" ? "limited" : "error", error: data.error || FAILED });
        return;
      }
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
      let buffer = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        const { events, rest } = parseLines(buffer + value);
        buffer = rest;
        for (const event of events) if (!apply(event)) return;
      }
      for (const event of parseLines(buffer + "\n").events) if (!apply(event)) return;
      if (!view.complete) setState({ phase: "error", error: "The check stopped before it finished. Please try again." });
    } catch (err) {
      if ((err as Error).name === "AbortError") return;
      setState({ phase: "error", error: "Couldn't reach the checker. Check your connection and try again." });
    }
  }

  const loading = state.phase === "streaming" && !state.view.complete;
  const describedBy = [ids.hint, fieldError ? ids.error : null].filter(Boolean).join(" ");

  return (
    <>
      <div id="check" className="mx-auto w-full max-w-[47rem] scroll-mt-28 px-5 sm:px-8">
        <form ref={formRef} onSubmit={onSubmit} noValidate aria-label="Check a message">
          <Card variant="panel" className="p-2.5">
            <div className="rounded-card border border-border bg-surface-2 transition-[border-color] duration-150 focus-within:border-border-strong focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-subtle">
              <label htmlFor={ids.label} className="block px-4 pt-4 font-mono text-label uppercase text-subtle sm:px-5 sm:pt-5">
                Paste the suspicious message
              </label>
              <textarea
                id={ids.label}
                ref={textareaRef}
                value={text}
                onChange={(e) => setText(e.target.value)}
                onPaste={onPaste}
                maxLength={MAX_TEXT_CHARS}
                rows={5}
                spellCheck={false}
                aria-describedby={describedBy}
                aria-invalid={fieldError ? true : undefined}
                placeholder="e.g. “Your parcel is on hold. Pay the $1.99 fee within 24 hours…”"
                className="block max-h-[22rem] min-h-36 w-full resize-none bg-transparent px-4 pt-2.5 pb-3 text-base leading-relaxed text-text outline-none field-sizing-content sm:min-h-40 sm:px-5"
              />
              <div id={ids.hint} className="flex items-center justify-between gap-3 px-4 pb-3.5 sm:px-5">
                <p className="hidden items-center gap-1.5 font-mono text-[0.75rem] text-subtle sm:pointer-fine:flex">
                  <kbd className="rounded-full border border-border bg-surface px-2 py-0.5 font-mono text-[0.6875rem] text-muted">
                    Ctrl
                  </kbd>
                  <kbd className="rounded-full border border-border bg-surface px-2 py-0.5 font-mono text-[0.6875rem] text-muted">
                    V
                  </kbd>
                  <span className="ml-1">to paste text or a screenshot</span>
                </p>
                {/* Touch devices have no Ctrl V: say what to do instead. */}
                <p className="font-mono text-[0.75rem] text-subtle sm:pointer-fine:hidden">Text or a screenshot</p>
                <p className="shrink-0 whitespace-nowrap font-mono text-[0.75rem] tabular-nums text-subtle">
                  <span className="sr-only">Characters used: </span>
                  {text.length.toLocaleString("en")}
                  <span aria-hidden> / </span>
                  <span className="sr-only"> of </span>
                  {MAX_TEXT_CHARS.toLocaleString("en")}
                </p>
              </div>
            </div>
  
            {fieldError && (
              <p id={ids.error} role="alert" className="flex items-center gap-2 px-3 pt-3 text-base text-text-2">
                <CircleAlert aria-hidden className="size-4 shrink-0 text-muted" />
                {fieldError}
              </p>
            )}
  
            <div className="flex items-center gap-2.5 p-1.5 pt-2.5 sm:gap-3">
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                hidden
                onChange={(e) => {
                  pickImage(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
              {preparing ? (
              <div
                role="status"
                className="shimmer flex min-h-11 items-center gap-2 rounded-button border border-border px-3.5 text-[0.9375rem] text-muted"
              >
                <ImagePlus aria-hidden className="size-4" />
                Preparing screenshot…
              </div>
            ) : image ? (
                <div className="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-button border border-border bg-surface-2 pl-3.5 sm:flex-none">
                  <ImagePlus aria-hidden className="size-4 shrink-0 text-muted" />
                  <span className="min-w-0 truncate text-[0.9375rem] text-text-2">{image.name}</span>
                  <span className="shrink-0 font-mono text-[0.75rem] text-subtle">{formatBytes(image.size)}</span>
                  <button
                    type="button"
                    onClick={() => setImage(null)}
                    aria-label="Remove screenshot"
                    className="ml-auto inline-flex size-11 shrink-0 items-center justify-center rounded-button text-muted hover:text-text"
                  >
                    <X aria-hidden className="size-4" />
                  </button>
                </div>
              ) : (
                <Button variant="secondary" onClick={() => fileRef.current?.click()}>
                  <ImagePlus aria-hidden className="size-4.5" />
                  <span>
                    <span className="sm:hidden">Screenshot</span>
                    <span className="hidden sm:inline">Add screenshot</span>
                  </span>
                </Button>
              )}
              <Button type="submit" size="lg" disabled={loading || preparing} className="ml-auto min-w-36 flex-1 sm:flex-none">
                {loading ? "Checking…" : "Check it"}
                <ArrowRight aria-hidden className="size-4.5" />
              </Button>
            </div>
          </Card>
        </form>

        <p className="mt-4 px-2 text-center text-base text-muted text-balance">
          We don&apos;t store your message. No checker is perfect, so we show the evidence for you to verify.
        </p>

      </div>

      <div className="mx-auto w-full max-w-[60rem] px-5 sm:px-8">
        <div className="mt-10 text-center text-balance">
          <Eyebrow>Try an example</Eyebrow>
          <div className="mx-auto mt-4 grid max-w-[30rem] grid-cols-2 gap-2.5 sm:flex sm:max-w-none sm:flex-wrap sm:justify-center">
            {CHIP_EXAMPLES.map((ex) => (
              <Chip key={ex.label} onClick={() => pickExample(ex.text)} className="justify-center px-3! py-2 text-center leading-snug whitespace-normal! sm:px-4!">
                {ex.label}
              </Chip>
            ))}
          </div>
        </div>
      </div>

      <div className="mx-auto w-full max-w-page px-5 sm:px-8">
        <p role="status" className="sr-only">
          {loading && "Checking the message."}
          {state.phase === "streaming" && state.view.verdict && `Verdict: ${state.view.verdict.verdict.replace(/_/g, " ")}.`}
          {state.phase === "streaming" && state.view.complete && " Results below."}
          {(state.phase === "error" || state.phase === "limited") && state.error}
        </p>
        {state.phase !== "idle" && (
          <div ref={resultsRef} tabIndex={-1} aria-label="Result" aria-busy={loading} className="mt-16 outline-none sm:mt-20">
            {state.phase === "error" && (
              <StateNotice eyebrow="Check stopped" title="That check didn't finish" body={state.error}>
                <Button variant="secondary" onClick={() => formRef.current?.requestSubmit()}>
                  <RotateCcw aria-hidden className="size-4.5" />
                  Try again
                </Button>
              </StateNotice>
            )}
            {state.phase === "limited" && (
              <StateNotice
                eyebrow="Limit reached"
                title="Take a short break"
                body={`${state.error} The AI behind ${brand.name} runs on a free allowance everyone shares, so each person gets a few live checks at a time.`}
              >
                <p className="w-full text-base text-text-2">Meanwhile, these stored examples don&apos;t count towards the limit:</p>
                <div className="flex flex-wrap gap-2.5">
                  {CHIP_EXAMPLES.map((ex) => (
                    <Chip key={ex.label} onClick={() => pickExample(ex.text)}>
                      {ex.label}
                    </Chip>
                  ))}
                </div>
              </StateNotice>
            )}
            {state.phase === "streaming" && <ResultView key={run} view={state.view} slow={state.slow} pending={submitted} onAnother={checkAnother} />}
          </div>
        )}
      </div>
    </>
  );
}

/** A designed stop state (error, limit): what happened, in plain words, and what to do next. */
function StateNotice({ eyebrow, title, body, children }: { eyebrow: string; title: string; body: string; children?: ReactNode }) {
  return (
    <Card as="section" variant="panel" aria-labelledby="state-title" className="animate-rise p-5 sm:p-8">
      <div className="flex flex-col gap-5 sm:flex-row sm:gap-6">
        <CircleAlert aria-hidden className="size-8 shrink-0 text-muted sm:mt-1" strokeWidth={1.75} />
        <div className="min-w-0 flex-1">
          <Eyebrow className="text-muted">{eyebrow}</Eyebrow>
          <h2 id="state-title" className="mt-2 text-[1.75rem] font-semibold leading-tight tracking-heading text-balance sm:text-[2.25rem]">
            {title}
          </h2>
          <p className="mt-3 max-w-[62ch] text-base leading-relaxed text-text-2 sm:text-lg">{body}</p>
          {children && <div className="mt-6 flex flex-wrap items-center gap-3">{children}</div>}
        </div>
      </div>
    </Card>
  );
}
