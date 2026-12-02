---
name: svjeez
description: Author, check, and render svjeez animated SVG scenes in TypeScript (one self-contained SVG with zero runtime JS). Use when creating or editing svjeez scenes, debugging timing or `svjeez check` diagnostics, rendering frame sheets or MP4/WebM video, filming a live React/Svelte/HTML UI with `@svjeez/dom`, drawing charts, diagrams, Mermaid, math, code, maps, or icons, or wiring Vite, Astro, OG cards, live-editor sessions, or the single-file CLI binary.
---

# svjeez

Compiles a TypeScript scene into one self-contained animated SVG (CSS keyframes + SMIL where geometry/filters animate, zero runtime JS), plus PNG frame sheets and MP4/WebM video.

## Authoring loop

A scene is **done** only when `svjeez check` reports **0 errors and 0 warnings** and you have **visually inspected `sheet.png`** against the intent (layout, legibility, motion).

1. **Write the scene.** Plain `.ts` modules (no JSX). Default-export `scene(options, (canvas) => tree)` with a full-canvas background `shape({ geometry: canvas.rect, fill: theme.background })`, a `tokens({ light, dark })` theme, and `loop: false` for one-shots. See [examples/basic.ts](examples/basic.ts).
2. **Check the model.** `svjeez check <file>` (fast, no browser); `--at 0,1.5,3` inspects boxes, opacity, fills, lanes at those times. Fix every error and warning (`--fail-on warning`).
3. **Check rendered pixels.** `svjeez check <file> --browser` measures rendered text bounds, overlap, and contrast in headless Chromium.
4. **Inspect frames.** `svjeez frames <file> --sheet --out <dir>`, then view `<dir>/sheet.png`. Look at `sheet.png` first; render single frames (`--times`) only to inspect a specific detail, since each extra image costs context. `check` verifies constraints, not composition or timing. `svjeez-taste` covers what to show, copy, framing, motion, and `sheet.png` critique.
5. **Emit.** `svjeez svg <file> --out scene.svg` (or `svjeez video <file> --out scene.mp4`).
6. **Measure playback (optional, long or heavy scenes).** `svjeez perf <file>` plays the scene in headless Chromium and reports fps, p95 frame time, dropped frames, slowest stretch (`--fail-under 50` gates on fps).

## Mental model

