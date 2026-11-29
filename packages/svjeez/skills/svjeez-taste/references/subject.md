# What to show

Most animated SVGs fail at storyboarding, before layout, color, or easing enter the picture. Showing the wrong thing forces headlines and cards to compensate.

## One concrete event per shot

Show a **specific thing happening**, rather than a catalog of features.

- Weak: a 7-card grid trying to prove breadth all at once (`mermaid`, `geo`, `math`, `charts`, `code`, `dom`, `pelican`). Each tile gets shrunk to thumbnail size, nothing has room to land, and the frame reads like a brochure.
- Strong: pick the 1–3 strongest demos and give each its own full beat, or cut between single-subject shots (1.5–2.5s each) so the viewer actually watches each thing work.

Ask of every shot: **what changes between its first frame and its last frame?** If the answer is "several cards fade in," you built a slide, not an animation.

## Show cause and effect

The sharpest product animations pair a **cause** with its **effect** in the same frame:

- One value changes in `sales.ts` (`9` → `31`) → the bar grows, the accent moves to the new maximum, and `total` updates.
- One line of code adds `arrow({ from: app.right, to: api.left })` → the connector draws between the two boxes a beat later.
- One `component()` builds a card inside `grid()` → the same scene renders in `light` and `dark` tokens.
- One spring track drives a coil, a `morph()`, ref-attached `arrow()`s, and a `count()` readout in lockstep.

Cause and effect make slogans redundant. Once the viewer sees A cause B, a headline explaining "reactive" or "automatic" adds zero information.

## Real artifacts, aggressively simplified

Adapted from Benji Taylor's *Stageshow* rule: **it should read as real, stripped down to only what the viewer needs.**

- **Avoid "Too Much":** pasting a 35-line file with imports, boilerplate types, helper wrappers, or a dense dashboard full of fake numbers. Cut everything that does not participate in the change. Keep 5–12 lines of code or 3–5 visual elements—the smallest snippet that still looks unmistakably real.
- **Avoid "Wireframe":** replacing content with gray placeholder bars and generic labels (`Item 1`, `Box A`, `Lorem`, `Feature`). Use concrete, believable domain names (`sales`, `Q1..Q4`, `push`, `tests?`, `ship`, `cache hit`, `Frankfurt → Tokyo`).
- **The sweet spot:** 3–7 real domain details carrying the story; quiet, minimal structure around them.

## Match the form to the claim

Do not default to "code left, bordered card right" or "grid of cards" for every point:

| Claim | Form that proves it | Avoid |
|---|---|---|
| Data drives layout | Live edit in a short snippet → immediate `morph()` beside it | Giant headline explaining data-driven layout |
| Multi-step flow | Nodes and `arrow()`s drawing in execution order along one axis | Three identical feature cards |
| State change or derivation | `morph()` in place so shared keyed parts visibly move | Side-by-side static "Before" and "After" boxes |
| Output format (one SVG in `<img>`) | Open from `<img src="film.svg" />`, expand into the stage, fold back | Bullet list saying "zero JS, works in img" |
| Filmed app UI | Real `@svjeez/dom` recording stepping through 2–3 states | Tiny screenshot trapped inside a grid tile |
| Module breadth | Focused single-subject cuts, or at most a 2×2 staged montage | 6–8 tiny bordered tiles competing on one canvas |

## Earn every guest element

Mascots, cursors, window chrome, and badges must do physical work in the shot:

- If a mascot hops onto a card to trigger a state change, points the viewer's eye, or bridges a cut, it earns its pixels.
- If a mascot sits passively on the top-right corner of a card while something unrelated happens on the left, cut it from that shot.
- If a macOS traffic-light title bar does not reinforce "this is a file / browser window," drop the chrome and let the graphic own the canvas.

## Cut redundant shots

Every shot in a film must introduce **one new idea** the earlier shots have not already proved. If two shots both show "edit TypeScript on the left, graphic updates on the right" without a meaningfully different payoff, merge them or cut the weaker one.
