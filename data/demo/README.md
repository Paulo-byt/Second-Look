# data/demo/

Demo and test messages for Second Look. Rules (CLAUDE.md rule g):

1. **Never invent evidence.** Every link used in a demo or test is one of:
   - a **real reported phishing URL** copied from a public feed
     ([OpenPhish](https://openphish.com/), [phishunt](https://phishunt.io/),
     [URLhaus](https://urlhaus.abuse.ch/)), recorded with the feed and the
     date it was taken; or
   - an **obviously fake domain** expected to return "doesn't exist" (itself a
     red result). Prefer the reserved `.example` / `.invalid` TLDs (RFC 2606),
     which can never be registered.
2. **Never open these links** in a browser, and never let code load their
   pages. The tools only follow redirects by hand and read headers.
3. Feed URLs go stale fast. Re-check a feed entry on the day of the demo.

## Log

Real reported phishing links are logged in [links.json](links.json), **defanged**
(`hxxps://`, `[.]`), with the feed, the date taken, the brand impersonated and what the
headers-only tools saw on the day (`liveCheck`). They are refanged only in memory
(`lib/demo/links.ts`). They are deliberately not listed in this README.

`npm run snapshot:demo` stores the tool results for each demo link, dated, in
[snapshot.json](snapshot.json) (also defanged). If a phishing site has been taken down by demo
day, the app shows the stored rows instead, marked "Checked on <date>".

Reserved `.example` domains used in tests and samples:

| Link (defanged, `hxxp`, `[.]`) | Feed | Date taken | Used in |
| ------------------------------ | ---- | ---------- | ------- |
| `hxxps://parcel-redelivery-fee[.]example/pay?id=88213` | none: reserved `.example` TLD | 2026-12-11 | Phase 0 sample case (`lib/check/mock.ts`) |
| `hxxps://secure-account-verify[.]example/login` | none: reserved `.example` TLD | 2026-12-11 | Landing-page example chip |
| `gtbank-bvn-update[.]example/verify` | none: reserved `.example` TLD | 2026-12-15 | `bvn-suspended` test message and chip |
