# Telegram bot

Two bots, one handler (`lib/telegram/handler.ts`):

| | Production | Dev |
|---|---|---|
| Username | `NEXT_PUBLIC_TELEGRAM_BOT_USERNAME` (Secondlook_checkBot) | Secondlook_DevBot |
| Receives updates by | webhook: `POST /api/telegram` on Vercel | long polling: `npm run bot:dev` |
| `TELEGRAM_BOT_TOKEN` lives in | Vercel env vars | `.env.local` |

The dev bot never has a webhook, and `bot:dev` refuses to run with the production token.

## Set up production

1. On Vercel, set `TELEGRAM_BOT_TOKEN` (production bot), `TELEGRAM_WEBHOOK_SECRET` (16–256
   characters: `A–Z a–z 0–9 _ -`) and `NEXT_PUBLIC_TELEGRAM_BOT_USERNAME`. Redeploy.
2. Point the bot at the deployment. The production token goes in a one-time shell variable,
   `TELEGRAM_LIVE_BOT_TOKEN`, never in a file (the script refuses if any `.env*` file defines it,
   and never falls back to `TELEGRAM_BOT_TOKEN`, which in `.env.local` is the dev bot's).
   `TELEGRAM_WEBHOOK_SECRET` must be the value set on Vercel:

   ```powershell
   $env:TELEGRAM_LIVE_BOT_TOKEN = "<production bot token>"
   npm run telegram:set-webhook -- https://<your-site>
   Remove-Item Env:TELEGRAM_LIVE_BOT_TOKEN
   ```

   It calls `getMe`, prints the bot's username and refuses unless it is
   `NEXT_PUBLIC_TELEGRAM_BOT_USERNAME`. Then it sets `allowed_updates` to
   `["message", "callback_query"]`, drops pending updates, and prints `getWebhookInfo`: the URL,
   pending updates and the last delivery error. The npm script runs Node with
   `--dns-result-order=ipv4first` (on some networks Telegram's IPv6 address hangs).
3. Telegram sends the secret in `X-Telegram-Bot-Api-Secret-Token` with every update; the route
   answers anything without it with 401. It answers 200 at once and runs the check after the
   response (`after()`, i.e. `waitUntil` on Vercel), within the route's `maxDuration` (60 s).

## Run locally

```powershell
npm run bot:dev
```

Then message the dev bot on Telegram. It logs update ids and kinds only, never message text.
The script runs Node with `--dns-result-order=ipv4first` (Telegram over IPv6 hangs on some
networks).
Each live check uses the daily Gemini quota (3–4 requests).

## What it does

- Private chats only; groups and channels are ignored.
- Text, forwarded messages (their text or caption), photos and image files (PNG, JPEG, WebP,
  GIF up to 4 MB). Photos: the largest size Telegram offers that is at most 2000 px on its long
  side. Voice notes, stickers, videos, other files: one short line saying what it can read.
- Replies "Checking…" at once, edits it at most twice with progress ("Reading the message…",
  "Checking the link and the phone number…"), at least 1.1 s apart, then once with the result.
  A flood-control 429 on the final edit waits `retry_after` (up to 10 s) once; if the edit still
  fails, the result is sent as a new message.
- Result (HTML): verdict and headline; the top 2–3 red, amber or official-match rows, each
  labelled VERIFIED FACT or WARNING PATTERN; "What to do" (numbered steps, then the caution line);
  then all evidence (neutral rows labelled CHECKED, or COULDN'T CHECK) and "How Second Look
  checked this" in an expandable blockquote, so the whole result travels in the message and
  nothing is stored. The trace shows domains, not links: one line per check, domain-level checks
  (age, look-alike, official site) once per domain, the agent's reason, and the total time.
  Footer: "No checker catches every scam." No emoji.
- A photo with a caption is one message: the image (read by the model) and the caption together.
- Everything dynamic is HTML-escaped, and every domain and link is defanged (`dhl[.]com`,
  `hxxps://`), so a scam link is never tappable. Link previews are off. The message is trimmed to
  Telegram's 4096-character limit, dropping expandable lines first.
- Built-in example messages answer from their stored results. Rate limit: 6 checks per user per
  10 minutes (in memory, hashed ids).

## BotFather texts

Set these by hand in @BotFather (`/setuserpic`, `/setdescription`, `/setabouttext`,
`/setcommands`) for the production bot.

**Profile photo:** `docs/telegram-bot-photo.png` (512 × 512; the mark sits in the middle 60%, so
Telegram's round crop keeps it whole).

**Description** (shown before someone starts the bot; max 512 characters):

```
Got a message that feels off? Forward it here, paste it, or send a screenshot.

Second Look's AI agent checks what the message claims against real sources: where its links really go, how old the website is, Google Safe Browsing, the brand's official website, phone numbers and USSD codes. You get a verdict, the evidence behind it and what to do next.

We don't store your messages. No checker catches every scam.
```

**About** (profile page; max 120 characters):

```
Forward a suspicious message or screenshot. An AI agent checks it and shows the evidence. Messages aren't stored.
```

**Commands:**

```
start - What this bot does
help - How to use it, and its limits
```
