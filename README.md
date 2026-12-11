# Second Look

**Don't guess. Take a second look.**

Second Look checks suspicious messages. Paste an SMS, email, WhatsApp message or DM, or upload a
screenshot. An AI agent pulls out what the message claims and checks those claims with real tools:

- a link redirect follower (headers only; it never loads the page)
- domain age (RDAP)
- Google Safe Browsing
- the brand's official website (a curated list plus Wikidata, never web search)
- a look-alike domain check
- a phone number check
- labelled warning patterns in the wording

You get a verdict (**Likely scam**, **Suspicious** or **No red flags found**), evidence cards you can
check yourself, and what to do now, in the language you wrote in, including Nigerian Pidgin. Every
card says whether it is a **verified fact** (checked against an outside source) or a **warning
pattern** (inferred from the wording). No checker is perfect, and Second Look says so.

Messages are processed in memory and never stored or logged.

> **Status: Phase 0.** The design system, UI and API shape are in place. `/api/check` returns a
> fixed sample result, labelled as such in the UI. The agent and tools arrive in later phases.

Built for Zura Hack: Beta Edition (AI & agents track). Web app first, Telegram bot later.

## Run it locally

Needs Node.js 24 (tested on 24.16) and npm.

```bash
npm install
cp .env.example .env.local   # Phase 0 runs without any keys
npm run dev                  # http://localhost:3000
```

| Command | What it does |
| ------- | ------------ |
| `npm run dev` | Dev server (Turbopack) |
| `npm test` | Vitest, run once |
| `npm run typecheck` | Generate route types, then `tsc` |
| `npm run lint` | ESLint |
| `npm run build` | Production build |

Pages: `/` (checker) and `/styleguide` (every token and component).
API: `GET /api/health` returns `{ "ok": true }`. `POST /api/check` accepts JSON `{ "text": "..." }`
or multipart form data with `text` and/or `image` (PNG, JPEG, WebP or GIF, up to 5 MB).

```bash
curl -s localhost:3000/api/check -H "Content-Type: application/json" -d '{"text":"Your parcel is on hold"}'
```

Response shape:

```ts
{
  verdict: "likely_scam" | "suspicious" | "no_red_flags",
  summary: string,          // in the message's language
  whatToDo: string[],       // in the message's language
  language: string,         // e.g. "en", "pcm"
  evidence: Array<{ name, kind: "fact" | "pattern", status: "red" | "amber" | "green" | "unknown",
                    finding, evidence, source }>,
  highlights: Array<{ quote, status: "red" | "amber", reason }>,  // exact quotes from the message
  mock?: true               // Phase 0 only
}
```

## Environment variables

See [.env.example](.env.example). Every key is read server-side only.

| Name | Used from | Purpose |
| ---- | --------- | ------- |
| `GEMINI_API_KEY` | Phase 1 | Gemini API (free tier) |
| `GEMINI_MODEL` | Phase 1 | Gemini model ID |
| `SAFE_BROWSING_API_KEY` | Tools phase | Google Safe Browsing Lookup API |
| `TELEGRAM_BOT_TOKEN` | Bot phase | Telegram bot |

## Deploy on Vercel (Hobby)

1. Push this repository to GitHub.
2. In Vercel, choose **Add New → Project** and import the repository. It detects Next.js; keep the
   default build command (`next build`) and output settings.
3. Under **Settings → Environment Variables**, add the variables above for Production and Preview
   (Phase 0 needs none).
4. Deploy. Each push to the main branch redeploys; pull requests get preview URLs.
5. Check `https://<your-app>.vercel.app/api/health` returns `{"ok":true}`.

Vercel Hobby limits a function's request body to 4.5 MB, below the 5 MB image limit. See
[docs/DECISIONS.md](docs/DECISIONS.md).

## Project layout

```
app/                 pages, layout, globals.css (design tokens), API routes
components/ui/       Button, Chip/Tag, Card, Eyebrow, EvidenceRow, VerdictBanner, MarkedText, ...
components/checker/  paste form and result view
lib/brand.ts         product name and tagline (rename here)
lib/tools/           one file per verification tool + the shared ToolResult type
lib/agent/           the agent (Phase 1)
lib/check/           request validation, response types, Phase 0 sample case
data/                official-sites.json (curated), demo/ (demo link log)
tests/               Vitest
docs/DECISIONS.md    decisions and measurements
```

Contributor and AI-assistant rules are in [CLAUDE.md](CLAUDE.md).

## License

[MIT](LICENSE)
