# data/

## official-sites.json

The curated list of official websites and contacts. Together with Wikidata
(property P856, "official website"), it is the **only** place Second Look may
take an official website or contact from. Never add entries from web search
results (CLAUDE.md rule b).

The file is a JSON array. Each entry:

| Field        | Type       | Required | Meaning |
| ------------ | ---------- | -------- | ------- |
| `name`       | string     | yes      | Brand or organisation name as people write it, e.g. `"Example Bank"`. |
| `aliases`    | string[]   | no       | Other names and spellings people use. Matched case-insensitively. |
| `country`    | string     | no       | ISO 3166-1 alpha-2 code (`"NG"`, `"GB"`). Omit for global brands. |
| `domains`    | string[]   | yes      | Registrable domains the brand really uses, lowercase, no scheme: `["example.com"]`. The first one is the main site. |
| `phones`     | string[]   | no       | Official contact numbers in E.164 (`"+2341234567"`). |
| `wikidata`   | string     | no       | Wikidata item ID (`"Q12345"`) so the two sources can be cross-checked. |
| `sourceUrl`  | string     | yes      | Where a person confirmed this entry, e.g. the brand's own "contact us" page, opened by a human. |
| `verifiedOn` | string     | yes      | Date that check was done, `YYYY-MM-DD`. |

Example (illustrative shape only, not a real entry):

```json
[
  {
    "name": "Example Bank",
    "aliases": ["ExampleBank", "EXB"],
    "country": "NG",
    "domains": ["example.com"],
    "phones": ["+2340000000000"],
    "wikidata": "Q00000",
    "sourceUrl": "https://example.com/contact",
    "verifiedOn": "2026-12-11"
  }
]
```

If a brand is in neither this list nor Wikidata, the tool returns
`status: "unknown"` and the UI says the official site couldn't be confirmed.
It never guesses.

## demo/

See [demo/README.md](demo/README.md).
