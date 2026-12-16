# data/

## official-sites.json

The curated list of official websites and contacts. Together with Wikidata
(property P856, "official website"), it is the **only** place Second Look may
take an official website or contact from. Never add entries from web search
results (CLAUDE.md rule b).

The file is a JSON array. Each entry:

| Field       | Type     | Required | Meaning |
| ----------- | -------- | -------- | ------- |
| `name`      | string   | yes      | Brand or organisation name as people write it, e.g. `"GTBank"`. |
| `aliases`   | string[] | yes      | Other names and spellings, matched as whole words, case-insensitively, after dropping words like "plc", "ltd", "Nigeria". Avoid everyday words ("Access", "Zenith") that would match ordinary text. |
| `country`   | string   | no       | ISO 3166-1 alpha-2 code (`"NG"`). Omit for global brands. |
| `domains`   | string[] | yes      | Registrable domains from the source, lowercase, no scheme. The first is the main site, named in evidence lines. |
| `tokens`    | string[] | yes      | Brand names the look-alike check searches for inside other domains (`"dhl"`, `"paypal"`). |
| `wikidata`  | string[] | yes      | Wikidata item IDs (`"Q489815"`) whose official website (P856) gave the domains. |
| `source`    | string   | yes      | `"Wikidata P856"` (non-deprecated values only), or the brand's own page if Wikidata has none. |
| `checkedOn` | string   | yes      | Date the source was checked, `YYYY-MM-DD`. |

All 29 entries were checked against Wikidata on 2026-12-15. Domains we could not source
(e.g. `wa.me`, `outlook.com`, `hotmail.com`, `opayweb.com`, `gtcoplc.com`) are left out, even
where they are probably official: unconfirmed means "not listed", never a guess.

Brands not in the file are looked up at run time on Wikidata (P856, exact label or alias match
only) and cached in memory for 24 hours. That is public data, never user data.

If a brand is in neither this list nor Wikidata, the tool returns
`status: "unknown"` and the UI says the official site couldn't be confirmed.
It never guesses.

## demo/

See [demo/README.md](demo/README.md).
