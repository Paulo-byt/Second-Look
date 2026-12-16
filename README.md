# Second Look

**Don't guess. Take a second look.**

Second Look checks suspicious messages. Paste an SMS, email, WhatsApp message or DM, or upload a
screenshot. An AI agent pulls out what the message claims and checks those claims with real tools:

- a link redirect follower (headers only; it never loads the page)
- domain age (RDAP)
- Google Safe Browsing
- the brand's official website (a curated list plus Wikidata, never web search)
- a look-alike domain check
- a phone number check (valid? country? mobile, landline, VoIP?)
- a USSD code check (call-forwarding codes like `**21*<number>#` are how WhatsApp accounts get stolen)
- labelled warning patterns in the wording

You get a verdict, evidence cards you can check yourself, and what to do now, in the language you
wrote in, including Nigerian Pidgin. The possible verdicts are **Likely scam**, **Suspicious**,
**Can't confirm from the message**, **Checks incomplete** and **No scam signs found**.

Every card says whether it is a **verified fact** (checked against an outside source) or a
**warning pattern** (inferred from the wording). No checker is perfect, and Second Look says so.

Messages are processed in memory and never stored or logged.

> **Status: Phase 4.6.** How a check works:
> 1. Gemini reads the message.
> 2. An AI agent (Gemini function calling) picks which checks to run, each with a reason. Some
>    checks always run, whatever it picks. If a redirect reveals a new site, it gets one follow-up
>    round.
> 3. Fixed rules in code decide the verdict from the evidence. A red *fact* is needed for "Likely
>    scam".
> 4. The AI only explains the verdict, and the server rejects any explanation that says "safe" or
>    contradicts the verdict.
>
> Progress streams to the page as it happens. If the AI is busy, or today's free quota is used up on
> every model, a fixed set of checks runs instead ("Quick check"), clearly labelled.
>
> Also on Telegram: forward a message or screenshot to the bot ([docs/telegram.md](docs/telegram.md)).
> Each person gets 6 live checks per 10 minutes (web by IP, Telegram by user), because the free AI
> quota is shared.

Built for Zura Hack: Beta Edition (AI & agents track).

## Run it locally

Needs Node.js 24 (tested on 24.16) and npm.

```bash
npm install
cp .env.example .env.local   # add GEMINI_API_KEY (free tier); without it the app runs in "AI busy" mode
npm run dev                  # http://localhost:3000
```

| Command | What it does |
| ------- | ------------ |
| `npm run dev` | Dev server (Turbopack) |
| `npm test` | Vitest, run once. Gemini and every network call are mocked |
| `npm run typecheck` | Generate route types, then `tsc` |
| `npm run lint` | ESLint |
| `npm run build` | Production build |
| `npm run models` | List the Gemini models your key can use and confirm the configured IDs |
| `npm run eval:extract` | Live: run the 11 test messages + an injection test against Gemini and print a table (~12 requests) |
| `npm run eval:agent` | Live: run all 11 test messages through the full check (agent, tools, verdict, explanation) and print verdict vs expected, chosen checks, rounds, Gemini calls, time and models (~35–45 requests; run once a day at most). Also refreshes the example cache |
| `npm run cache:examples` | Live: store full results for the built-in examples in `data/examples-cache.json` (~3–4 requests each; `CACHE_ONLY=<id>` reruns just one) |
| `npm run eval:tools` | Live, no Gemini: run the real tools on the demo links and test messages and print a table (headers only, never page bodies) |
| `npm run snapshot:demo` | Live, no Gemini: store dated tool results for the demo links in `data/demo/snapshot.json` |
| `npm run bot:dev` | Live: run the Telegram dev bot locally by long polling (same handler as the webhook) |
| `npm run telegram:set-webhook -- https://<site>` | Point the production bot at `<site>/api/telegram`; token from the one-time `TELEGRAM_LIVE_BOT_TOKEN` shell variable ([docs/telegram.md](docs/telegram.md)) |
| `node scripts/render-assets.mjs` | With `npm run dev` running: render the Open Graph card, icons, favicon and bot photo in headless Chrome |

