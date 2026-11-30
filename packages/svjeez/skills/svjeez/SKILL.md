---
name: svjeez
description: Author, check, and render svjeez animated SVG scenes in TypeScript (one self-contained SVG with zero runtime JS). Use when creating or editing svjeez scenes, debugging timing or `svjeez check` diagnostics, rendering frame sheets or MP4/WebM video, filming a live React/Svelte/HTML UI with `@svjeez/dom`, drawing charts, diagrams, Mermaid, math, code, maps, or icons, or wiring Vite, Astro, OG cards, live-editor sessions, or the single-file CLI binary.
---

# svjeez

Compiles a TypeScript scene into one self-contained animated SVG (CSS keyframes + SMIL where geometry/filters animate, zero runtime JS), plus PNG frame sheets and MP4/WebM video.

## Authoring loop

Follow these steps in order. A scene is **done** only when `svjeez check` reports **0 errors and 0 warnings** and you have **visually inspected `sheet.png`** and confirmed the layout, legibility, and motion match the intent.

1. **Write the scene.** Author plain `.ts` modules (no JSX). Default-export `scene(options, (canvas) => tree)` with a full-canvas background `shape({ geometry: canvas.rect, fill: theme.background })`, a `tokens({ light, dark })` theme, and `loop: false` for one-shot animations. See [examples/basic.ts](examples/basic.ts).
2. **Check the model.** Run `svjeez check <file>` (fast, no browser). Use `--at 0,1.5,3` to inspect boxes, opacity, fills, and active lanes at specific times. Fix every error and warning (`--fail-on warning` enforces zero warnings).
3. **Check rendered pixels.** Run `svjeez check <file> --browser` to measure rendered text bounds, overlap, and contrast in headless Chromium.
4. **Inspect frames.** Run `svjeez frames <file> --sheet --out <dir>` and view `<dir>/sheet.png`. Passing `check` verifies constraints, not composition or visual timing. Use the companion `svjeez-taste` skill for what to show, copy, framing, motion restraint, and reviewing `sheet.png`.
5. **Emit the output.** Run `svjeez svg <file> --out scene.svg` (or `svjeez video <file> --out scene.mp4`).
6. **Measure playback (optional, for long or heavy scenes).** Run `svjeez perf <file>` to play the scene in headless Chromium across its whole duration and report fps, p95 frame time, dropped frames, and the slowest stretch. `check` only predicts filter cost (see Performance); add `--fail-under 50` to gate on measured fps.

## Mental model

