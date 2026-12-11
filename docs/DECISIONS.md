# Decisions

Newest first. Each entry: what, why, and what would change it.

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

Seen a few times while a live script ran at the same time as `npm test`. Reruns pass; the live
config now uses its own cache dir. If it comes back, run `npx vitest run --pool=forks`.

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