The live scripts read `.env.local` and use your daily quota. Each Gemini request is counted per day
(Pacific time, when the free-tier quota resets) in `.cache/gemini-usage.json`, and the dev server logs
`[gemini] <day> PT: <model> #n (all models today: N)`. Counts only, never message content.

Pages: `/` (checker, the five steps, scam guide teaser, Telegram, FAQ preview), `/how-it-works`
(the agent loop, the eight checks, the five verdicts), `/scams` (eight scams; "Try this example"
opens `/?example=<id>` and replays its stored result), `/faq`, `/privacy`, `/about` and
`/styleguide` (every token and component). Screenshots of every page at 375 and 1440 px, and two
10-second recordings of a check, are in [docs/screens/](docs/screens/).
API: `GET /api/health` returns `{ "ok": true }`. `POST /api/telegram` is the bot's webhook (401
without Telegram's secret header). `POST /api/check` accepts JSON `{ "text": "..." }`
or multipart form data with `text` and/or `image` (PNG, JPEG, WebP or GIF, up to 4 MB; the web app
downscales screenshots in the browser first).

```bash
curl -sN localhost:3000/api/check -H "Content-Type: application/json" -d '{"text":"Your parcel is on hold"}'
```

Invalid input gets JSON `{ "error": "..." }` with a 4xx status. Over the per-person limit:
429 with `{ "error", "code": "rate_limited", "retryAfterSec" }` and `Retry-After` (example chips
replay stored results and don't count). Otherwise the response streams
NDJSON events (`application/x-ndjson`), one per line:
- `stage`
- `reading`
- `plan` (the agent's checklist, with reasons)
- `check` (each result as it lands)
- `verdict`
- `result` (last)

The final `result` has this shape:

```ts
{
  verdict: "likely_scam" | "suspicious" | "cant_confirm" | "checks_incomplete" | "no_scam_signs", // decided by code
  explanation: { headline, bullets: Array<{ text, evidenceRefs }>, source: "ai" | "template", lang },
  whatToDo: string[],       // 1–3 steps, in the message's language
  caution: string | null,   // e.g. for promotions
  incomplete: string[],     // key checks that couldn't run
  language: string,         // ISO code, "pcm" for Nigerian Pidgin, "und" if unknown
  evidence: Array<{ id, name, kind: "fact" | "pattern", status: "red" | "amber" | "green" | "unknown",
                    finding, evidence, source, unavailable?, checkedAt?, quotes? }>, // strongest first
  highlights: Array<{ quote, status: "red" | "amber", reason, evidenceIds? }>,  // exact quotes
  message: { text, source: "text" | "screenshot" | "text+screenshot" },
  claims: { language, channelGuess, claimKind, claimedSender, links, phoneNumbers, ussdCodes,
            emails, amounts, requestedActions, patterns },
  aiStatus: "ok" | "busy" | "limit", // busy/limit = Gemini unavailable / out of daily quota; claims come from pattern matching only
  mode: "agent" | "quick",  // quick = no AI planning, a fixed set of checks ran
  quickReason?: "busy" | "limit",
  trace: Array<{ id, tool, target, round, always, reason?, ms, evidenceIds, unavailable? }>,
  stats: { geminiCalls, toolRounds, checks, ms },
  checkedAt?: string        // stored example result
}
```

Green means one thing: the link matches the brand's official website. Everything else that found no
problem is neutral, and the page folds it under "Also checked".

## Environment variables

See [.env.example](.env.example). Every key is read server-side only.

| Name | Used from | Purpose |
| ---- | --------- | ------- |
| `GEMINI_API_KEY` | Phase 1 | Gemini API (free tier) |
| `GEMINI_MODEL` | Phase 1 | Main model ID (`gemini-3.5-flash-lite`) |
| `GEMINI_FALLBACK_MODEL` | Phase 1 | Next in the chain if the main model is rate-limited, busy or times out (`gemini-3.1-flash-lite`) |
| `GEMINI_FALLBACK_MODEL_2` | Phase 2 | Last in the chain (`gemini-2.5-flash-lite`) |
| `SAFE_BROWSING_API_KEY` | Phase 2 | Google Safe Browsing Lookup API (v4). Without it that check says "isn't set up" |
| `TELEGRAM_BOT_TOKEN` | Phase 4 | Telegram bot token: the dev bot's in `.env.local`, the production bot's on Vercel |
| `TELEGRAM_WEBHOOK_SECRET` | Phase 4 | Secret Telegram sends with every webhook update (`setWebhook` `secret_token`) |
| `NEXT_PUBLIC_TELEGRAM_BOT_USERNAME` | Phase 4 | Public: the production bot's username, for the t.me link on the page |
| `NEXT_PUBLIC_SITE_URL` | Phase 4 | Public, optional: the site's URL for absolute links (defaults to Vercel's production domain) |

## Deploy on Vercel (Hobby)

1. Push this repository to GitHub.
2. In Vercel, choose **Add New → Project** and import the repository. It detects Next.js; keep the
   default build command (`next build`) and output settings.
3. Under **Settings → Environment Variables**, add the variables above for Production and Preview
   (the `GEMINI_*` ones, `SAFE_BROWSING_API_KEY` and the Telegram ones).
4. Deploy. Each push to the main branch redeploys; pull requests get preview URLs.
5. Check `https://<your-app>.vercel.app/api/health` returns `{"ok":true}`.
6. Set the Telegram webhook once: see [docs/telegram.md](docs/telegram.md).

Vercel Hobby limits a function's request body to 4.5 MB, so the image limit is 4 MB. See
[docs/DECISIONS.md](docs/DECISIONS.md).

## Project layout

```
app/                 pages, layout, 404/error pages, metadata images, globals.css (design tokens), API routes
app/brand-assets/    dev-only pages the asset renderer screenshots (404 in production)
components/ui/       Button, Chip/Tag, Card, Eyebrow, EvidenceRow, VerdictBanner, MarkedText, ...
components/checker/  paste form (streaming), result view, agent checklist + trace, "what this message claims" panel
components/site/     announcement bar, nav (+ mobile sheet), footer, FAQ accordion, scam guide; home/: landing sections
lib/brand.ts         product name and tagline (rename here)
lib/extract/         message reading: regex pre-pass, Gemini call + prompt, schema, merge
lib/tools/           one file per verification tool, the shared ToolResult type, checks.ts (runs them)
lib/net/             outbound requests: SSRF guard, timeouts, size caps, domains, display URLs
lib/official/        official-site lookup (curated list, Wikidata P856)
lib/demo/            demo links (defanged on disk), stored snapshot
lib/agent/           the agent: tool declarations, guardrails, executor, prompts, explanation checks, runCheck
lib/verdict/         the verdict rules (pure code) and the server's own wording (English, Pidgin)
lib/check/           request validation, response + event types, stream view, choreography, examples + stored results
lib/content/         scam guide, FAQ (and its structured data), the eight checks
lib/share/           "Warn someone" share image content (labels only, never message text)
lib/image/           in-browser screenshot downscaling
lib/telegram/        the bot: Bot API client, update handler, HTML result format
lib/rate-limit.ts    per-person limit (in memory, hashed keys); lib/site.ts: site URL, bot username
data/                official-sites.json (curated), test-messages.json, examples-cache.json, demo/
scripts/             opt-in live scripts (evals, example cache, demo snapshot, model list), bot:dev, webhook, asset renderer
tests/               Vitest (Gemini and network mocked)
docs/DECISIONS.md    decisions and measurements; docs/telegram.md: the bot; docs/screens/: screenshots
```

Contributor and AI-assistant rules are in [CLAUDE.md](CLAUDE.md).

## License

[MIT](LICENSE)
