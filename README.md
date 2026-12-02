# Invisible Thread

**Live:** https://mayacole1-glitch.github.io/MOMA-TBD/

MoMA × Anthropic Creative Sprint prototype. Visitors tap an NFC aluminum card, tune in with five creative prompts, and Claude builds a personal constellation route through MoMA. Each station engraves a star; a blind box reveals the card's final laser-cut shape.

## Status

| Phase | What | State |
|---|---|---|
| 1 | Skeleton, hash routing, session in localStorage, Pages deploy, Worker proxy | ✅ |
| 2 | Tuning In calibration | final questions in; placeholder form (designed UI coming) |
| 3 | Route generation (Claude) | ✅ engine + fallback; live Claude needs the Worker |
| 4 | Constellation and stations | |
| 5 | Shared stops | |
| 6 | Blind box and shape generation | charm generator ✅, animation to do |
| 7 | Laser export | collage + charm SVG ✅ |
| 8 | Demo polish | |

## Run locally

```bash
npm install
npm run dev          # http://localhost:5173
```

Useful URLs:

- `#/card/<cardId>` — the NFC entry point (new cards start Tuning In; returning cards resume)
- `?demo=1` — demo mode: canned Claude responses, fake second visitor, no network needed (sticks for the tab; `?demo=0` turns it off)
- `#/admin` — hidden control room: reset cards, jump between states, trigger demo events

Routes: `#/card/:cardId`, `#/calibrate`, `#/route`, `#/station/:stationId`, `#/reveal`, `#/export`, `#/admin`.

## NFC tags

Write this URL to each tag (one unique `cardId` per card):

```
https://mayacole1-glitch.github.io/MOMA-TBD/#/card/<cardId>
```

## Deploy (GitHub Pages)

1. Push to `main`. `.github/workflows/deploy.yml` builds and deploys.
2. In the repo: **Settings → Pages → Source: GitHub Actions** (one-time).
3. Once the Worker is deployed, add a repository **variable** (not a secret — it's a public URL) named `VITE_WORKER_URL` under **Settings → Secrets and variables → Actions → Variables**, then re-run the workflow.

`vite.config.ts` uses `base: './'`, so the build works under any repo name.

## Claude proxy (Cloudflare Worker)

The Anthropic API key lives only in Cloudflare as a secret. It is never in this repo or the website.

**Set up in the Cloudflare dashboard (no command line):**

1. Sign up at https://dash.cloudflare.com/sign-up (free plan).
2. **Workers & Pages → Create → Create Worker** (start from "Hello World"). Name it `invisible-thread` → **Deploy**.
3. **Edit code** → delete everything → paste all of `worker/worker.js` → **Deploy**.
4. Worker → **Settings → Variables and Secrets → Add**: type **Secret**, name `ANTHROPIC_API_KEY`, value = your key → **Deploy**.
5. Copy the worker's address (`https://invisible-thread.<your-subdomain>.workers.dev`). Opening it in a browser should show `{"ok":true,"hasKey":true,…}`.
6. On the site, open `#/admin`, paste the address under **Claude proxy**, and tap **Save and test Claude**. (To make it the default for every phone, put it in `DEFAULT_WORKER_URL` in `src/lib/config.ts`.)

The Worker only answers requests from `https://mayacole1-glitch.github.io` (and localhost), fixes the model (`claude-sonnet-5-5`), caps `max_tokens` and body size, forwards only `system`, `messages`, `max_tokens` and `output_config`, and enables the API's server-side refusal fallback. Set a monthly spend limit in the Anthropic Console as a backstop.

CLI alternative: `cd worker && npx wrangler deploy && npx wrangler secret put ANTHROPIC_API_KEY`.

## MoMA data

```bash
cp .env.example .env.local      # then set MOMA_API_TOKEN (never commit it)
npm run moma:fetch              # on-view works → data/moma/*.json (~1 min, cached in .cache/)
npm run moma:pool               # route pool → src/data/pool.json (what the app ships)
```

- `fetch` finds every work the MoMA API flags as on view (~1,600) and downloads full records, including exhibition history. The token is read from the environment only.
- `pool` picks a diverse set of ~88 works (one per artist, a cap per classification, max 8 famous) and adds descriptive tags and a shape style.
- **Curate in `data/curated.json`:** works listed there are always in the pool and override everything (floor, gallery, fact card, tags, colors, shape style). Re-run `npm run moma:pool` after editing.
- **Floors:** the API's gallery records are out of date, so each work has a `floorSource`: `verified` (yours), `moma-last-known`, or `estimated` (from MoMA's chronological layout: floor 5 ≈ 1880s–1940s, 4 ≈ 1940s–70s, 2 ≈ 1970s–now). Verify floors for anything used in the demo.
- **Documented connections** (solid lines) come from `src/data/connections.json` (human-reviewed) or from two works sharing a MoMA exhibition. Nothing generated.
- **Images are not licensed** for publication (MoMA terms), so the app doesn't display them. Metadata is CC0; we credit MoMA and note it's been modified.

