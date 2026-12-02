# svjeez reference

Detail moved out of [SKILL.md](SKILL.md). Read the section you need.

## Layout containers

- **Layout containers:** `stack` (`direction`, `gap`, `align`, `justify: "start" | "center" | "end" | "spread" | fn`, `padding`, `width`, `height`), `grid` (`columns`, `gap`), `center`, and `align` (`to`, `place`, `inset`) place children. Omit `at`/`anchor` on layout children; nudge via `motion: { offset }`. Still `scale`/`rotate`/`skew` count at any depth: a box is what its transformed contents cover, and a container places a child's box as its own transform shows it (`origin` not `{ frame }`), so `group({ scale: 0.5 }, big)` fits a `grid` cell; animated ones and `motion` layers don't. `group({ width, height })` fixes its box on that axis from its own `[0, 0]` (content may spill; an unset axis is measured), so hand-drawn rows sit on a fixed pitch in a `stack`. `stack`, `grid`, and `center` accept backdrop props (`fill`, `stroke`, `radius`, `padding`); `group` does not. Arrays flatten into parent layouts.

## Mental model details

- **Nodes only:** Every element comes from a lowercase factory: `shape`, `text`, `run`, `group`, `picture`, `arrow`, `stack`, `grid`, `center`, `align`, `sequence`, plus `shader` (`svjeez/fx`) and `rig` (`svjeez/draw`). Factories with optional props (`group`, `stack`, `center`, `align`, `run`) can be called as `fn(children)` or `fn(props, children)`. Text lives inside `text({ size, fill }, ...)` (`font` is a role name such as `"mono"`, default `"sans"`); inline styled spans use `run(...)` inside `text(...)`. Every `shape()` needs `fill` or `stroke`; `rule: "evenodd"` cuts holes in `merge(outer, inner)`.
- **Colors are hex or tokens:** Pass `#rgb`, `#rrggbb`, `#rrggbbaa`, or `tokens({ light, dark })` values (passed as `scene({ theme })` so light/dark CSS variables emit). Derive shades with `mix(from, to, progress)` (0 gives `from`, 1 gives `to`) and `alpha(c, 0..1)`. Use `scheme: "light" | "dark"` to show a node in one scheme only.
- **Coordinates:** Top-left origin `[0, 0]`, y down. `at` (default `[0, 0]`, so `anchor` alone is fine) says where a point of the node goes; `anchor` says which: `origin` (default: the node's own `[0, 0]`, so `circle(r)` is centered on `at`, `rect(w, h)` has its corner there, and a `text()` starts on its baseline as in SVG) or a point of its bounding box (`top-left`, `top`, `top-right`, `left`, `center`, `right`, `bottom-left`, `bottom`, `bottom-right`; `text()` also accepts `baseline-*`). A box point places the bounds, so a `code()` whose split drops its first column shifts: use the default to place a node's own `[0, 0]`. Motion goes in `at: track(...)` or a `motion` layer's `offset`; `moved()` shifts geometry.

## Textures, layers, `"none"`, relief

- **Textures, layers, `"none"`, relief** (`import { noise, pattern, emboss, displace } from "svjeez/fx"`)**:** `noise({ frequency, seed, stops, octaves?, type?, stitch?, rotate? })` is a fill (on `shape()` and `text()`) or `shape()` stroke that maps noise through a color ramp (tokens work; animate `frequency` with a track). A `shape()` `fill` or stroke `paint` also takes layers painted bottom to top: `[gradient, { paint: noise(…), blend: "multiply", opacity: 0.4 }]`; a layer's `effects` (e.g. `[emboss()]`) light that layer alone. `rotate` turns stretched grain like `frequency: [0.09, 0.7]` along a limb without turning the shape. Painting `"none"` leaves out the node or stroke. `effects: [emboss({ light: { azimuth, elevation }, depth })]` raises the node's shape.

## Gradients

- **Gradients:** `linear({ from, to, stops })` or `linear({ angle, stops })` (box-relative); `radial({ center, radius, stops })` (`[rx, ry]` for an ellipse) or `radial({ center?, fit?, shape?, stops })` (`shape: "ellipse"` stretches to the box, with `fit: "cover" | "contain"`). An ellipse's radius ratio and vertical center can't animate.

## Transforms, clips, and refs

- **Transforms, clips, and refs:** `rotate`, `scale`, `skew` pivot around `origin` (default `"center"`, `[x, y]` from box top-left, `"at"`, `"own"`, `{ own: [x, y] }`, or `{ frame: [x, y] }` in parent space). `rect(w, h)` is top-left anchored unless `anchor: "center"`; `circle`/`ellipse` are centered. `clip` and `mask` use the node's own frame: `moved(circle(r), own.center)`. `ref()` names a node so `arrow` or `align` can read `.center`, `.left`, `.right`, `.top`, `.bottom`, `.topLeft`, `.side(edge, t)`, `.part(key)`.

## Components

- **Components:** Use plain functions `(props) => Child` or `component({ name, props?, render })` for a minify-stable name and optional Standard Schema validation (`ComponentIdentity` adds `id`/`key`). A component also scopes the ids written inside it (`Card({ id: "a" })` makes `"a/title"`) and is what `@svjeez/live` lists for editing; a plain function has neither. Pass shared values as props or close over them.

## Drawing organic shapes

- **Drawing organic shapes** (`import { brush, limb, rig, scatter } from "svjeez/draw"`)**:** Prefer these to hand-written Béziers. `brush(points, [8, 1], { samples })` is a filled stroke whose width tapers along it (`brush.at(points, width, share)` reads `{ point, angle, width }`). `limb(root, [a, b], target, { bend })` returns joint points bent toward `bend` (`1` right, `-1` left); feed to `brush` with `sampled((t) => brush(limb(...), w, { samples: 8 }), span)` for organic bending. Rigid moving chains use `rig({ root, bones, reach, when, bend, bone, joint, aim })`: each bone draws once and each joint gets one rotate track (`limb.pose` matches `rig` for light cones or shadows). `scatter(shape, { along, count, angle, alternate, jitter, seed })` merges copies along a path; `scatter.each` returns unmerged copies. `polygon` and `line` take points or an array.

  | What | Cost in the SVG |
  |---|---|
  | Straight 2-point `brush` | 1 sample, 4 curves (about 0.3 KB scene) |
  | Bent `brush` (4 points) | 24 samples; about 2 KB static |
  | Animated brush, 20 keyframes | `samples: 4` 9.7 KB, `8` 15 KB, `12` 20 KB, `24` 37 KB, `48` 70 KB |
  | `scatter` of 50 copies | `circle` shape 4.6 KB, `polygon` shape 1.4 KB |
  | `rig`, 2 bones, animated | 2.5 KB: one rotate track per joint (vs 15 KB for `sampled` `brush`) |

## Geometry and determinism

- **Geometry and determinism:** `polar(radius, deg, about?)` gives a point at an angle (degrees clockwise from +x, as `rotate` turns). Geometry builders take plain numbers; animate geometry with `track(geomA).to(geomB, span)`. Use `random(seed)` for repeatable randomness.

## Timing extras

### `span` arithmetic

| Expression | Result `[start, duration]` | End | Notes |
|---|---|---|---|
| `span(1, 2)` | `[1, 2]` | `3` | Interval; `span(2)` is open (`end = Infinity`) |
| `span(1, 2).shift(0.5)` | `[1.5, 2]` | `3.5` | Shift start by `dt` |
| `span(1, 2).chain(0.5, 1)` | `[1, 2]`, `[3, 0.5]`, `[3.5, 1]` | `4.5` | This span plus back-to-back lengths |
| `span(1, 2).distribute(3, 0.5)` | `[1, 0.5]`, `[1.75, 0.5]`, `[2.5, 0.5]` | `3` | First starts at `start`, last ends at `end` |
| `span(0, 4).pace([1, 2, 1])` | `[0, 1]`, `[1, 2]`, `[3, 1]` | `4` | Proportional lengths; `{ gap: 0.5 }` gives `0.75, 1.5, 0.75` |

Start a span where another ends with `span(a.end + gap, length)`; stagger equal spans with `Array.from({ length: n }, (_, i) => span(start + i * step, over))`.

Read a track's last step span with `t.span`, and when it hits a value with `t.timeAt(value)`.

- Derived values: `t.map(fn, { tolerance? })`, `t1.with(t2).map((a, b) => ...)`, `track.map(val, fn)` (plain or track), `t.window(low, high)` / `track.window(t, low, high)` (0..1 progress). Move points as one track: `track([0, 0]).to([0, -55], s)`.

### `timeline`

`timeline(plan, { gap? })` names every stage of a scene once; stage values are durations in seconds, laid out in insertion order with `gap` idle seconds between (default 0; a negative gap overlaps stages, as a crossfade wants).

| Expression | Meaning |
|---|---|
| `timeline({ intro: 1, handle: { zoom: 1, panel: 2 } })` | An object value is a stage with sub-stages inside it: `t.handle.zoom`, `t.handle.panel` |
| `t.packet` | A `Stage`: a `Span` (`start`, `duration`, `end`, `shift`, `chain`, `distribute`, `pace`) plus `name` (`handle.zoom` for a sub-stage) |
| `t.packet.at(0.5, 1)` | Span 0.5 s into the stage, 1 s long; a negative offset counts from the end (`at(-0.4)` is the last 0.4 s); no duration runs to the stage end. Every span has `at()` with the same meaning: `span(2, 4).at(1, 1)` starts at 3 s |
| `t.from(t.type, t.done)` | Span from the start of the first to the end of the second |
| `t.end` | Total length in seconds |
| `shown(t.build)` | `Track<number>` opacity: 0 outside, fades to 1 at the start and back to 0 at the end; `{ fade }` (default 0.3 s, inside the span, at most half of it) |
| `shown([t.type, t.done])` | Visible in several disjoint spans |

Stage names are plain identifiers and may not be `end`, `from`, `name`, `start`, `duration`, `at`, `shift`, `chain`, `distribute` or `pace`.

Scene options that use it:

- `scene({ timeline: t })` sets the duration to `t.end`; `timeline` with `duration` is an error.
- `still: t.measure` shows the moment just before that stage ends (its settled state); if the stage fades out at its end that frame is blank (`check` warns with `blank-still`), so take an earlier moment: `still: t.done.at(-1)` (a span means its start) or seconds.
- `speed: 1.25` plays everything in the scene 25% faster (clocks and sub-loops included): the loop is `t.end / 1.25` s. Times in `check --at` and `frames --times` stay in scene seconds (not the viewer's clock, so they can pass the real loop length); `frames` and `check` say so: "scene time; plays at ×1.25, loop 16 s".
- `svjeez frames --times type,measure` and `check --at`/`--times` take stage names (the `still` moment); sub-stages are `handle.zoom`. `svjeez dev` lists the stages under the scrubber.

## `morph` and `morph.between`

- `morph(before, after, when, opts?)` and `morph.between(states, spans, opts?)` blend between trees. Give changing parts stable `key`s (`stagger`, `each`, `enter`, `exit`, `curve`).
- Shots that overlap (a crossfade) are `sequence({ when: t.shot })` clips on a `timeline({ ... }, { gap: -0.5 })`; carry one element across a cut with `morph.between` inside a single clip.

## Core API surface (`svjeez`)

| Group | Exports |
|---|---|
| Scene & nodes | `scene`, `group`, `shape`, `text`, `run`, `picture`, `arrow` |
| Layout & refs | `stack`, `grid`, `center`, `align`, `ref` |
| Components & state | `component`, `random` |
| Geometry builders | `rect`, `circle`, `ellipse`, `arc`, `line`, `polygon`, `path`, `spline` |
| Geometry ops & measure | `moved`, `rotated`, `scaled`, `mirrored`, `merge`, `around`, `reversed`, `subtract`, `bounds`, `length`, `pointAt`, `along` |
| Color, paint & effects | `tokens`, `mix`, `alpha`, `linear`, `radial`, `blur`, `shadow`, `adjust` |
| Time & motion | `span`, `clock`, `track`, `ease`, `enter`, `exit`, `ride`, `sampled`, `wiggle`, `sequence`, `timeline`, `shown`, `morph` |
| Text & fonts | `font`, `count`, `numeral`, `typed`; `scene({ fonts })` takes roles |

Subpaths: `svjeez/draw` (`brush`, `limb`, `rig`, `scatter`), `svjeez/fx` (`noise`, `pattern`, `emboss`, `displace`, `shader`), `svjeez/render` (`emitSvg`, `check`, `describe`, `RULES`, `SceneError`, `expand`, `isScene`, `valueAt`, `boxesOf`, `costOf`, `validateSvg`), `svjeez/type-errors` (`typeErrors`), `svjeez/params` (`param`, `defaults`, `parse`), `svjeez/frames` (`renderFrames`, `openScene`, `checkPixels`, `measurePerf`, `formatPerf`), `svjeez/page` (`mount`, `player`, `scrolled`, `pointer`, `hovered`, `seen`, `restyle`, `seek`, `loopLength`).

- **`count` / `typed`:** one content model. Both are ordinary `text()` / `run()` content, any number of times, next to strings and runs; what follows a changing part moves with it. Never split a text into nodes to mix them.
  ```ts
  text({ size: 14 }, [run({ fill: green }, "$ "), typed("ship deploy now", t.type)]);
  text({ size: 14 }, ["p99 ", run({ fill: accent, weight: 600 }, count(n)), run({ fill: muted }, " ms")]);
  text({ size: 14 }, typed([run({ fill: green }, "$ "), "ship deploy"], t.type, { caret: true }));
  ```
  `typed(words, span | stage, { by: "chars" | "words", caret })` types strings and `run()`s over a span or timeline stage, one unit at a time; the text after it lays out as it types. `typed(stringTrack, options)` types a track instead (it brings its own timing, so no span), erasing back to what two strings share. `count(track, { format: numeral({ decimals: 2, suffix: " km" }), rate })` rolls digit columns; its `text()` is one line (no `width`, no `along`, no line breaks), and `align` holds an edge still. In the system fonts, where widths are only estimates, `typed` draws the string once with a `<tspan>` per keystroke, hidden (`visibility`) until it is typed, instead of clipping one text (a clip cut at an estimated edge slices letters off in a wider font), so the viewer lays the line out and nothing is ever cut or moved; the caret still sits at the estimated edge. Gate `caret: { opacity: track(0).set(1, span(firstKeystroke)) }` to avoid `visible-at-zero`.
- **`param` (`svjeez/params`):** `export const params = { gap: param.number(40, { min: 10, max: 80 }) }` (or a Standard Schema) and default-export `(values) => scene(...)`. Pass `--param key=value` or `--params file.json`.
- **`picture`:** `picture.from(bytesOrSvg)` / `picture.load(path)` / `picture.ref(href, size)` produce `PictureData`; pass `{ src }` to `picture({ src, ... })`.
- **`shader` (`svjeez/fx`):** Needs `typegpu` + `unplugin-typegpu` and `svjeez/page` `mount`; `svg`/`frames` render fallback children.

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

All 24 codes from `RULES`:

| Code | Fix |
|---|---|
| `type-error` | Fix the TypeScript prop/value type (check inline `size: [w, h]` tuples). |
| `compile-error` | Follow the `SceneError` message (bad span/clock, unkeyed morph, missing font/glyph, layout child with `at`/`anchor`). |
| `compile-warning` | Fix the warning reported on an input `.svg` file/string. |
| `never-visible` | Raise `opacity`/scale above `0` at some time, uncover the node, enlarge its clip, or remove it. |
| `zero-size` | Give the geometry, text, or image a positive width and height, or remove it. |
| `off-canvas` | Move the node inside the canvas bounds (or grow `size`), or remove it. |
| `text-overflow` | Move text inside the canvas, shorten it, add `width` to wrap, or reduce `size`. |
| `overlap` | Separate overlapping `text()` nodes (or opaque shapes covering text), or hide one while the other shows. |
| `missing-glyph` | Warning: the viewer draws those characters in its system font. Switch to a font with them, or remove them. |
| `whole-font` | Info only: load a TTF with TrueType outlines, or pass `subset: false` to accept it. |
| `subset-dropped` | Info only: the subset left out mark positioning (combining accents placed over a base); fine unless the text stacks marks. |
| `heavy-fonts` | Embedded fonts total over 60 KB: use fewer weights, or `fonts: "system"` to embed nothing. |
| `estimated-widths` | Info only: text uses the system font stack, so widths are estimated; embed a font for exact layout. |
| `low-contrast` | Pick theme tokens with sufficient contrast against the flat background in **both** light and dark schemes, or enlarge text. |
| `loop-seam` | Set `loop: false` for one-shots, or return entering/moving nodes to their `0s` state with `exit()` / `.rewind()`. |
| `visible-at-zero` | Start opacity/scale tracks hidden (`enter()`), animate `fillOpacity` after `draw`, or gate `typed` caret opacity. |
| `blank-still` | The `still` frame (reduced motion) shows almost nothing, often because it lands in the final fade-out: set `still` to an earlier moment, as in `still: t.done.at(-1)` or `still: 14.2`. |
| `nothing-enters` | Info only: add `enter()` if the scene builds up; ignore for pure-motion loops. |
| `wasted-motion` | Start the track at its value when the node first becomes visible (or stop animating after it leaves). |
| `static` | Animate at least one property within `duration` (`duration: 0` is rejected). |
| `moving-filter` | Keep filtered/textured layers still, move transforms below filters, keep full-frame motion off filtered layers. |
| `moving-box` | Place the `group()` by its own `[0, 0]` (`at` with no `anchor`) instead of a box `anchor`, or move children in an inner `group()`. |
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
| `@svjeez/video` | Encoding a finished scene/SVG to MP4 or WebM video via headless Chromium WebCodecs. | [modules/video.md](modules/video.md) |
| `@svjeez/vite` | Importing scenes in a Vite app so they ship as static SVG assets. | [modules/vite.md](modules/vite.md) |
| `@svjeez/astro` | Embedding scenes in Astro pages and generating per-route `og:image` cards. | [modules/astro.md](modules/astro.md) |
| `@svjeez/og` | Authoring 1200×630 `ogScene` link-preview cards and rasterizing to JPEG/PNG/WebP. | [modules/og.md](modules/og.md) |
| `@svjeez/dev` | Tuning a scene's constants in a local editor that writes each kept change back to the file. | [modules/dev.md](modules/dev.md) |
| `@svjeez/live` | Building an editor, MCP server, or CLI that edits scenes by `id`. | [modules/live.md](modules/live.md) |
| `@svjeez/bin` | Running standalone `svjeez` single-file binary (`svjeez init`, `svjeez browser install`). | [modules/bin.md](modules/bin.md) |
