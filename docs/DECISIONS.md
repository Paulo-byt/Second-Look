# Decisions

Newest first. Each entry: what, why, and what would change it.

## 2026-12-16: Phase 4.6, review fixes

### Real links in the showcase, no reserved domains in front of visitors

The home steps, "Fact vs pattern" and the Telegram preview used the BVN example, whose link is a
reserved `.example` name; the bot preview even explained that it never resolves, which reads as a
fake demo. They now use the stored DHL example (mydhlapp[.]com: on Google Safe Browsing, not DHL's
official site, brand in the domain). Panels show it through `storedExampleDefanged()`: every
reported phishing host is defanged, official sites (dhl.com) stay readable; the bot preview goes
through the bot's own formatter, which defangs every domain.

For the "BVN suspended" chip we re-pulled phishunt (813 lines) and the OpenPhish community feed
(300 lines) on 2026-12-16, reading the lists only, and searched for Nigerian banks, BVN, NIN, NIMC
and CBN: no live link. So the chip is now the real PayPal example ("Account limited alert",
paypal-support-portal[.]com: three red facts, registered 18 days earlier), and the scam guide's
account-suspension entry uses it too; BVN/NIN stays in the guide's wording. `bvn-suspended` stays a
test message only. The only `.example` text a visitor can reach is on `/styleguide`, now labelled
as test data. A live BVN/NIN link in a feed would bring the chip back (defanged in
`data/demo/links.json`, snapshotted, `CACHE_ONLY=<id> npm run cache:examples`).

### Smaller fixes from the live review

- The nav keeps one height (64px) while scrolling; it used to shrink, which moved the whole page
  under it mid-scroll. Starting a check scrolls with `window.scrollTo` to put the status card 16px
  under the nav and moves focus to the result (this also closes a phone keyboard, which could cut a
  smooth scroll short). Measured in Chrome at 1440 and 375 (touch): card top at 81px in both.
