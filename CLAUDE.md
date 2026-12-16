# Second Look: standing rules

Solo entry for Zura Hack: Beta Edition (AI & agents track). Deadline **Sun 20 Dec 2026, 11:59 pm WAT**.
All code is written during the hackathon (started 7 Dec 2026). $0 budget: free tiers only.

@AGENTS.md

## Product

People paste a suspicious message (SMS, email, WhatsApp, DM) or upload a screenshot. An AI agent
extracts the message's claims, verifies them with tools, and returns a verdict
(Likely scam / Suspicious / Can't confirm from the message / Checks incomplete / No scam signs found),
evidence cards the user can verify, and what to do now.
Global: any country, any brand.

## Stack

Next.js 16 (App Router, Turbopack, Cache Components) + TypeScript + Tailwind v4, one project, deployed
on Vercel Hobby. API routes do all server work. Gemini via `@google/genai`, model ID from
`GEMINI_MODEL` (from Phase 1). Vitest (node environment). Fonts via `next/font/google`.
Icons: `lucide-react` only. Product name and tagline live only in `lib/brand.ts`.

Commands: `npm run dev` · `npm test` · `npm run typecheck` · `npm run lint` · `npm run build`
Live (opt-in, uses the daily Gemini quota, never part of `npm test`): `npm run eval:extract` ·
`npm run eval:agent` (~40 requests, also refreshes the chip cache) · `npm run cache:examples` ·
`npm run models` · `npm run bot:dev` (Telegram dev bot, long polling). Live, network but no
Gemini: `npm run eval:tools` · `npm run snapshot:demo` · `npm run telegram:set-webhook -- <url>`
(production bot only). Assets: `node scripts/render-assets.mjs` with `npm run dev` running. On Windows, run Vitest from PowerShell: under Git Bash it fails with
"Cannot read properties of undefined (reading 'config')".

## Non-negotiable rules

a) **Never load, render or execute a suspicious page.** Link following = manual redirects only
   (`redirect: "manual"`, max 5 hops, 4 s timeout per hop), read headers only, never the body.
b) **Official websites/contacts come ONLY from `data/official-sites.json` or Wikidata (P856)**, never
   from web search results. Unconfirmed = say so; never guess.
c) **Never output "safe" or "definitely real".** The UI always says protection isn't perfect.
d) **Messages are processed in memory; never stored or logged.** No `console.log` of message text,
   images or model prompts/responses containing them. No analytics on message content.
e) **API keys server-side only.** Never `NEXT_PUBLIC_` a key; never send one to the client.
f) **Every tool returns** `{ name, kind: "fact"|"pattern", status: "red"|"amber"|"green"|"unknown",
   finding, evidence, source }` (`lib/tools/types.ts`), built with `toolResult()`, with unit tests.
   "fact" = checked against an outside source; "pattern" = inferred from wording. The UI always
   labels which: VERIFIED FACT / WARNING PATTERN; a neutral (unknown) row is CHECKED (or
   COULDN'T CHECK), never VERIFIED FACT: `evidenceLabel()` in `lib/tools/types.ts`.
g) **Never invent evidence.** Demo/test links are real reported phishing URLs from public feeds
   (OpenPhish, phishunt, URLhaus), logged DEFANGED (`hxxps`, `[.]`) in `data/demo/links.json` with
   feed and date and refanged only in memory, or obviously fake domains expected to return "doesn't
   exist" (itself a red result; prefer reserved `.example`). Never commit a clickable phishing URL or
   put one in a README. Never open these links. Highlights must be exact substrings of the message.
h) **Replies (summary, what to do) match the message's language and register**, including Nigerian
   Pidgin (`pcm`). Evidence lines stay plain English.
i) **The design system below is mandatory.** No off-system colours, fonts or radii. Tailwind's
   default palette/fonts/radii/shadows are reset in `app/globals.css`, so they don't exist.
j) **Keep dev-server RAM low** (machine has ~8 GB). No heavy dependencies without asking.