- **Scene contract:** `scene({ size: [w, h], title, desc?, duration?, theme?, loop?, still?, markers? }, (canvas) => child)`. `size` (inline `[w, h]` or `as [number, number]`) and `title` are required. `duration` must be `> 0` (or omitted when the root is `sequence({ when: span(0, n) }, ...)`). `canvas` is a `Bounds` (`x, y, width, height, size, center, rect`). Callbacks return one element or an array of elements.
- **Nodes only:** Every element comes from a lowercase factory: `shape`, `text`, `run`, `group`, `picture`, `arrow`, `slot`, `shader`, `stack`, `grid`, `center`, `align`, `sequence`, `series`, `rig`. Factories with optional props (`group`, `stack`, `center`, `align`, `series`, `run`) can be called as `fn(children)` or `fn(props, children)`. Text lives inside `text({ font, size, fill }, ...)`; inline styled spans use `run(...)` inside `text(...)`. Every `shape()` needs `fill` or `stroke`; `rule: "evenodd"` cuts holes in `merge(outer, inner)`.
- **Fonts are explicit:** There is no default or inherited font. Pass a `Font` or `FontFamily` (from `font()` or `@svjeez/fonts`) to every `text()`. Load every weight/italic you use; missing glyphs are a build error.
- **Colors are hex or tokens:** Pass `#rgb`, `#rrggbb`, `#rrggbbaa`, or `tokens({ light, dark })` values (passed as `scene({ theme })` so light/dark CSS variables emit). Derive shades with `mix(from, to, progress)` (0 gives `from`, 1 gives `to`) and `alpha(c, 0..1)`. Use `scheme: "light" | "dark"` to show a node in one scheme only.
- **Textures, layers, `"none"`, relief:** `noise({ frequency, seed, stops, octaves?, type?, stitch?, rotate? })` is a fill (on `shape()` and `text()`) or `shape()` stroke that maps noise through a color ramp (tokens work; animate `frequency` with a track). A `shape()` `fill` or stroke `paint` also takes layers painted bottom to top: `[gradient, { paint: noise(…), blend: "multiply", opacity: 0.4 }]`; a layer's `effects` (e.g. `[emboss()]`) light that layer alone. `rotate` turns stretched grain like `frequency: [0.09, 0.7]` along a limb without turning the shape. Painting `"none"` leaves out the node or stroke. `effects: [emboss({ light: { azimuth, elevation }, depth })]` raises the node's shape.
- **Gradients:** `linear({ from, to, stops })` or `linear({ angle, stops })` (box-relative); `radial({ center, radius, stops })` (`[rx, ry]` for an ellipse) or `radial({ center?, fit?, shape?, stops })` (`shape: "ellipse"` stretches to the box, with `fit: "cover" | "contain"`). An ellipse's radius ratio and vertical center can't animate.
- **Coordinates:** Top-left origin `[0, 0]`, y down. `offset` moves the node's own `[0, 0]` (`circle(r)` is centered); `at` + `anchor` pins its bounding box (`top-left`, `top`, `top-right`, `left`, `center`, `right`, `bottom-left`, `bottom`, `bottom-right`; `text()` also accepts `baseline-*`). Use `at` or `offset`, never both.
- **Layout containers:** `stack` (`direction`, `gap`, `align`, `justify: "start" | "center" | "end" | "spread" | fn`, `padding`, `width`, `height`), `grid` (`columns`, `gap`), `center`, and `align` (`to`, `place`, `inset`) place children. Omit `at`/`offset` on layout children; nudge via `motion: { offset }`. Still `scale`/`rotate`/`skew` count at any depth: a box is what its transformed contents cover, and a container places a child's box as its own transform shows it (`origin` not `{ frame }`), so `group({ scale: 0.5 }, big)` fits a `grid` cell; animated ones and `motion` layers don't. `group({ width, height })` fixes its box on that axis from its own `[0, 0]` (content may spill; an unset axis is measured), so hand-drawn rows sit on a fixed pitch in a `stack`. `stack`, `grid`, `center`, and `slot` accept backdrop props (`fill`, `stroke`, `radius`, `padding`); `group` does not. Arrays flatten into parent layouts.
- **Transforms, clips, and refs:** `rotate`, `scale`, `skew` pivot around `origin` (default `"center"`, `[x, y]` from box top-left, `"at"`, `"own"`, `{ own: [x, y] }`, or `{ frame: [x, y] }` in parent space). `rect(w, h)` is top-left anchored unless `anchor: "center"`; `circle`/`ellipse` are centered. `clip` and `mask` use the node's own frame: `moved(circle(r), own.center)`. `ref()` names a node so `arrow` or `align` can read `.center`, `.left`, `.right`, `.top`, `.bottom`, `.topLeft`, `.side(edge, t)`, `.part(key)`.
- **Components and context:** Use plain functions `(props) => Child` or `component({ name, props?, render })` for a minify-stable name and optional Standard Schema validation (`ComponentIdentity` adds `id`/`key`). Share implicit values with `context(defaultValue)` (`Ctx.provide(value, () => ...)` and `Ctx.read()`).
- **Drawing organic shapes:** Prefer these to hand-written Béziers. `brush(points, [8, 1], { samples })` is a filled stroke whose width tapers along it (`brush.at(points, width, share)` reads `{ point, angle, width }`). `limb(root, [a, b], target, { bend })` returns joint points bent toward `bend` (`1` right, `-1` left); feed to `brush` with `sampled((t) => brush(limb(...), w, { samples: 8 }), span)` for organic bending. Rigid moving chains use `rig({ root, bones, reach, when, bend, bone, joint, aim })`: each bone draws once and each joint gets one rotate track (`limb.pose` matches `rig` for light cones or shadows). `scatter(shape, { along, count, angle, alternate, jitter, seed })` merges copies along a path; `scatter.each` returns unmerged copies. `polygon` and `line` take points or an array.

  | What | Cost in the SVG |
  |---|---|
  | Straight 2-point `brush` | 1 sample, 4 curves (about 0.3 KB scene) |
  | Bent `brush` (4 points) | 24 samples; about 2 KB static |
  | Animated brush, 20 keyframes | `samples: 4` 9.7 KB, `8` 15 KB, `12` 20 KB, `24` 37 KB, `48` 70 KB |
  | `scatter` of 50 copies | `circle` shape 4.6 KB, `polygon` shape 1.4 KB |
  | `rig`, 2 bones, animated | 2.5 KB: one rotate track per joint (vs 15 KB for `sampled` `brush`) |