- One tap on a chip loads the text into the box and runs it.
- The claims panel is sticky on desktop (`lg:sticky lg:top-20`) while the evidence scrolls.
- Stored-example pill: "Example · 16 Dec 2026" (screen readers hear "Stored example, checked
  on"), allowed to wrap.
- Amounts show once: the formatted form appears only when the raw text doesn't already state the
  number (`sameAmount()`): "₦850" alone, but "15k" still gets "NGN 15,000" beside it.
- Trust strip and footer credits keep each item whole on a line; centred short copy is balanced.
- Stats: one short source line instead of repeating the figures.
- Telegram preview capped at about 460px with a mask fade and "Full reply in Telegram"; the share
  image preview is 260px wide at its real 4:5 proportions; credits add Claude Code; every finished
  result ends with "Check another message".

## 2026-12-16: Phase 4.5, premium product pass

### The signature moment is derived from the stream, never timed

"The second look" (scan line, phrases lighting up, the checklist ticking, the verdict stamp) is
computed from the events already applied to the view (`lib/check/choreo.ts`), so it can only show
progress that really happened; CSS animates each change once. A phrase lights when a row whose
quotes overlap it arrives (the server's own linking rule); phrases no row is about light with the
verdict. The evidence list keeps one slot from its first row to the final sorted list, so rows
don't re-animate when the result lands. Stored examples replay the same events compressed to
~3 s on the server (`replaySchedule()`): the reading pause fits one 1.2 s scan sweep.
Reduced motion: the sweep is hidden, stamp/rise/tick become a 200 ms fade, the pulse is off.

### Eight stored examples

The scam guide needs a runnable example per scam, so four more test messages are stored
(`guide: true`), eight in all. Same rules as the chips: our own text, replayed, never counted
against the per-person limit. Regenerating them cost ~35 Gemini requests.

### Headlines name the scam type (agent-v4)

"Shows warning signs" told people nothing they couldn't see in the verdict label. `scamType()`
infers the kind of scam from the claims (and a red call-forwarding code), and for Likely scam /
Suspicious the headline names it ("This looks like a fake payout used to get you to deposit."),
in English and Pidgin, through the same wording checks. The explainer gets that headline to keep
the meaning of; the template uses it when the AI is unavailable. It never changes the verdict and is
never used for "No scam signs found".

### Share image from labels only

"Warn someone" draws a 1080×1350 image in the browser. Its content (`shareCardContent()`) is
chosen from fixed wording by the result's labels plus the link's domain, defanged; evidence
findings are never used because they can carry message values (domains, numbers). A test checks
every line of every stored example is fixed text, the domain or the site. Web Share on touch
devices; download + copy link elsewhere. Would change: a server-side image (we'd rather nothing
about a message left the browser).

### QR code without a client dependency

The Telegram section's QR code is drawn on the server from `uqr` (79 KB, no dependencies, MIT) as
one SVG path: no JavaScript reaches the browser. Light tile with dark modules so every phone camera
reads it.

### Page fade only after the first load

A first version faded every page in from opacity 0. In a background tab (and in Lighthouse) CSS
animations don't run, so nothing painted. The fade now applies only to client-side navigations.

### Measurements (production build, local)

Lighthouse desktop, home: Performance 98–100, Accessibility 100 after fixing two contrast hits
(the trust strip's label used `faint`; the decorative footer wordmark is now CSS content), Best
practices 100, SEO 100 (Lighthouse CLS 0–0.003; 0 on every page at 375 and 1440 in Chrome). No console
errors on any page. The "100/100 on
PageSpeed, mobile" line was not added: mobile wasn't re-verified at that level.

## 2026-12-16: Phase 4 fixes (from real Telegram testing)

### Labels: CHECKED for neutral rows

"VERIFIED FACT" on a grey row ("registered 8 months ago", "not on Safe Browsing's list") read as
if we had verified something reassuring. Now one function, `evidenceLabel()`, gives every surface
(web, bot, the explanation prompt) the same labels: VERIFIED FACT only for a fact that found
something (red, amber, green), WARNING PATTERN for patterns, CHECKED for a neutral row, and
COULDN'T CHECK for a check that couldn't run ("checked" would be untrue there). The web's count
line adds "n checked".

### Tracking parameters never shown

A referral code (`?c=…`) leaked into the bot's trace: `c` wasn't on the tracking list. The list
now covers short referral keys (`c`, `cid`, `ref_*`, invite and share ids), and `scrubLinks()`
cleans links inside any text. `runCheck` sends every event and the result through
`scrubEvent()` / `scrubResult()`, so the web, the bot and the stored chips get clean links; the
bot formatter scrubs again. The checks themselves still use the full link. The message text, its
highlights and quotes are untouched: they must stay exact substrings of what the person pasted.

### Official-site lookup: named brands only

A screenshot from the short code "20232" sent "20232" to Wikidata as a brand. `isBrandName()`
(at least two letters, more letters than digits) now gates the guardrail, the agent's allowed
targets and the tool itself.

### Telegram trace and steps

The trace shows domains instead of links, one line per check. Domain-level checks (age, look-alike,
official site) appear once per domain; link-level checks on one domain merge with "(n links)".
The agent's reason stays; per-check timings go (the total stays). "What to do" is always numbered
by us: any marker the model added ("1.", "-") is removed first, and the caution line sits in the
same section (also on the web when there are no steps).

### Investment and earnings lures

A real forwarded "USDT miner" withdrawal testimony (someone else's receipt, a sign-up link) came
back "Can't confirm from the message" with "check your balance", because the reader read it as
money received. Now:
- claimKind `investment_or_earnings` (mining, trading, crypto yield, "double your money",
  withdrawal testimonies, referral earnings); money_received only when money was sent to the
  reader. A receipt shown as someone else's proof doesn't make the bank the sender.
- Patterns `fake_testimonial` and `guaranteed_returns`.
- Verdict: investment_or_earnings plus too_good_to_be_true, guaranteed_returns or
  fake_testimonial is Suspicious at least (Likely scam with any red fact, as always). Steps: don't
  deposit; receipts prove nothing; then the usual ones.
- Photo + caption: the model is told to read both as one message and transcribe only the image.
- The wording check bans "guaranteed"; describing the lure needs it, so "guaranteed returns /
  profits / income / earnings / payouts / interest" alone is allowed. "Guaranteed to pay" is
  still rejected.
- Test message `usdt-miner-testimony` (no names or account numbers; the link is the real one,
  logged defanged in `data/demo/links.json` under `reported`, kept apart from the feed links).
  Live: Suspicious, 6 Gemini calls, ~27 s through the bot's handler.
- Prompt versions: `extract-v8`, `agent-v3`; the chip cache was regenerated.

### set-webhook: one-time token only

`telegram:set-webhook` reads the production token only from `TELEGRAM_LIVE_BOT_TOKEN`, set in the
shell for one command; it never falls back to `TELEGRAM_BOT_TOKEN` (the dev bot's, in
`.env.local`) and refuses if any `.env*` file defines the live variable. It prints the bot's
username from `getMe`, refuses unless it is `NEXT_PUBLIC_TELEGRAM_BOT_USERNAME`, and afterwards
prints `getWebhookInfo` (URL, pending updates, last error). Both Telegram scripts run Node with
`--dns-result-order=ipv4first`: Telegram over IPv6 hangs on this network.

## 2026-12-16: Phase 4 (polish and Telegram bot)

### Planning call: minimal thinking, fewer tools

The planning call for `legit-marketing` timed out on both models. Planning now uses
`thinking_level: "minimal"`, `max_output_tokens: 1024`, and declares only tools that could add
something (`planTools()`): `official_site` always, `follow_link` only with links, `phone_check` only
with phones, `domain_age` only with emails. Safe Browsing, look-alike and USSD checks are guardrails
that always run, so they are no longer offered to the model. Live re-test: planning answered (it
chose `follow_link`), 4 Gemini calls, 13.1 s, No scam signs found. Extraction stays at `low`.
`AGENT_PROMPT_VERSION` is now `agent-v2`; the chip cache was regenerated.

### Daily quota: the labelled no-AI quick check

A 429 whose message names a per-day quota marks that model spent until Pacific midnight (in memory,
per instance). Spent models are skipped without a request and aren't counted as Gemini calls. Only
when every model in the chain is spent does the result become `aiStatus: "limit"` /
`quickReason: "limit"`: regex extraction, guardrail checks, template text. The page, the banner tag
("Quick check: the AI is out for today") and the bot all say so. A per-minute 429 stays "busy".
Would change: a shared store, if one instance's view of the quota turns out to mislead others.

### Per-person limit: 6 checks per 10 minutes, in memory

Sliding window keyed by IP (web) or Telegram user id. Keys are SHA-256 hashed and the map is bounded
(20,000 keys, pruned). It is best-effort: each serverless instance has its own memory, so the real
limit can be a few times higher under load. That's acceptable for abuse protection on a free tier;
the Gemini daily quota is the hard backstop. Stored example chips don't count. The web gets a 429
with `code: "rate_limited"`, `Retry-After` and a sentence; the page shows "Take a short break" with
the chips, which still work. Would change: Upstash/Vercel KV free tier if abuse appears.

### Telegram bot without an SDK

The Bot API is plain HTTPS + JSON, and we need eight methods. `lib/telegram/api.ts` is ~70 lines
with a timeout and never puts the token in an error. Telegram calls go straight to
`api.telegram.org` (a fixed, trusted host), not through `lib/net/http.ts`, which exists to guard
requests to URLs taken from messages.
- One handler for both entry points. The webhook checks the secret header with `timingSafeEqual`,
  returns 200 at once and runs the work in `after()`. `bot:dev` long-polls the dev bot and refuses
  the production username or a bot with a webhook set. It loads the TypeScript through Vite's
  `runnerImport` (already installed with Vitest), so no new dependency.
- Duplicate `update_id`s are ignored (last 2,000, per instance).
- Progress: "Checking…" as a reply, at most 2 progress edits at least 1.1 s apart, then the result.
  A 429 with `retry_after` ≤ 10 s is waited out once; if the final edit fails, the result is sent
  as a new message.
- Photos: the largest size with both sides ≤ 2000 px and ≤ 4 MB (the web's limits), else the
  smallest. Image documents are accepted too. Voice, stickers, video and the rest get one line.
- Output is HTML: every dynamic string is escaped, every link and domain defanged (`hxxps`, `[.]`),
  link previews off. Full evidence and "How Second Look checked this" go in an expandable blockquote,
  so the user keeps them and we store nothing. Over 4,096 characters, the blockquote is trimmed
  first (shorter lines, then fewer, with a "n more lines not shown" note).
- Logs: update ids and kinds only.

### Social images and icons: rendered from the real components

The OG/Twitter card (1200×630), the bot photo (512), the PWA icons, the Apple icon and the
favicon are screenshots of dev-only pages (`app/brand-assets/*`, 404 in production) taken by
`scripts/render-assets.mjs` with headless Chrome. So they use the real fonts, tokens and verdict
card, and need no image library. They're committed as static files.

### Landing page

The checker stays first. Below it: How it works (three steps), the Telegram section (only when
`NEXT_PUBLIC_TELEGRAM_BOT_USERNAME` is set) and "What it can't do". Headings use `text-balance`
to avoid orphans. 404, error and global-error pages use the same components.

### Performance: lazy result view

`ResultView` (and the evidence components) load with `next/dynamic`, prefetched when the browser is
idle, so the first load ships less JavaScript. Lighthouse on the production build, this machine:
- Desktop: 100 / 100 / 100 / 100 (Performance, Accessibility, Best Practices, SEO).
- Mobile at default 4× CPU throttling: Performance 77–80, the rest 100. Lighthouse warns that this
  CPU is slower than it expects. The simulated LCP is dominated by one ~0.5–1 s first layout; real
  unthrottled LCP is ~0.5 s. With throttling calibrated to this machine (2×): 91.
- To confirm: PageSpeed Insights on the deployed URL.

## 2026-12-16: Phase 3 (agent and verdict)

### Who decides what

The agent (Gemini function calling, `lib/agent`) picks extra checks, each with a one-line reason.
Code decides the verdict (`lib/verdict`, a pure function). The AI only explains it, and the
server validates the explanation or uses its own template. The verdict label always comes from code.

### The loop

Calls: extraction → planning (function calling, parallel calls) → tools → an optional follow-up
round → explanation. That is 2–4 Gemini calls per check (mean 3.1 in the eval).
- Follow-up round: only when a followed link ends on a different site. That site's Safe Browsing,
  age and look-alike checks become guardrails, and the agent may add more.
- Caps: 2 rounds and 12 tool calls. Guardrails are kept first. The local warning-pattern read
  doesn't count as a tool call.
- Planning calls are stateless: round 2 re-sends round 1's results as fenced data instead of
  replaying function-result turns.
- The model can only name a tool and a target. The server matches every target against the message
  (or a followed redirect) and refuses the rest. Brands must be the claimed sender, or a listed
  brand that is literally in the text.
- Reasons are shown only if they pass the same wording checks as the explanation.
- No planning call when there is nothing beyond the guardrails to investigate (no links, phones or
  emails), which saves quota.

### Guardrails

These always run, whatever the agent picks:
- Safe Browsing, domain age and look-alike for every link (first 3, so 9 calls fit the 12-call cap);
- the USSD check for every code (first 2);
- the official-site lookup when an organisation is claimed;
- the warning patterns.

When the agent also picks a guardrail check, the trace keeps one entry, marked "always", with the
agent's reason.

### Verdict rules

These are the brief's rules, in order. Two edge cases:
- An amber fact next to a green official match is not Suspicious.
- "Checks incomplete" counts only Safe Browsing, domain age and the official lookup. An
  unreachable site (decision 4) doesn't count.

The verdict banner shows the "Couldn't run" list for every verdict except Likely scam.

### Green means one thing

Green means a match with the brand's official website. Domain age over 180 days, Safe Browsing
no-match and "no redirect" are neutral. This followed the live mydhlapp[.]com finding (8 months old,
listed by Safe Browsing). For the same reason the "No scam signs found" and "Checks incomplete"
banners are neutral grey, not green.

### unexpected_fee

`unexpected_fee` is a new pattern: fees to release a parcel, unlock an account, claim a prize or
start a job. `payment_redirect` is kept for "pay into this different account". Prompt `extract-v7`.

### Explanation

- Structured output: `{ headline, bullets[{ text, evidenceRefs }], whatToDo, caution }`.
- Bullets without valid refs are dropped. With no evidence at all, a headline-only explanation is
  accepted.
- Any banned word (English, Pidgin, French, Spanish, Hausa, Yoruba, Igbo, Swahili) or a phrase that
  contradicts the verdict rejects the whole explanation, and the template is used.
- "What to do" for en and pcm uses our own wording (more precise). For other languages the model's
  rewrite is used if it keeps the step count and passes the checks. Template bullets are the
  evidence findings, in English (rule h).

### Budgets

Extraction ≤12 s, planning ≤8 s (main attempt 5 s, then the fallbacks), tools ≤6 s per round,
explanation ≤8 s, and the whole check is capped at 30 s.

Vercel Hobby with Fluid compute allows up to 300 s. The route sets `maxDuration = 60` for headroom.

### Streaming

`/api/check` streams NDJSON `CheckEvent`s and ends with `result`; invalid input still gets a JSON 4xx.
- The page reduces events into a view (`lib/check/view.ts`).
- While the check runs, the agent's checklist resolves row by row.
- The full evidence (sorted, with neutral rows folded under "Also checked") appears with the result,
  so rows never jump around mid-stream.

### Example chips

Chips replay a stored FULL result (`data/examples-cache.json`, defanged, "checked on <date>") with
the same events and small delays. `npm run eval:agent` refreshes it when every chip gets a full
agent result.

### Phrase ↔ evidence linking

Each evidence row carries `quotes`: the exact substrings it is about (link, number, code, brand,
pattern quote). Highlights get `evidenceIds` by overlap.
- Tapping a phrase opens the fold if needed, scrolls to the row, focuses it and pulses it.
- "Show in message" on a row marks its words (a neutral mark if no highlight covers them).

## 2026-12-16: Phase 2 (verification tools)

### Model chain (replaces the Phase 1 "fallback once")

Main (attempt capped at 8 s) → on a 503 only, one retry on the main after 800 ms → fallback →
fallback 2 (`gemini-2.5-flash-lite`, confirmed with `npm run models`). A 429 skips the retry. A
400-class error stops the chain. The whole chain is capped at 12 s, then the regex-only busy state.
Gemini 2.x gets no `thinking_level`. Dev only: `[gemini] answered by <model>`. In today's runs the
503 retry recovered the main model twice; the fallbacks were needed once.

### Extraction v6: claim kind, USSD codes, screenshot clean-up

- `claimKind` (10 values). Prompt v6 separates `prize_or_airdrop` ("you HAVE won") from
  `marketing` (a business advertising chances to win): v5 called the betting promo a prize.
- `ussdCodes`: regex (`*123#`, `**21*<number>#`, `*#21#`, `##002#`) plus the model; model-only codes
  must appear in the text. A number inside a USSD code is not also listed as a phone number.
- Screenshot transcriptions lose whole lines of phone UI (times, dates, "Tap to load preview",
  "Sending with <carrier>", the "Text message" box, delivery receipts, status bar) before quotes are
  checked, so highlights stay exact substrings of the cleaned text. Several messages from one
  sender stay separate paragraphs, oldest first.

### libphonenumber-js: max metadata, server-only

The regex pass, merge and phone tool import `libphonenumber-js/max` (line types need it). Client
components import only `lib/tools/types.ts`, `lib/tools/attribution.ts` and pure `lib/net/url.ts`;
the build output was checked for the metadata (see report).

### Network safety (`lib/net/http.ts`)

One transport for every tool: http(s) only; IP literals and every DNS answer must be public
(BlockList: private, loopback, link-local incl. 169.254.169.254, CGNAT, documentation, multicast;
IPv6 only 2000::/3 minus documentation/6to4/Teredo), checked at connect time through a custom
`lookup` so DNS rebinding can't slip in; mixed public/private answers are refused. Hard timeout,
512 KB cap for JSON APIs, a fixed user agent, no cookies, `agent: false`. Header-only requests
destroy the response as soon as headers arrive. Redirects are never followed by the transport; the
link follower checks each hop (max 5, 4 s total), HEAD first, then a headers-only GET.

### "unknown" means "no signal either way"

Not just failures: a Safe Browsing no-match ("Not on Google's known-threat list (new scam sites
often aren't yet)"), a USSD service code, a valid phone type, a link that doesn't redirect, and a
domain that imitates no listed brand are all neutral. Green is kept for real reassurance: an
official-domain match and a registration over 180 days old. A shortener, a bank giving a mobile
number and a foreign number are WARNING PATTERNs.

### Domain age

IANA RDAP bootstrap (cached 12 h). Under 30 days red, under 180 amber. "Doesn't exist" (red) only
when RDAP says 404 AND DNS has no NS/A/AAAA/MX/CNAME. `.ng`/`.com.ng` have no RDAP server in the
bootstrap: unknown, never red. Reserved TLDs (`.example`, `.invalid`, `.test`, `.localhost`) are a
red fact without any network. Free hosting (vercel.app, firebaseapp.com, pages.dev, github.io and
others in `lib/net/domain.ts`) is amber: anyone can publish there and the site's own age can't be
checked.

### Official sites: Wikidata P856 only

All 29 brands from the brief were sourced from Wikidata P856 (non-deprecated values) on
2026-12-15; QIDs are in the file. Not sourced, so not listed: `wa.me`, `outlook.com`,
`hotmail.com`, `opayweb.com`, `gtcoplc.com`. PalmPay's main item has no P856; its microfinance
bank item (Q140814882) does. Generic aliases ("Access", "Zenith", "GIG") were dropped so ordinary
words don't match a bank. Unknown brands are looked up on Wikidata at run time (exact label or
alias only), cached in memory 24 h.

### Look-alike check

Curated tokens per brand (not every label of every domain: "live", "cloud", "meta" caused false
alarms). Tricks in order: look-alike characters (rn→m, 0→o, 1/I→l, Cyrillic/Greek, accents,
punycode), brand or brand domain in a subdomain, brand + hyphenated words, brand on another ending,
1–2 letter typos (long names only), brand glued to other words (amber; short names like "dhl" only
when the message claims that brand), brand in the path. Brands that are ordinary words (apple,
amazon, glo, kuda) are amber unless the message claims that brand.

### USSD: GSM standard codes only

Call forwarding (3GPP TS 22.030): `21` all calls, `67` busy, `61` no answer, `62` unreachable,
`002`/`004` all/conditional. `**` or `*` + code + a number = red FACT. No carrier-specific codes were
added: none could be sourced from a carrier's own page in the time available.

### Demo set

Six live phishing links (DHL ×2, FedEx, PayPal, Binance, WhatsApp) from phishunt and the OpenPhish
community feed (fetched 2026-12-15), plus dhl.com and paypal.com as controls, defanged in
`data/demo/links.json`. Today's feeds had **no Nigerian bank** entries; the GTBank sample stays on a
reserved `.example` domain. The legit-marketing sample uses Bet9ja (official site from Wikidata
Q21485092) as the official-match control. (Phase 3: the USSD code from the real-phone test was
removed: it belonged to a different company. "Service code" is covered by a brand-free unit test.)

### Safe Browsing attribution

Wherever a Safe Browsing row appears the UI shows "Advisory provided by Google" linking to Google's
advisory page, next to the "no checker catches every scam" notice.

### Vitest under Git Bash

The "failed to find the runner" / "reading 'config'" error is reproducible whenever Vitest runs
more than one file from Git Bash on this machine, and never from PowerShell. It's environmental,
not a code issue: run tests from PowerShell (or a normal terminal).

## 2026-12-11: Phase 1 (reading the message)

### Models: confirmed IDs, env-only choice

`npm run models` (models.list with the project key) shows both IDs exactly as expected:
`gemini-3.5-flash-lite` (main, `GEMINI_MODEL`) and `gemini-3.1-flash-lite` (fallback,
`GEMINI_FALLBACK_MODEL`). Swapping models (for example to `gemini-3.8-flash`, also listed) is an
env change only. Unit tests set fake model names and an empty key, so `npm test` never touches the network.

### Gemini call: Interactions API, `store: false`, low thinking, no sampling params

`@google/genai` 3.9 recommends `ai.interactions.create`. One call per message: `system_instruction`,
`input` parts (text and/or image), `response_format` with the zod-derived JSON schema,
`generation_config.thinking_level: "low"`, `store: false` (Google keeps nothing; rule d). No
temperature/top_p/top_k and no prefilled model turn (Gemini 3+ rejects them). The SDK's built-in
retries are off: the fallback chain below is the only retry.

### Failure chain and the busy state

Main (15 s timeout), then the fallback once (20 s) on 429, 5xx, timeout or an off-schema reply. A
400-class error skips the fallback (it would fail the same way). If both fail, or no key is set,
the response is the regex-only extraction with `aiStatus: "busy"` and the UI says "The AI is busy right
now. Here's what we found without it." Never a raw error.

**Finding:** `gemini-3.5-flash-lite` returns 503 "currently experiencing high demand" often (4 of 9
main calls in the final eval, worse earlier in the day). The fallback answered every time in that
run, but in earlier runs both models failed for 1–2 messages in 9. **Needs a decision** (see report).

### Prompt-injection defence

The message is untrusted data. All rules live in the system instruction; the message is fenced by
`<<<MESSAGE id>>> … <<<END MESSAGE id>>>` with a fresh random id per request, so the message can't
close the fence; the model has no tools; output must match the schema, and zod drops unknown keys,
so an injected `"verdict":"safe"` disappears. The model marks text aimed at checkers with an amber
highlight ("Tries to instruct automated checkers"). Mocked unit tests cover this; the live eval compares the
courier message with and without an injection suffix.

### Merge rules: regex is the floor, the model can't invent

The deterministic pre-pass (links incl. `[.]`/`hxxp`/spaced dots, emails, phones via
libphonenumber-js min, amounts) runs first and its finds are never dropped. AI-only links, numbers,
emails and amounts are kept only if they appear in the text. Every highlight and pattern quote must
be an exact substring of the message or it is dropped (and counted, never shown). `evidenceRef` is
set server-side from what a quote overlaps (link, phone number or warning pattern), not by the model.

### Phone numbers: possible-but-invalid numbers kept

libphonenumber's metadata rejects some numbers a scammer can still write (e.g. UK drama numbers
`07700 900xxx`). A looser pass keeps any 9–15 digit number starting with `+` or `0`, with
`valid: false`, so the phone tool can say so instead of missing it. Default region: inferred from
the text (currency, dialling code, country words), else NG.

### Screenshots: model transcription becomes the message text

For an image, the model also returns `extractedText`; the regex pass and all quote checks run on it.
Pasted text keeps having soft hyphens and zero-width characters removed (a filter-evasion trick),
but in the transcription hyphen look-alikes (soft hyphen, U+2010–2013, minus) are folded to "-":
removing them had turned `bvn-update-portal[.]example` into `bvnupdateportal[.]example`. The prompt
(v4) also asks for character-exact names and links. Known model quirk: the sender header
`ZENARA-BNK` in our test screenshot is transcribed as `ZENARABNK` (the `claimedSender.name` field
keeps the hyphen). It doesn't affect links or numbers.

### Images: downscaled in the browser, 4 MB server limit

Approved: longest side 2000 px, WebP (JPEG if the browser can't encode WebP) at 85%, stepping down
to 65% to get under 1.5 MB. Images already small enough are sent as-is. Originals up to 25 MB are
accepted by the picker. The server limit is now 4 MB (under Vercel Hobby's 4.5 MB body limit) with a
friendly 413. The test phone screenshot (1170×2532 PNG) went up as a 48 KB WebP.

### Example chips: precomputed, our text only

`npm run cache:examples` runs the four chip messages through the real extraction and writes
`data/examples-cache.json`, tagged with `PROMPT_VERSION`. The API serves a cached result only for an
exact (normalised) match with a built-in example and only if the prompt version matches. User
messages are never cached, stored or logged. Bump `PROMPT_VERSION` whenever the prompt or schema changes.

### Request counter

`lib/usage.ts` counts Gemini requests per model per day (Pacific time, when the free-tier quota
resets) and logs `[gemini] <day> PT: <model> #n (all models today: N)`. Counts only, never content.
Locally it is shared through `.cache/gemini-usage.json` (gitignored), re-read on every request so
the dev server and scripts don't overwrite each other. On Vercel it is in-memory per instance (logs only).

### Live scripts are opt-in and separate

`npm run eval:extract` and `npm run cache:examples` use `vitest.live.config.mts` (reads
`.env.local`, own Vite cache dir, `scripts/*.live.ts`). They are never part of `npm test`. The eval
retries a message twice (20 s apart) if both models are busy and reports BUSY separately from a
wrong extraction.

### Vitest "failed to find the runner" flake

Seen a few times while a live script ran at the same time as `npm test`. The live config now uses
its own cache dir. (Phase 2: the real cause is running Vitest from Git Bash; see above.)

### Dev-server RAM (Phase 1)

After the chip, typed and screenshot flows: Next.js server ~261 MB working set (peak ~557 MB),
launcher ~52 MB, Turbopack worker ~53 MB. About 370 MB steady, lower than Phase 0.

### Dependencies added (approved)

`@google/genai`, `libphonenumber-js` (min metadata), `zod`.

## 2026-12-11: Phase 0

### Dev-server RAM (measured)

Measured on the dev machine (Windows 11, ~8 GB RAM, Node 24.16) with `npm run dev`
(Next.js 16.5.1, Turbopack). `/`, `/styleguide` and both API routes had been compiled and exercised
by a headless browser at 375 px and 1440 px, including the full "Check it" flow.

| Process | Working set | Peak |
| ------- | ----------- | ---- |
| `next dev` launcher | ~33 MB | ~63 MB |
| Next.js server (`start-server`) | ~460 MB | ~716 MB |
| Turbopack transform worker | ~13–62 MB | ~78 MB |
| **Total** | **~540 MB steady** | **~0.8 GB while compiling** |

The headless browser used for testing is not included. If RAM gets tight, try `next dev --webpack`
to compare, close `/styleguide` tabs (each route compiled adds memory), and restart the dev server
after long sessions.

### Next.js 16 defaults kept: Cache Components and Partial Prefetching

`create-next-app` enabled both. `/`, `/styleguide` and `/api/health` prerender statically, and
`/api/check` (POST) is dynamic. Under Cache Components, route segment configs like `runtime` and
`dynamic` are not allowed, so don't add them to route files.

### Tailwind defaults switched off

`app/globals.css` resets Tailwind's colour, font, radius and shadow namespaces (`--color-*: initial`
etc.). An off-system class like `bg-blue-500` or `rounded-lg` produces no CSS, so the design system
enforces itself. `tests/design-tokens.test.ts` keeps `lib/design-tokens.ts` (used by `/styleguide`)
in sync with the CSS.

### `faint` (#6F7276) is decorative only

Measured against `bg`, it is about 4:1, which is below WCAG AA (4.5:1) for small text. It is used only for
non-text decoration. The smallest text colour is `subtle` (#8C8F93, about 5.9:1).

### API response: added `highlights` (and, for Phase 0 only, `mock`)

The brief's final shape is `{ verdict, summary, whatToDo, language, evidence }`. The landing page
also needs to mark up suspicious spans of the message, and `ToolResult` has no field for that. So the
response adds `highlights: { quote, status: "red"|"amber", reason }[]`. Each `quote` must be an exact
substring of the message, so the server can check it and the model can't invent text. `mock: true`
labels the Phase 0 sample result in the UI and is removed once the agent exists. Signed off for
Phase 1, with an optional `evidenceRef`; `mock` is gone.

### Phase 0 sample case uses the reserved `.example` TLD

The sample link (`parcel-redelivery-fee.example`) can never be registered (RFC 2606), so "doesn't
exist / no RDAP record" is true, not invented (rule g). The sample names no brand, so the
official-site row is honestly UNCONFIRMED. The UI labels the whole result "Sample result".

### Vitest in node environment only; no jsdom or Testing Library

The tests cover API routes and `lib/` directly. That keeps installs and memory small (rule j). Browser
behaviour was verified with a headless Chrome script driving the real dev server (screenshots at
375/1440, console errors, layout shift, the "Check it" flow). Add Playwright later only if needed.

### Upload limit vs Vercel

The API enforces 5 MB per image as specified. **Vercel Hobby rejects request bodies over 4.5 MB**
before they reach the function, so uploads between 4.5 and 5 MB would fail with a platform 413 in
production. Proposed fix (Phase 1): downscale and re-encode screenshots in the browser (for example
longest side ≤ 2000 px, WebP/JPEG) before upload. That also cuts Gemini tokens. Done in Phase 1
(limit now 4 MB).

### Images accepted: PNG, JPEG, WebP, GIF

These are the screenshot formats browsers produce. HEIC (iPhone) is not accepted yet; iOS converts to JPEG
when uploading through a browser file picker in most cases.

### Text limit: 10,000 characters

Long enough for any SMS, DM or most emails. It keeps model input bounded on the free tier.

### Example chips carry no real links, numbers or brands

The chips only fill the textarea. Links in them use `.example`. Real feed URLs will be added through
`data/demo/README.md` with feed and date (rule g).

### Dependencies

Runtime: `next`, `react`, `react-dom`, `lucide-react`. Dev: Tailwind v4, TypeScript, ESLint,
Vitest. `@google/genai` will be added in Phase 1 when it is first used. No class-name helper
library (`lib/cx.ts` is 3 lines).