## Reading messages (Phase 1)

- **Messages are hostile input.** Rules live only in the system instruction (`lib/extract/prompt.ts`);
  the message is fenced with a fresh random nonce; the model gets no tools and must answer in the
  zod schema. Nothing in a message may change instructions, tools or output format. Keep the
  injection tests in `tests/extract/extract.test.ts` passing.
- Regex finds (`lib/extract/regex.ts`) are never dropped; the model can't add links, numbers or
  quotes that aren't in the text (`lib/extract/merge.ts`).
- Gemini 3+: no temperature/top_p/top_k, no prefilled model turns; `store: false`. Models come from
  `GEMINI_MODEL` / `GEMINI_FALLBACK_MODEL` / `GEMINI_FALLBACK_MODEL_2` only. Chain: a 503 on the main
  gets one retry after ~800 ms; 429 skips straight on; then fallback, then fallback 2; whole chain
  ~12 s, then regex-only `aiStatus: "busy"`. A DAILY-quota 429 marks that model spent until Pacific
  midnight (skipped without a request); when every model is spent: `aiStatus: "limit"` /
  `quickReason: "limit"`, the no-AI quick check, labelled. The planning call uses
  `thinking_level: "minimal"` and declares only tools that could add something (`planTools()`).
- Unit tests mock Gemini; no network in `npm test`. Bump `PROMPT_VERSION` (extraction) or
  `AGENT_PROMPT_VERSION` (`lib/agent/prompt.ts`) when a prompt or schema changes, then rerun
  `npm run cache:examples` (stored chip results are keyed on both).

## Verification tools (Phase 2)

- One file per tool in `lib/tools/`, each returning `ToolResult[]` rows via `row()` (`deps.ts`).
  `checks.ts` runs them in parallel on the extracted claims within a ~6 s budget.
- **All outbound requests go through `lib/net/http.ts`**: http(s) only, public IPs only (checked
  on the URL and again on every DNS answer, every hop), hard timeout, size cap, fixed user agent,
  no cookies, no redirects followed implicitly. Link following reads headers only.
- Failure or timeout = `status: "unknown"` with an honest line, never red, never a crash.
- `unknown` also means "no signal either way" (a Safe Browsing no-match, a USSD service code, a
  valid phone type, a domain that imitates no brand, a domain over 180 days old, no redirect).
  **Green means ONE thing: a match with the claimed brand's official website.** A check that
  couldn't run sets `unavailable: true` (always with `unknown`).
- Inferences (a bank giving a mobile number, a URL shortener) are `kind: "pattern"`, never facts.
- `npm test` sets `SECOND_LOOK_OFFLINE=1`: default tool deps make no network calls.
- Client components may import `lib/tools/types.ts` and `lib/tools/attribution.ts` only; the tool
  files are server-only (node modules, libphonenumber max metadata).

## Agent and verdict (Phase 3)

- **The agent picks checks; code decides the verdict; the AI only explains it.** The verdict label
  always comes from `decideVerdict()` (`lib/verdict`, pure, exhaustively tested). Never let a model
  output change it.
- Likely scam needs ≥1 red FACT; a red pattern alone is at most Suspicious. An investment or
  earnings pitch with a lure (too good to be true, guaranteed returns, someone else's payout as
  proof) is Suspicious at least. money_received is only money sent TO THE READER. Rules and their order are
  documented in `lib/verdict/index.ts` and docs/DECISIONS.md.
- Agent (`lib/agent`): Gemini function calling over `AGENT_TOOLS`. Every call is resolved against
  targets from the message (or a followed redirect) by `resolveCall()`; anything else is refused.
  Guardrails (`guardrails.ts`) always run and can't be skipped. Caps: 2 tool rounds, 12 tool calls.
- Tool results and the message are fenced DATA in every agent prompt (nonce), same as extraction.
- Model-written text (explanation, steps, agent reasons) passes `isUnsafeText()` and
  `contradictsVerdict()` (`lib/agent/safety.ts`) or is replaced by the server's own wording
  (`lib/verdict/text.ts`, English + Pidgin). Bullets need valid `evidenceRefs`.