- **Geometry and determinism:** `polar(radius, deg, about?)` gives a point at an angle (degrees clockwise from +x, as `rotate` turns). Geometry builders take plain numbers; animate geometry with `track(geomA).to(geomB, span)`. Use `random(seed)` for repeatable randomness.

## Timing

Timing is where most scene errors occur. Every span and track obeys strict clock rules. See [examples/timing.ts](examples/timing.ts) and [examples/morph.ts](examples/morph.ts).

### Clocks, `sequence`, and `series`

- Every `span` is in seconds on the clock of its nearest enclosing `sequence` (root clock = scene). Nested `sequence` offsets add: `span(0.5, 1)` inside `sequence({ when: span(2, 6) })` inside `sequence({ when: span(1, 3) })` runs at `3.5s..4.5s`.
- Nothing may run past its clock's end, and one `Track` cannot be read on two different clocks.
- `sequence({ when: span(s, o) }, children)` shifts children by `s` with length `o`; `span(s)` runs to scene end. `sequence({ clock: clock("name", span(s, o)) }, children)` plays on a page-driven clock (`svjeez/page`).
- `series({ gap: g }, children)` plays children sequentially (`g` seconds between; negative overlaps). Each child must have `sequence({ when: span(0, length) }, ...)` at its root—start at `0`. `durationOf(el)` reads its total length.

### `span` arithmetic

| Expression | Result `[start, duration]` | End | Notes |
|---|---|---|---|
| `span(1, 2)` | `[1, 2]` | `3` | Interval; `span(2)` is open (`end = Infinity`) |
| `span(1, 2).shift(0.5)` | `[1.5, 2]` | `3.5` | Shift start by `dt` |
| `span(1, 2).next(1)` | `[3, 1]` | `4` | Starts where this span ends |
| `span(1, 2).next(1, 0.5)` | `[3.5, 1]` | `4.5` | Gap `0.5s` (`-0.5` overlaps to `[2.5, 1]`) |
| `span(1, 2).chain(0.5, 1)` | `[1, 2]`, `[3, 0.5]`, `[3.5, 1]` | `4.5` | This span plus back-to-back lengths |
| `span(1, 2).cascade(3, 0.2)` | `[1, 2]`, `[1.2, 2]`, `[1.4, 2]` | `3.4` | Same length, staggered by `step` |
| `span(1, 2).distribute(3, 0.5)` | `[1, 0.5]`, `[1.75, 0.5]`, `[2.5, 0.5]` | `3` | First starts at `start`, last ends at `end` |
| `span(0, 4).pace([1, 2, 1])` | `[0, 1]`, `[1, 2]`, `[3, 1]` | `4` | Proportional lengths; `{ gap: 0.5 }` gives `0.75, 1.5, 0.75` |

Read a track's last step span with `t.span`, and when it hits a value with `t.timeAt(value)`.

### Tracks, `track.keyframes`, and derived values

