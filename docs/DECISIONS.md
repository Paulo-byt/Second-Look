# Decisions

Newest first. Each entry: what, why, and what would change it.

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
labels the Phase 0 sample result in the UI and is removed once the agent exists. **Needs sign-off.**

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
longest side ≤ 2000 px, WebP/JPEG) before upload. That also cuts Gemini tokens. **Needs sign-off.**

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