- Every failure degrades: planning busy → "Quick check" (guardrails + fixed checks, template text);
  explanation fails → template. The user always gets a verdict backed by evidence.
- Budgets: extraction ~12 s, planning ~8 s, tools ~6 s per round, explanation ~8 s, whole check ~30 s
  (`BUDGETS` in `lib/agent/index.ts`); the route's `maxDuration` is 60.
- `/api/check` streams NDJSON `CheckEvent`s (`lib/check/types.ts`); the page reduces them with
  `lib/check/view.ts` (client-safe). Example chips replay stored full results.

## Telegram bot and limits (Phase 4)

- One handler (`lib/telegram/handler.ts`) for the webhook (`app/api/telegram`, 401 without the
  `X-Telegram-Bot-Api-Secret-Token` secret, 200 at once, work in `after()`) and `bot:dev` (long
  polling, dev bot only). Private chats only. Plain fetch client (`lib/telegram/api.ts`).
- Bot output (`lib/telegram/format.ts`): HTML-escape everything dynamic, defang every domain/link,
  link previews off, ≤4096 chars (trim the expandable blockquote first), no emoji, footer "No
  checker catches every scam." Nothing stored: full evidence travels in the expandable blockquote.
  Never log update content (ids and kinds only).
- Links shown anywhere (evidence, trace, explanation, steps, bot) drop tracking/referral parameters
  (`?c=`, `utm_*`, `ref=`...): `displayUrl()` / `scrubLinks()` (`lib/net/url.ts`); every event
  leaves `runCheck` through `scrubEvent()` (`lib/agent/scrub.ts`). Never the message text itself.
- The official-site lookup runs only for a named brand (`isBrandName()`), never a short code or a
  number. `telegram:set-webhook` reads only the one-time `TELEGRAM_LIVE_BOT_TOKEN` (never a file).
- Per-person limit (`lib/rate-limit.ts`, 6 per 10 min): web by IP, Telegram by user id; keys
  hashed, in memory. Stored example chips don't count. Friendly 429, never a raw error.
- Docs and BotFather texts: `docs/telegram.md`. Dev-only asset pages: `app/brand-assets/*` (404 in
  production).

## Product pages and the signature moment (Phase 4.5)