- `track(initial)` is immutable; `.to(value, span, { curve? })` and `.set(value, span)` return new tracks (default curve `ease.out`, string tracks `ease.linear`). Steps cannot overlap.
- `track.keyframes([[t0, v0], [t1, v1, curve?], ...])` takes strictly increasing absolute times and returns a `Track`.
- `.repeat(n)` plays `n` back-to-back runs. `.rewind(duration, { curve? })` winds back over the **last `duration` seconds of the scene**. `.loop(period, { phase? })` repeats `[0, period)` (`period >= motion end`, divides `duration`).
- Derived values: `t.map(fn, { tolerance? })`, `t1.with(t2).map((a, b) => ...)`, `track.map(val, fn)` (plain or track), `t.window(low, high)` / `track.window(t, low, high)` (0..1 progress). Move points as one track: `track([0, 0]).to([0, -55], s)`.
- `ease` presets: `linear`, `in`, `out`, `inOut`, `pop`, `hold`, `steps(n)`, `bezier(x1, y1, x2, y2)`, `spring({ stiffness?, damping?, mass? })`, `at(curve, progress)`. `ease.spring()` lets `span(start)` infer settle duration.

### Visibility, `enter` / `exit`, and `loop` / `still`

- Bare nodes are visible from `0s`. `enter(span, { from?, curve? })` starts hidden and enters; `exit(span, { to?, curve? })` hides before end. Compose layers with `motion: [layerA, cond && layerB]`. Other layers: `ride`, `wiggle`, `sampled`, `sampled.all`.
- `loop` defaults to `true`. Set `loop: false` for one-shots, or return every property to `0s` with `exit()`/`.rewind()`.
- `still` sets the `prefers-reduced-motion: reduce` frame (default `0.85 * duration`, or `false`). Hidden `group`s held at `opacity: 0` cost nothing (filters included) unless `still` shows them.
- `markers: { handoff: 4.5 }` names moments for `frames --times` and `check --at/--times`.

### `morph` and `morph.between`

- `morph(before, after, when, opts?)` and `morph.between(states, spans, opts?)` blend between trees. Give changing parts stable `key`s (`stagger`, `each`, `enter`, `exit`, `curve`).
- Shared elements across shots: `series({ gap: -0.6, share: "horizon" }, [sequence(...), sequence(...)])` tweens matching `key`s across the seam.

## Core API surface (`svjeez`)

| Group | Exports |
|---|---|
| Scene & nodes | `scene`, `group`, `shape`, `text`, `run`, `picture`, `arrow`, `slot`, `shader` |
| Layout & refs | `stack`, `grid`, `center`, `align`, `ref` |
| Components & state | `component`, `context`, `random` |
| Geometry builders | `rect`, `circle`, `ellipse`, `arc`, `line`, `polygon`, `path`, `spline` |
| Drawing | `brush`, `limb`, `rig`, `scatter` |
| Geometry ops & measure | `moved`, `rotated`, `scaled`, `mirrored`, `merge`, `around`, `reversed`, `subtract`, `bounds`, `length`, `pointAt`, `along` |
| Color, paint & effects | `tokens`, `mix`, `alpha`, `linear`, `radial`, `pattern`, `noise`, `blur`, `shadow`, `adjust`, `displace`, `emboss` |
| Time & motion | `span`, `clock`, `track`, `ease`, `enter`, `exit`, `ride`, `sampled`, `wiggle`, `sequence`, `series`, `durationOf`, `morph` |
| Text & fonts | `font`, `count`, `numeral`, `typed` |

Subpaths: `svjeez/render` (`emitSvg`, `check`, `describe`, `RULES`, `SceneError`, `expand`, `isScene`, `valueAt`, `drawList`, `boxesOf`, `costOf`, `validateSvg`), `svjeez/type-errors` (`typeErrors`), `svjeez/params` (`param`, `defaults`, `parse`), `svjeez/frames` (`renderFrames`, `openScene`, `checkPixels`, `measurePerf`, `formatPerf`), `svjeez/page` (`mount`, `player`, `scrolled`, `pointer`, `hovered`, `seen`, `restyle`, `seek`, `loopLength`), `svjeez/canvas` (`drawCanvas`, `preload`).