## Route engine (`src/lib/route/`)

answers → profile (themes, style, color, wish word, drawings) → score all pool works → top 30 candidates → Claude picks 5–12, writes reasons (validated: real ids, floor order, ≤1 famous, no repeated artist) → on any failure, timeout (8 s) or demo mode, a deterministic diverse route.

The six Tuning In questions live in `src/lib/route/questions.ts` (final wording). Each declares which `signals` it feeds, so wording changes need no engine changes. "Pick a theme" gives chosen themes a strong pull; "Open to anything" makes picks more surprising.

**Privacy:** sounds are analyzed on the phone (loudness, pitch, steadiness); the recording is never uploaded. Face and pose photos are shrunk, sent once to Claude for the route, and not stored. Claude is told to describe only the mood or gesture, never the person's appearance or identity. Show visitors a one-line notice before the camera step. `src/lib/route/samples.ts` has three test visitors.

## Laser files (`src/lib/laser/`)

- **Card back collage** (`collage.ts`): one torn-paper fragment per visited stop, textured by kind of work (halftone = photograph, brush = painting, crosshatch = drawing/print, contours = sculpture, plan = architecture, grid = design, weave = textile, scanlines = film/video). Skipped stops are empty outlines; shared stops draw a line to the card edge. No clipPaths.
- **Charm** (`charm.ts`): one bold, soft-edged silhouette from the moodboard families: pebble, flower, scalloped badge, sparkle, soft star, wavy slab, tulip. The route's artwork styles limit which families fit; the visitor's themes choose among them. Petal/point count = stops, depth = match strength, tilt = wish word, engraved surface = texture of the closest-matching work. Every outline is smoothed (no sharp corners) and the keyring hole is placed where there's enough metal around it. Parameters are plain values, ready for Claude to choose later.
- SVGs are in mm with layers: `cut` red hairline, `engrave` black, `emboss` blue. Confirm the color convention with the laser operator.

## Code map

```
src/
  lib/router.ts       tiny hash router (no react-router)
  lib/session.ts      SessionStore interface + localStorage implementation (swap for Supabase later)
  lib/types.ts        Artwork, Connection, Session, RouteStop, ...
  lib/config.ts       demo flag, Worker URL, timeouts, reveal threshold
  lib/route/          route engine (questions, profile, scoring, Claude, fallback)
  lib/laser/          collage + charm SVG generators
  lib/claude.ts       Worker client (8 s timeout, structured JSON)
  components/AluminumCard.tsx  brushed-aluminum SVG card in mm (101.6 × 127)
  screens/            one file per route
  data/pool.json      route pool built from MoMA data (generated; don't hand-edit)
  data/connections.json  human-reviewed documented connections
  styles/tokens.css   palette, type, spacing
worker/               Cloudflare Worker proxy
```

## Data rules

Claude may only use facts from MoMA's metadata and description, each artwork's `factCard`, and documented connections. It never invents artist intent, dates or history; personal connections are labeled as interpretation.