- **"The second look"** (a check streaming in) is derived only from streamed events
  (`lib/check/choreo.ts`): the message is the stage (one scan-line sweep while it's read), a phrase
  lights when an evidence row about it arrives, checks go pending -> running -> result icon, the
  verdict lands last (`animate-stamp`). Nothing ever waits for an animation. Reduced motion: no
  sweep, no scale, no pulse, fades only (`app/globals.css`, tested). Stored examples replay the
  same events in ~3 s (`replaySchedule()`).
- Built-in examples = chips + the scam guide's (`chip` / `guide` in `data/test-messages.json`), all
  stored in `data/examples-cache.json`; `/?example=<id>` loads one. Rerun `npm run cache:examples`
  after a prompt bump.
- The headline names the scam type when known (`scamType()` / `namedScamType()`, `lib/verdict`);
  never for "No scam signs found". The type never changes the verdict.
- **Share image ("Warn someone")**: drawn in the browser from `shareCardContent()` only: verdict,
  scam type, fixed plain-words flag, the link's domain defanged, the site. Never message text, a
  quote, a name, a number or an evidence line. Nothing uploaded.
- Content lives in `lib/content/` (scams, FAQ + FAQPage data, checks). Every claim on a page must
  match what the app does. The stats strip comes only from `data/demo/snapshot.json`.
- The home page's sample data is the real DHL stored example (`SAMPLE_EXAMPLE_ID`), shown through
  `storedExampleDefanged()` (reported phishing hosts defanged, official sites readable). No
  `.example` domain anywhere a visitor sees, except the labelled `/styleguide` specimens.
- A chip loads its text into the box AND runs it. `CACHE_ONLY=<id> npm run cache:examples` reruns
  one example and keeps the rest (and their dates).
- Page fade only on client navigations (`PageFade`): the first paint never waits for a fade.

## Design system: "forensic night"

Dark, restrained, high-end. **Colour only on evidence.** Reference: `/styleguide`.
Source of truth: `app/globals.css` (`@theme`). `lib/design-tokens.ts` mirrors it; a test checks they match.

- **Colours** (Tailwind names): `bg` #0B0C0E · `surface` #111316 · `surface-2` #14171A · `raised` #171A1E ·
  `hairline` #1F2226 · `border` #23262B · `border-strong` #2C3035 · `text` #ECEBE6 · `text-2` #D9D8D3 ·
  `muted` #A3A5A8 · `subtle` #8C8F93 · `faint` #6F7276 (decorative only, fails AA for small text) ·
  `red` #FF5A3C (`red-text` #FF7A60 for text) · `amber` #F2B544 · `green` #4CC38A ·
  tints `{red,amber,green}-tint` (12% alpha) and `-edge` (40% alpha border).
- **Buttons**: primary = `bg-text text-bg`; secondary = transparent + `border-border`. Use `<Button>`.
- **Type**: Geist for UI (headings 600; display `text-display`, −0.045em, line-height 1).
  Instrument Serif italic (`font-serif`) for ONE accent phrase per heading, max.
  Geist Mono for evidence values, labels, eyebrows (`text-label`: 12px, uppercase, 0.09em).
  Body ≥16px; hero sub 18–20px.
- **Radii**: `rounded-control` 12 · `rounded-button` 14 / `-button-lg` 16 · `rounded-card` 20 /
  `-card-lg` 22 · `rounded-panel` 30 · `rounded-full` pills.
- **Depth**: 1px hairline borders; hero panels `shadow-hero` (0 30px 80px rgba(0,0,0,.45)).
- **Motion**: 150–300ms, `ease-out-soft`; `animate-rise`; evidence staggers 80ms apart;
  `shimmer` skeletons, never spinners; all motion off under `prefers-reduced-motion`.
- **Never**: emoji, gradient washes, default fonts, left-border accent cards.
- **Accessibility**: WCAG AA contrast, visible focus rings, touch targets ≥44px, real
  `<button>`/`<label>`, `aria-label` on icon-only buttons, `lang` on model-written text.

## Layout

- `app/`: pages (`/`, `/how-it-works`, `/scams`, `/faq`, `/privacy`, `/about`, `/styleguide`, 404,
  error), metadata images/manifest/robots/sitemap, API routes (`/api/health`, `/api/check`,
  `/api/telegram`)
- `components/ui/`: design-system components; `components/checker/`: paste form + results +
  share image; `components/site/`: header, nav, footer, FAQ, scam guide; `components/site/home/`:
  landing sections
- `lib/extract/`: message reading (regex pre-pass, Gemini, merge); `lib/usage.ts`: request counter
- `lib/tools/`: one file per tool + shared type + `checks.ts`; `lib/agent/`: the agent loop;
  `lib/verdict/`: verdict rules + the server's own wording
- `lib/net/`: guarded HTTP, DNS, domain parsing; `lib/official/`: official-site registry + Wikidata;
  `lib/demo/`: defanged demo links and snapshot
- `lib/check/`: request validation, response types, choreography, examples + cache, web rate
  limiter, styleguide specimen; `lib/content/`: scams, FAQ, checks; `lib/share/`: share image
  content; `lib/telegram/`: the bot; `lib/site.ts`: site URLs, repo, bot username
- `scripts/*.live.ts`: opt-in live scripts (`vitest.live.config.mts`); `scripts/bot-dev*`,
  `telegram-set-webhook.mjs`, `render-assets.mjs`
- `data/official-sites.json`: curated official sites (schema in `data/README.md`); `data/demo/`
- `tests/`: Vitest; `docs/DECISIONS.md`: decisions log
