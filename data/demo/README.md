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

Add one row per link before using it.

| Link (defanged, `hxxp`, `[.]`) | Feed | Date taken | Used in |
| ------------------------------ | ---- | ---------- | ------- |
| `hxxps://parcel-redelivery-fee[.]example/pay?id=88213` | none: reserved `.example` TLD | 2026-12-11 | Phase 0 sample case (`lib/check/mock.ts`) |
| `hxxps://secure-account-verify[.]example/login` | none: reserved `.example` TLD | 2026-12-11 | Landing-page example chip |
