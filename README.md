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

You get a verdict (**Likely scam**, **Suspicious** or **No red flags found**), evidence cards you can
check yourself, and what to do now, in the language you wrote in, including Nigerian Pidgin. Every
card says whether it is a **verified fact** (checked against an outside source) or a **warning
pattern** (inferred from the wording). No checker is perfect, and Second Look says so.

Messages are processed in memory and never stored or logged.

> **Status: Phase 2.** `/api/check` reads the message (text or screenshot): a deterministic pass
> finds links (including disguised ones like `example[.]com`), numbers, USSD codes, emails and
> amounts, and Gemini extracts who it claims to be from, what it's about, what it asks you to do,
> warning patterns and the exact phrases to notice. Eight real verification tools then check those
> claims and return evidence rows. The verdict comes next (Phase 3); until then the UI shows a
> labelled placeholder instead of a made-up verdict.

Built for Zura Hack: Beta Edition (AI & agents track). Web app first, Telegram bot later.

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
| `npm run cache:examples` | Live: precompute the example chips' reading into `data/examples-cache.json` (~4 requests; the checks always run live) |
| `npm run eval:tools` | Live, no Gemini: run the real tools on the demo links and test messages and print a table (headers only, never page bodies) |
| `npm run snapshot:demo` | Live, no Gemini: store dated tool results for the demo links in `data/demo/snapshot.json` |

The live scripts read `.env.local` and use your daily quota. Each Gemini request is counted per day
(Pacific time, when the free-tier quota resets) in `.cache/gemini-usage.json`, and the dev server logs
`[gemini] <day> PT: <model> #n (all models today: N)`. Counts only, never message content.

Pages: `/` (checker) and `/styleguide` (every token and component).
API: `GET /api/health` returns `{ "ok": true }`. `POST /api/check` accepts JSON `{ "text": "..." }`
or multipart form data with `text` and/or `image` (PNG, JPEG, WebP or GIF, up to 4 MB; the web app
downscales screenshots in the browser first).

```bash
curl -s localhost:3000/api/check -H "Content-Type: application/json" -d '{"text":"Your parcel is on hold"}'
```

Response shape:

```ts
{
  verdict: "likely_scam" | "suspicious" | "no_red_flags" | null,  // null until Phase 3
  summary: string | null,   // in the message's language
  whatToDo: string[],       // in the message's language
  language: string,         // ISO code, "pcm" for Nigerian Pidgin, "und" if unknown
  evidence: Array<{ name, kind: "fact" | "pattern", status: "red" | "amber" | "green" | "unknown",
                    finding, evidence, source, checkedAt? }>, // strongest first; checkedAt = stored demo result
  highlights: Array<{ quote, status: "red" | "amber", reason, evidenceRef? }>,  // exact quotes
  message: { text, source: "text" | "screenshot" | "text+screenshot" },  // text the quotes refer to
  claims: { language, channelGuess, claimKind, claimedSender: { name, type, countryHint },
            links, phoneNumbers, ussdCodes, emails, amounts, requestedActions, patterns },
  aiStatus: "ok" | "busy"   // busy = Gemini unavailable; claims come from pattern matching only
}
```

## Environment variables

See [.env.example](.env.example). Every key is read server-side only.

| Name | Used from | Purpose |
| ---- | --------- | ------- |
| `GEMINI_API_KEY` | Phase 1 | Gemini API (free tier) |
| `GEMINI_MODEL` | Phase 1 | Main model ID (`gemini-3.5-flash-lite`) |
| `GEMINI_FALLBACK_MODEL` | Phase 1 | Next in the chain if the main model is rate-limited, busy or times out (`gemini-3.1-flash-lite`) |
| `GEMINI_FALLBACK_MODEL_2` | Phase 2 | Last in the chain (`gemini-2.5-flash-lite`) |
| `SAFE_BROWSING_API_KEY` | Phase 2 | Google Safe Browsing Lookup API (v4). Without it that check says "isn't set up" |
| `TELEGRAM_BOT_TOKEN` | Bot phase | Telegram bot |

## Deploy on Vercel (Hobby)

1. Push this repository to GitHub.
2. In Vercel, choose **Add New → Project** and import the repository. It detects Next.js; keep the
   default build command (`next build`) and output settings.
3. Under **Settings → Environment Variables**, add the variables above for Production and Preview
   (the `GEMINI_*` ones and `SAFE_BROWSING_API_KEY`).
4. Deploy. Each push to the main branch redeploys; pull requests get preview URLs.
5. Check `https://<your-app>.vercel.app/api/health` returns `{"ok":true}`.

Vercel Hobby limits a function's request body to 4.5 MB, so the image limit is 4 MB. See
[docs/DECISIONS.md](docs/DECISIONS.md).

## Project layout

```
app/                 pages, layout, globals.css (design tokens), API routes
components/ui/       Button, Chip/Tag, Card, Eyebrow, EvidenceRow, VerdictBanner, MarkedText, ...
components/checker/  paste form, result view, "what this message claims" panel
lib/brand.ts         product name and tagline (rename here)
lib/extract/         message reading: regex pre-pass, Gemini call + prompt, schema, merge
lib/tools/           one file per verification tool, the shared ToolResult type, checks.ts (runs them)
lib/net/             outbound requests: SSRF guard, timeouts, size caps, domains, display URLs
lib/official/        official-site lookup (curated list, Wikidata P856)
lib/demo/            demo links (defanged on disk), stored snapshot
lib/agent/           the agent (verdict and tool calls, next phases)
lib/check/           request validation, response types, example chips + cache, styleguide specimen
lib/image/           in-browser screenshot downscaling
data/                official-sites.json (curated), test-messages.json, examples-cache.json, demo/
scripts/             opt-in live scripts (evals, example cache, demo snapshot, model list)
tests/               Vitest (Gemini and network mocked)
docs/DECISIONS.md    decisions and measurements
```

Contributor and AI-assistant rules are in [CLAUDE.md](CLAUDE.md).

## License

[MIT](LICENSE)