- **`count` / `typed`:** `text({ font, size, fill }, count(track, { format: numeral({ decimals: 2, suffix: " km" }) }))` and `typed(stringTrack, { by: "chars" | "words", caret })`. Gate `caret: { opacity: track(0).set(1, span(firstKeystroke)) }` to avoid `visible-at-zero`.
- **`param` (`svjeez/params`):** `export const params = { gap: param.number(40, { min: 10, max: 80 }) }` (or a Standard Schema) and default-export `(values) => scene(...)`. Pass `--param key=value` or `--params file.json`.
- **`picture`:** `picture.from(bytesOrSvg)` / `picture.load(path)` / `picture.ref(href, size)` produce `PictureData`; pass `{ src }` to `picture({ src, ... })`.
- **`shader`:** Needs `typegpu` + `unplugin-typegpu` and `svjeez/page` `mount`; `svg`/`frames` render fallback children.

## CLI

Every scene command accepts `--params data.json` and `--param key=value`. On Node, `.ts` files load through `tsx` when installed.

| Command | Use |
|---|---|
| `svjeez check <file>` | Static model + TS check (`--browser`, `--at 0,1.5`, `--times`, `--format json|text`, `--fail-on error|warning`, `--json`, `--color-scheme`) |
| `svjeez frames <file>` | Render PNG frames (`--sheet`, `--columns`, `--count 6`, `--times 0,1`, `--scale 2`, `--out dir`, `--color-scheme`, `--background`) |
| `svjeez perf <file>` | Playback smoothness in headless Chromium (`--ms 3000`, `--windows 4`, `--fail-under <fps>`, `--json`, `--color-scheme`) |
| `svjeez svg <file>` | Emit self-contained SVG (`--out file.svg`, `--json`) |
| `svjeez video <file>` | Encode MP4/WebM via `@svjeez/video` (`--out`, `--format`, `--fps`, `--loops`, `--quality`, `--pages`, `--scale`, `--background`, `--preview`) |
| `svjeez dev <file>` | Live-reloading preview server with scrubber (`--port 5173`, `--out`) |
| `svjeez skill` | Print `SKILL.md` (`--install [--dir .claude/skills]`) |
| `svjeez version` | Print installed version |

## Performance

Filters (`effects`, `noise()` fills/textures) re-raster whenever they change; `noise`, `emboss`, and rotated textures cost most. Keep filtered layers still, avoid scale/rotate/skew above filters, avoid full-frame motion over filtered layers, and measure with `svjeez perf <file>`.

## Check rule codes

All 21 codes from `RULES`:

| Code | Fix |
|---|---|
| `type-error` | Fix the TypeScript prop/value type (check inline `size: [w, h]` tuples). |
| `compile-error` | Follow the `SceneError` message (bad span/clock, unkeyed morph, missing font/glyph, layout child with `offset`/`at`). |
| `compile-warning` | Fix the warning reported on an input `.svg` file/string. |
| `never-visible` | Raise `opacity`/scale above `0` at some time, uncover the node, enlarge its clip, or remove it. |
| `zero-size` | Give the geometry, text, or image a positive width and height, or remove it. |
| `off-canvas` | Move the node inside the canvas bounds (or grow `size`), or remove it. |
| `text-overflow` | Move text inside the canvas, shorten it, add `width` to wrap, or reduce `size`. |
| `overlap` | Separate overlapping `text()` nodes (or opaque shapes covering text), or hide one while the other shows. |
| `missing-glyph` | Switch to a font with those characters, or remove unsupported glyphs. |
| `whole-font` | Info only: load a TTF with TrueType outlines, or pass `subset: false` to accept it. |
| `low-contrast` | Pick theme tokens with sufficient contrast against the flat background in **both** light and dark schemes, or enlarge text. |
| `loop-seam` | Set `loop: false` for one-shots, or return entering/moving nodes to their `0s` state with `exit()` / `.rewind()`. |
| `visible-at-zero` | Start opacity/scale tracks hidden (`enter()`), animate `fillOpacity` after `draw`, or gate `typed` caret opacity. |
| `nothing-enters` | Info only: add `enter()` if the scene builds up; ignore for pure-motion loops. |
| `wasted-motion` | Start the track at its value when the node first becomes visible (or stop animating after it leaves). |
| `static` | Animate at least one property within `duration` (`duration: 0` is rejected). |
| `moving-filter` | Keep filtered/textured layers still, move transforms below filters, keep full-frame motion off filtered layers. |
| `moving-box` | Place the `group()` with `offset` instead of `at`/`anchor`, or move children in an inner `group()`. |
| `layout-overlap` | Increase `stack()`/`grid()` `gap` or reduce the child's `motion` offset/scale/rotation. |
| `word-cut` | Widen `text({ width })` or reduce `size` so long words fit on one line. |
| `approximate` | Avoid `blur` below `1.5` units or accept the noted approximation. |

