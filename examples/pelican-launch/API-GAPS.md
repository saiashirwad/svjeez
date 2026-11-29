# API gaps found while making the Claude Pelican 1 film

Each entry says what the film needed and what changed in svjeez. The example scenes in this folder use the fixed APIs; there are no raw SVG strings left in `textures.ts`.

## Fixed in this branch

| # | Gap | Fix |
|---|---|---|
| 1 | No noise or texture paint; paper, plumage and stains were raw `feTurbulence` strings in `picture()` | `noise({ frequency, seed, stops, octaves?, type?, stitch? })` paint. `frequency` animates (SMIL on `baseFrequency`); ramp stops take tokens and alpha. |
| 2 | No lighting; lace, glaze and paper tooth couldn't read as raised | `emboss({ light?, depth?, radius?, color?, specular? })` effect, lighting the node's own alpha. |
| 3 | `origin` couldn't name the node's own `[0, 0]`; an offset + scale group flew off-screen | `origin: "own"` and `{ own: [x, y] }`. SKILL.md now says `{ frame }` is in the parent's coordinates. |
| 4 | Keys from two `.map()` lists in one parent collided | Lists may reuse keys, React-style. Written keys stay as written; only a real collision gets an internal name, and an ambiguous `part(key)` throws naming the candidates. Across morph states the internal name is chosen over all states at once, so a list's node pairs with itself. |
| 5 | `dash` with `draw` | **My report was wrong:** dashed `draw`/`trim` already worked. The real gap was `dashOffset` with `draw`/`trim`, which now works too. |
| 6 | Rigs solved the pose once per limb | `sampled.all(fn, span, options)` calls `fn` once per time and returns a record of tracks, each simplified on its own. |
| 7 | No "unpainted" value | `"none"` paint: a node with nothing to paint is dropped at build time, without a warning. |
| 8 | `rect()` is corner-anchored while round builders are centered | `rect(w, h, { anchor: "center" })`, and JSDoc on all three builders says where their origin is. |
| 9 | Texture took a clip group + picture + extra shapes per part | Layered paints: `fill: [paint, { paint: noise(...), blend: "multiply", opacity }]`. |
| 10 | `alpha(c, 0)` returned transparent black, so a gradient to it greyed through the middle | Fully transparent results keep the color: `alpha("#FFFDF8", 0)` is `#fffdf800`. |
| 11 | `Stops` type wasn't exported | Exported from `svjeez`. |
| 12 | Feather grain couldn't run along a limb, so the neck and arm clipped a rotated noise rect | `noise({ rotate })` turns the noise field about the box center; the shape stays put. |
| 13 | `emboss` lit the whole node, so the cold-press tooth was a second shape | Layer entries take `effects`: `{ paint: noise(...), effects: [emboss()] }`. |
| 14 | Ramp color space was undocumented | The `stops` JSDoc says stops blend in sRGB, unlike raw `feTurbulence` (linearRGB). |
| 15 | Radial gradients were circles only; vignettes scaled a circle in a group | `radial({ radius: [rx, ry] })` and `radial({ shape: "ellipse", ... })`. |

## Still open (found while building the film's shots)

Bugs, worst first:

- **Source Serif 4 isn't subset.** `text({ font: serif }, "Hi")` embeds ~259 KB of font, while JetBrains Mono subsets to ~1.5 KB. Every shot preview with a `caption()` lands at 300–580 KB because of it; the film pays it once.
- **`emboss` goes dark inside a mirrored group.** `group({ scale: [-1, 1], origin: "own", effects: [emboss()] }, [...])` lights the content as if from behind. The lace shot puts the emboss on an unflipped outer group.
- **`blend` on a `Shape` inside a clipped `Group` doesn't blend with what's behind.** `group({ clip: … }, [shape({ blend: "multiply", fill: noise(...) })])` comes out opaque; the blend has to sit on the clipped group.
- **`motion: { scale }` with `origin` drifts.** `group({ origin: [W / 2, H / 2], motion: { scale: track(1.02).to(1.05, …), offset: … } }, [...])` moved content ~20 px more than the scale explains, exposing the paper edge.
- **`draw` starting at 0 leaves a dot.** Any stroked shape with `draw: track(0).to(1, …)` shows a one-pixel dot at t = 0.

Missing API:

- **Animated blur.** `blur(track(3).to(0, …))` is a `moving-filter`, so "drawing comes into focus" means crossfading a blurred and a sharp copy, doubling the pelican's weight.
- **Texture on a rotating shape.** A `noise()` fill inside a rotating group re-renders every frame, so the vase's clay, the sun's surface and the hills keep their texture still while the painted parts turn. A noise paint with `rotate` animatable in the shape's own frame (or a cached texture) would fix it.
- **Pattern along a path.** `stroke: { paint: pattern(...) }` tiles in straight space; the Greek key band bends each unit onto the arc by hand.
- **Layered paints repeat geometry.** Each layer writes the whole path again instead of a `<use>`; on large `merge(...)` paths that doubles the bytes.
- **Fill rule.** Resolved: `shape({ rule: "evenodd" })` now cuts holes in `merge(outer, inner)`; `subtract(circle(a), circle(b))` also works for rings.
- **`text({ anchor: "baseline-center" })`** is rejected (only `baseline-left`, `baseline`, `baseline-right`).
- **`typed()`** takes one style and one line: coloured code needs `code({ typing: … })`, and streamed multi-line text is one `text()` per line.
- **Video can't render `shader()`.** Out of scope here (the film is SVG only).

## Round 2: composable chapters (Source, Theory, Cartography, odometer, shared horizons)

Fixed in this branch: `series({ share })` (morph across shots, in scene space), output that scales with what's on screen (hidden and looping derived lanes), a static `clip` sizing layout, `numeral({ prefix, suffix })`, `Look` paints taking tracks (rig), rig `joints(phase)` for arrows, and in @svjeez/geo: canvas culling with named pieces, `draw` on routes, `earth.ride()`.

Still open:

- **`typed` and `morph` don't combine.** `morph(code({ typing: … }, "a"), code({ … }, "b"), …)` fails ("can't blend the clip of text()"), so Source hands a typed listing off to a token morph at the same pixels.
- **`share` refuses per-shot animation on the keyed node.** A `draw` on the horizon in one shot is an error, so the blueprint's drawn arcs stay unkeyed decoration.
- **Tex parts inside a morph are nested.** `ref().part("thigh")` fails; it's `part("eq/thigh")`. And a `\cssId{c}` collides with the glyph key of the `c` in `\cos` with an unhelpful error.
- **No public way to read an `Anim<number>` at a time.** `valueAt` rejects derived tracks, so `earth.ride` takes a span and an ease instead of a progress track.
- **No scrolling-window chart.** The odometer's cadence sparkline is a long polyline slid under a clip.
- **Video can't render `shader()`.** Out of scope here (the film is SVG only).

## Round 3: a believable globe

| # | Gap | Fixed |
|---|---|---|
| 1 | A globe facing 10°–26° north or south flooded its whole face with land: a coast a few degrees from the pole folded behind the rim was placed 100°+ apart around the disc, and the straight chord between them cut across it | `globe()` splits far-side edges until each swings at most a few degrees around the centre (sized from `tolerance`), the same split in every frame of a turn. Regression test in `packages/geo/test/geo.test.ts`. |
| 2 | `earth.ride({ ease })` took only a function, unlike every other svjeez curve option | It takes `ease.*` curves too; `easeAt` is exported from `svjeez/render` for companion packages. |
