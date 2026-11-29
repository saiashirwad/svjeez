# Copy for svjeez videos and scenes

Most bad video copy isn't badly written. It's copy that shouldn't be on the screen. Editing a bad headline for punchiness just makes the wrong thing read louder. So the first question is never "how should this be phrased"—it is **should this exist**.

In an animated SVG, the picture already has the floor. Every string on screen steals attention from movement.

## The ladder

Walk every `text()`, `run()`, and lettering string—clause by clause—down these rungs in order. When a rung fires, cut the clause (or delete the whole node).

### 1. Narrating what the animation already proves?

If `sales.ts` changes `9` to `31` while the Q3 bar grows, the highlight shifts, and `total` updates, a headline saying *"change one number, not the coordinates"*—or a footer adding *"the agent edits data; svjeez works out every coordinate again"*—is narrating a demonstration the viewer just watched.

Four pelicans rendered in four finishes do not need a caption saying *"one rig, four surfaces"*. The viewer can count to four.

**Test:** Cover the string with your thumb. If the animation still makes the point, delete the string.

### 2. Slogan formulas and LLM cadence?

Cut—or replace with a plain statement—any line using these synthetic templates:

- **Binary antithesis (`X, not Y` / `Not X. Y.` / `Less X, more Y`)**
  - Bad: *"change one number, not the coordinates"*
  - Bad: *"texture, not photorealism"*
  - Why it fails: sounds like a pitch deck, and usually argues against a strawman the viewer never raised.
- **Compressed couplets (`one X, any/N Y`)**
  - Bad: *"one API, any picture"*
  - Bad: *"one rig, four surfaces"*
  - Bad: *"one track, five consumers"*
  - Why it fails: manufactured slogan symmetry, especially jarring when repeated in the same film.
- **Colon punchlines and staccato fragment stacks (`X: free` / `A. no B. no C.`)**
  - Bad: *"dark mode and reduced motion: free"*
  - Bad: *"plain TypeScript. no JSX. no config."*
  - Why it fails: keynote-slide cadence; stacks negative claims instead of showing the work.
- **Empty marketing verbs and intensifiers**
  - Cut *effortlessly, seamlessly, powerful, blazing, unlock, supercharge, craft, elevate, reimagine*.

When a fact genuinely needs stating, say it flatly:
- *"0 bytes of JavaScript"*
- *"58 KB, one file"*
- *"Plays in `<img>`"*
- *"1 line changed in `sales.ts`, 15 in `sales.svg`"*

### 3. Answering an unasked question or carrying scar tissue?

- **Unasked reassurance:** Copy like *"stays crisp at any zoom"* or *"no runtime dependencies needed"* answers a worry the viewer arrived without—and plants it.
- **Defensive / scar-tissue copy:** Strings that rule out a failure instead of describing behavior (*"never breaks in dark mode"*, *"always stays aligned while moving"*). Let the scene simply work.

### 4. Broken sibling grammar?

Read labels across a group together, never in isolation.

- Bad grid: `@svjeez/mermaid`, `@svjeez/geo`, `@svjeez/math`, `@svjeez/charts`, `@svjeez/code`, `@svjeez/dom · filmed react`, `one rig, four surfaces`.
- Five tiles carry bare package names; one sprouts a `· subtitle` explaining itself; the last drops the package name for a tagline.

**Rule:** Sibling tiles share one grammatical form. If a row labels packages, every tile carries a package name (or the outlier does not belong in that grid). If one tile needs a subtitle to be understood, fix what the tile shows instead of bolting on text.

### 5. Already on screen?

If the filename (`sales.ts`), visible code token, bar readout (`12k`, `18k`, `9k`, `22k`), or UI state already states the thing, cut the extra label or legend.

**Cut the node if nothing is left.** Never keep a `header()` slot, subtitle, or footer `<text>` just because another shot had one.

## What survives

Copy earns screen time when the viewer genuinely cannot infer it from the picture:

- **Concrete identifiers:** filenames (`sales.ts`), package names (`@svjeez/geo`), commands (`npm i svjeez`), code tokens.
- **Invisible facts:** file size (`58 KB`), runtime cost (`0 bytes JS`), embed target (`<img src="film.svg" />`), build-measured diff counts.
- **Direct labels on ambiguous parts:** naming a bar, node, or state (`Q1..Q4`, `total 61k`, `hit`, `miss`, `LIGHT`, `DARK`) right beside the geometry.
- **Plain opener, chapter pivots, and closer:** when a film needs literal framing so a first-time viewer knows what the video is about (*"this whole film is one svg"*, *"Why models repeat the same idea"*). One short clause per slide, zero cleverness.
- **Invisible-cause act subtitles (multi-act explainers):** one quiet line naming the non-visual mechanism behind a geometric shift (e.g. *"RLHF compresses wide pre-training into one peak"*), only when the picture alone cannot name the cause.

## Reading budget

People read slower while things move.

- Keep title cards to **3–7 words**.
- Hold settled text for at least **0.4s per word** (minimum ~1.5s for a short line) before exiting.
- Never drop a new sentence onto the screen at the exact moment a complex animation demands the eye. Land the short label, pause, then run the move—or run the move, pause, then land the fact.

## Working style

- Always read strings beside `sheet.png`. Redundancy is invisible when reading `.ts` source alone.
- Cut whole clauses or whole `text()` calls rather than trimming a word or two.
- When auditing a scene, report each failing string as `file:line` — current text → `cut` or plain rewrite — and name the rung it failed. Leave passing strings alone.