## Companion modules

| Package | Reach for it when… | Reference |
|---|---|---|
| `@svjeez/fonts` | Loading Google Fonts (`google`, `google.family`), caching fonts offline, or stroke handwriting. | [modules/fonts.md](modules/fonts.md) |
| `@svjeez/charts` | Plotting numeric data on x/y axes: grouped `bars`, `line`, `area`. | [modules/charts.md](modules/charts.md) |
| `@svjeez/code` | Syntax-highlighted code listings, typing code in, morphing diffs, highlights. | [modules/code.md](modules/code.md) |
| `@svjeez/diagrams` | Auto-laid-out `flowchart`, `sequence`, `stateMachine`, `tree`, `lanes`, `pie`, `gantt`, etc. | [modules/diagrams.md](modules/diagrams.md) |
| `@svjeez/mermaid` | Turning Mermaid text into a themed, animated svjeez diagram. | [modules/mermaid.md](modules/mermaid.md) |
| `@svjeez/icons` | Placing, stroking, drawing, or recoloring Tabler or Lucide vector icons. | [modules/icons.md](modules/icons.md) |
| `@svjeez/math` | Typesetting formulas (`\textcolor`/`\cssId` morphs), `plane()`, axes, compass constructions. | [modules/math.md](modules/math.md) |
| `@svjeez/tab` | Guitar tablature with rhythm, chord names, per-note highlights, edit tools and page playback. | [modules/tab.md](modules/tab.md) |
| `@svjeez/geo` | Projecting GeoJSON/TopoJSON flat maps, dot maps, routes, or rotating Earth globes. | [modules/geo.md](modules/geo.md) |
| `@svjeez/dom` | Filming an existing HTML, React, or Svelte UI in headless Chromium into an animated SVG. | [modules/dom.md](modules/dom.md) |
| `@svjeez/gpu` | Showing scenes as TypeGPU textures in a 3D WebGPU scene, sharp at any distance and angle. | [modules/gpu.md](modules/gpu.md) |
| `@svjeez/video` | Encoding a finished scene/SVG to MP4 or WebM video via headless Chromium WebCodecs. | [modules/video.md](modules/video.md) |
| `@svjeez/vite` | Importing scenes in a Vite app so they ship as static SVG assets. | [modules/vite.md](modules/vite.md) |
| `@svjeez/astro` | Embedding scenes in Astro pages and generating per-route `og:image` cards. | [modules/astro.md](modules/astro.md) |
| `@svjeez/og` | Authoring 1200×630 `ogScene` link-preview cards and rasterizing to JPEG/PNG/WebP. | [modules/og.md](modules/og.md) |
| `@svjeez/dev` | Tuning a scene's constants in a local editor that writes each kept change back to the file. | [modules/dev.md](modules/dev.md) |
| `@svjeez/live` | Building an editor, MCP server, or CLI that edits scenes by `id`. | [modules/live.md](modules/live.md) |
| `@svjeez/bin` | Running standalone `svjeez` single-file binary (`svjeez init`, `svjeez browser install`). | [modules/bin.md](modules/bin.md) |
