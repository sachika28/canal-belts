# Canal Belts

A 10-level data-driven conveyor confluence and floodgate puzzle game with a shared deterministic simulation engine and headless build verification.

## Features

- **10 unlocked levels** defined in `src/levels.js`, scaling in difficulty via crate counts, merges, and gate timers rather than faster belts.
- **Shared global belt speeds**: every level uses the same four-stop dial table (`0 · Stop`, `1 · Creep`, `2 · Cruise`, `3 · Swift` = `[0, 15, 60, 120]` units/sec).
- **Deterministic fixed-timestep engine** (`src/sim.js`, `DT = 1/60`) shared identically between the browser game and the headless build verifier.
- **Headless build verification** (`scripts/build.js`) that validates level structure, confirms untouched dials fail, solves all 10 levels, prints a winning dial sequence for each, and enforces at least **1.5s** of collision/timing slack on Levels 1–4.

## Levels

1. **Calm channel** — 1 belt, 1 dial starting at 0, 3 crates
2. **Catch-up** — 2 belts in a row, 2 dials, 4 crates
3. **Confluence** — 2 belts merging into 1, 3 dials, 6 crates
4. **First gate** — 1 belt with 1 timed gate, 4 crates (generous timers)
5. **Silted floodgates** — 3-belt zigzag with 2 gates, 5 crates spaced widely
6. **Three rivers** — 3 belts merging into 1, 4 dials, 6 crates
7. **Merge then gate** — 2 belts merging into a gated belt, 3 dials, 6 crates
8. **Staggered feeders** — 2 spawners on different rhythms feeding a merge + gate, 4 dials, 8 crates
9. **Double merge** — `A+B -> C`, `C+D -> E` with gate on `E`, 5 dials, 8 crates
10. **Braided delta** — Finale with 2 merges, 2 tight-timer gates, 5 dials, 12 crates

## Running Locally

You can open `index.html` directly in your browser (`file://`)—`npm run build` generates `src/bundle.js` so no server is required—or serve the directory over HTTP:

```bash
npx serve .
# or
python -m http.server 8000
```

### Controls

- **Dial buttons / click a belt on canvas**: change belt speed (`0`–`3`)
- **Keys `1`–`5`**: cycle the corresponding dial
- **`Space`**: pause / resume
- **`R`**: reset current level

## Verification & Build

Run the headless simulation check across all 10 levels:

```bash
npm run build
```

The build exits with a non-zero status if any level is unsolvable, violates structural constraints, or fails the 1.5s sloppy-play slack check on Levels 1–4.