- **Scene contract:** `scene({ size: [w, h], title, desc?, timeline? | duration?, speed?, theme?, loop?, still? }, (canvas) => child)`. `size` (inline `[w, h]` or `as [number, number]`) and `title` are required. Length comes from `timeline` (see Timing), or `duration > 0`, or the root `sequence({ when: span(0, n) }, ...)`; not both `timeline` and `duration`. `speed` (default 1) scales every time in the scene. `canvas` is a `Bounds` (`x, y, width, height, size, center, rect`). Callbacks return one element or an array of elements.
- **Nodes only:** Every element comes from a lowercase factory: `shape`, `text`, `run`, `group`, `picture`, `arrow`, `stack`, `grid`, `center`, `align`, `sequence`, plus `shader` (`svjeez/fx`) and `rig` (`svjeez/draw`). Factories with optional props can be called as `fn(children)` or `fn(props, children)`. Text lives inside `text({ size, fill }, ...)`; styled spans use `run(...)` inside it, and `typed(...)` / `count(...)` go anywhere in it, next to strings and runs: `text({ size }, [run({ fill: green }, "$ "), typed("ship deploy", t.type)])`. Every `shape()` needs `fill` or `stroke`; `rule: "evenodd"` cuts holes in `merge(outer, inner)`.
- **Fonts are set once, by role:** `scene({ fonts: { sans: await google("Inter"), mono: await google("JetBrains Mono") } })`. `text({ size })` sets in `sans`; `text({ font: "mono", size })` picks a role (a font value also works). An undefined role is a `SceneError`. With no `fonts` (or `fonts: "system"`) nothing is embedded and text uses the system stacks with estimated widths; any `weight` or `italic` works on them (the viewer picks or synthesises the face) and `typed` is never clipped there. Stroke `cap` is `"butt" | "round" | "square"` (the SVG names), `join` `"sharp" | "round" | "flat"`. Embedded fonts are always subset to the glyphs the scene draws; load every weight/italic you use. A character the font lacks falls back to the system font with a `missing-glyph` check warning.
- **Colors are hex or tokens:** `#rgb`, `#rrggbb`, `#rrggbbaa`, or `tokens({ light, dark })` (pass as `scene({ theme })`). Derive with `mix(from, to, progress)` and `alpha(c, 0..1)`; `scheme: "light" | "dark"` shows a node in one scheme only.
- **Coordinates:** Top-left origin `[0, 0]`, y down. `at` puts a point of the node somewhere (default `[0, 0]`); `anchor` says which point: `"origin"` (default: the node's own `[0, 0]`, so `circle` is centered on `at` and `text` starts on its baseline) or a box point such as `"center"` or `"top-left"`. `circle({ r: 6, at: [120, 80] })`, `rect({ size: [80, 30], at: [400, 225], anchor: "center" })`.
- **Layout:** `stack`, `grid`, `center`, `align` place children. Omit `at`/`anchor` on layout children; nudge via `motion: { offset }`.

Specialist tools sit on subpaths, so the root stays small: `import { brush, limb, rig, scatter } from "svjeez/draw"` (organic shapes and bone rigs, with a cost table) and `import { noise, pattern, emboss, displace, shader } from "svjeez/fx"` (textures, relief, GPU boxes). Details on those, gradients, transforms/clips/refs, components, geometry and full layout: [reference.md](reference.md).

**Root `svjeez` index** (everything else imports from it):

- **scene:** `scene`, `component`, `random`
- **nodes:** `group`, `shape`, `text`, `run`, `picture`, `sequence`, `arrow`, `ref`
- **layout:** `stack`, `grid`, `center`, `align`
- **timing:** `span`, `clock`, `timeline`, `shown`, `track`, `ease`, `enter`, `exit`, `ride`, `sampled`, `wiggle`, `morph`
- **text:** `count`, `numeral`, `typed`, `font`
- **paint:** `tokens`, `mix`, `alpha`, `linear`, `radial`, `blur`, `shadow`, `adjust`
- **geometry:** `rect`, `circle`, `ellipse`, `arc`, `line`, `polygon`, `path`, `spline`, `moved`, `rotated`, `scaled`, `mirrored`, `merge`, `subtract`, `around`, `reversed`, `bounds`, `length`, `pointAt`, `along`, `polar`

## Timing

Most scene errors happen here. See [examples/timing.ts](examples/timing.ts) and [examples/morph.ts](examples/morph.ts).

**Declare a `timeline` first and never write absolute stage times by hand.** Stages run in order (`gap` between); a stage is a span, so it goes wherever a span does, and retiming or inserting a stage moves everything after it.

```ts
const t = timeline({ type: 2.6, build: 3, done: 2 }, { gap: 0.4 });

scene({ size: [800, 450], title: "Demo", timeline: t, still: t.build }, () => [
  shape({ geometry: rect(80, 40), fill: "#0A6CFF", opacity: shown(t.build) }), // fades in and out with the stage
  shape({ geometry: rect(80, 40), fill: "#C2185B", at: track<Vec>([0, 0]).to([200, 0], t.build.at(0.5, 1)) }),
  shape({ geometry: rect(80, 40), fill: "#1A7F37", motion: enter(t.done) }),
]);
```

`t.end` is the loop length, `t.type.at(0.5, 1)` a span inside a stage, `shown([t.type, t.done])` visible in several stages; `svjeez frames --times type,build` takes stage names. More: [reference.md](reference.md#timeline).

### Clocks and `sequence`

- Every `span` is in seconds on the clock of its nearest enclosing `sequence` (root clock = scene). Nested `sequence` offsets add: `span(0.5, 1)` inside `sequence({ when: span(2, 6) })` inside `sequence({ when: span(1, 3) })` runs at `3.5s..4.5s`.
- Nothing may run past its clock's end, and one `Track` cannot be read on two different clocks.
- `sequence({ when: span(s, o) }, children)` shifts children by `s` with length `o`; `span(s)` runs to scene end. `sequence({ clock: clock("name", span(s, o)) }, children)` plays on a page-driven clock (`svjeez/page`).
- Put a self-contained clip on a stage with `sequence({ when: t.stage }, ...)`: its children count seconds from the stage start.

Derived values (`map`, `with`, `window`) and `span` arithmetic (`shift`, `chain`, `distribute`, `pace`, `t.span`, `t.timeAt`): [reference.md](reference.md#timing-extras).

### Tracks and keyframes

- `track(initial)` is immutable; `.to(value, span, { curve? })` and `.set(value, span)` return new tracks (default curve `ease.out`, string tracks `ease.linear`). Steps cannot overlap.
- `track([[t0, v0], [t1, v1, curve?], ...])` is the keyframe form: absolute seconds, finite and not decreasing, one kind of value (number, colour string, point), typed like the chained form. Equal times make a cut.
- `.repeat(n)` plays `n` back-to-back runs. `.rewind(duration, { curve? })` winds back over the **last `duration` seconds of the scene**. `.loop(period, { phase? })` repeats `[0, period)` (`period >= motion end`, divides `duration`).
- `ease` presets: `linear`, `in`, `out`, `inOut`, `pop`, `hold`, `steps(n)`, `bezier(x1, y1, x2, y2)`, `spring({ stiffness?, damping?, mass? })`, `at(curve, progress)`. `ease.spring()` lets `span(start)` infer settle duration.

### Visibility, `enter` / `exit`, and `loop` / `still`

- Bare nodes are visible from `0s`. `enter(span, { from?, curve? })` starts hidden and enters; `exit(span, { to?, curve? })` hides before end. Compose layers with `motion: [layerA, cond && layerB]`. Other layers: `ride`, `wiggle`, `sampled`, `sampled.all`.
- `loop` defaults to `true`. Set `loop: false` for one-shots, or return every property to `0s` with `exit()`/`.rewind()`.
- `still` sets the `prefers-reduced-motion: reduce` frame: seconds, a stage (just before it ends), or `false` (default `0.85 * duration`). Hidden `group`s held at `opacity: 0` cost nothing (filters included) unless `still` shows them.

`morph` and `morph.between` (stable `key`s, shared elements across shots): [reference.md](reference.md#morph-and-morphbetween).

## CLI

A scene in a folder with no `package.json` or `node_modules`: use the single-file binary (`@svjeez/bin`), which runs scenes from any folder.

Every scene command accepts `--params data.json` and `--param key=value`. On Node, `.ts` files load through `tsx` when installed. All flags: [reference.md](reference.md#cli).

| Command | Use |
|---|---|
| `svjeez check <file>` | Static model + TS check (`--browser`, `--at 0,1.5`, `--fail-on error|warning`, `--json`) |
| `svjeez frames <file>` | PNG frames (`--sheet`, `--count 6`, `--times 0,1` or stage names, `--scale 2`, `--out dir`) |
| `svjeez perf <file>` | Playback smoothness in headless Chromium (`--fail-under <fps>`) |
| `svjeez svg <file>` | Self-contained SVG (`--out file.svg`) |
| `svjeez video <file>` | MP4/WebM via `@svjeez/video` (`--out`, `--fps`, `--quality`) |
| `svjeez dev <file>` | Live-reloading preview with scrubber (`--port 5173`) |
| `svjeez skill` | Print `SKILL.md` (`--install [--dir .claude/skills]`) |
| `svjeez version` | Print installed version |

## Check rule codes

`check` prints each rule's code and fix; the full table is in [reference.md](reference.md#check-rule-codes). Performance (filters re-raster when they change; keep them still; `svjeez perf`): [reference.md](reference.md#performance). Core API export groups: [reference.md](reference.md#core-api-surface-svjeez).

## Companion modules

Full descriptions: [reference.md](reference.md#companion-modules).

| Package | Reach for it when… |
|---|---|
| [`@svjeez/fonts`](modules/fonts.md) | Google Fonts, offline cache, handwriting |
| [`@svjeez/charts`](modules/charts.md) | x/y `bars` (vertical or horizontal), `line`, `area` |
| [`@svjeez/code`](modules/code.md) | Highlighted code, typing, diffs |
| [`@svjeez/diagrams`](modules/diagrams.md) | `flowchart`, `sequence`, `stateMachine`, `tree`, `lanes`, `pie`, `gantt` |
| [`@svjeez/mermaid`](modules/mermaid.md) | Mermaid text to diagram |
| [`@svjeez/icons`](modules/icons.md) | Tabler or Lucide icons |
| [`@svjeez/math`](modules/math.md) | Formulas, `plane()`, axes |
| [`@svjeez/tab`](modules/tab.md) | Guitar tablature |
| [`@svjeez/geo`](modules/geo.md) | GeoJSON maps, routes, globes |
| [`@svjeez/dom`](modules/dom.md) | Film an HTML/React/Svelte UI |
| [`@svjeez/video`](modules/video.md) | Encode MP4/WebM |
| [`@svjeez/vite`](modules/vite.md) | Scenes as static SVG in Vite |
| [`@svjeez/astro`](modules/astro.md) | Astro pages, `og:image` |
| [`@svjeez/og`](modules/og.md) | `ogScene` link cards |
| [`@svjeez/dev`](modules/dev.md) | Local constant-tuning editor |
| [`@svjeez/live`](modules/live.md) | Edit scenes by `id` (editor, MCP) |
| [`@svjeez/bin`](modules/bin.md) | Single-file binary (`svjeez init`) |
