<h1 align="center">svjeez</h1>

<p align="center">
  <b>Write motion in TypeScript. Ship one zero-JS <code>.svg</code>.</b>
</p>

<p align="center">
  <img src="examples/dist/readme/hero.svg" alt="One spring track stretches a coil with a live readout, lifts a card whose tiles morph from a grid into bars while ref-attached arrows follow its edges, and drives a ring gauge with a zero-JS counter" width="720">
  <br>
  <sub><b>One spring track drives coil, morph, arrows, and counters</b> · 37 KB · 0 KB JS · <a href="examples/readme/hero.ts"><code>examples/readme/hero.ts</code></a></sub>
</p>

svjeez compiles a scene, written as plain TypeScript function calls, into one animated SVG that works anywhere `<img>` works: READMEs, docs, blogs, and email. Every graphic here is a live svjeez `.svg`. Toggle your theme to watch them adapt.

<p align="center">
  <img src="examples/dist/readme/pipeline.svg" alt="scene.tsx or scene.ts goes through the build, which measures text and layout, diffs morphs and validates, into one scene.svg with CSS keyframes and SMIL, light and dark tokens, a reduced-motion still, and subsetted fonts" width="720">
  <br>
  <sub><b>From scene to one .svg</b> · drawn from Mermaid by <code>@svjeez/mermaid</code> · <a href="examples/readme/pipeline.ts"><code>examples/readme/pipeline.ts</code></a></sub>
</p>

## Quick start

```sh
npm install svjeez            # on Node 22+, also install tsx
npx svjeez svg scene.ts --out scene.svg
npx svjeez dev scene.ts       # preview with a scrubber and live reload
```

Scenes are plain `.ts` modules, so any strict TypeScript setup works:

```json
{
  "compilerOptions": {
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "strict": true
  }
}
```

A scene default-exports `scene(options, (canvas) => tree)`. Every node is a function: leaves take props, containers take props and then children.

```ts
import { circle, ease, enter, group, path, scene, shape, span, track } from "svjeez";

export default scene(
  { size: [200, 120], duration: 4, title: "Hello", desc: "A curve draws, a dot pops in.", still: 3, loop: false },
  (canvas) =>
    group([
      shape({ geometry: canvas.rect, fill: "#18181b" }),
      shape({
        geometry: path().moveTo([20, 100]).curveTo([60, 20], [140, 20], [180, 100]),
        stroke: { paint: "#FF5FA8", width: 4 },
        draw: track(0).to(1, span(0.2, 1.2)),
      }),
      shape({
        geometry: circle(8),
        offset: [100, 40],
        fill: "#3EE6D6",
        motion: enter(span(1.2, 0.5), { from: { scale: 0 }, curve: ease.pop }),
      }),
    ]),
);
```

<p align="center">
  <img src="examples/dist/readme/basic.svg" alt="A curve draws itself, then a dot pops in above it">
  <br>
  <sub><b>A curve draws, a dot pops in</b> · 1.5 KB · <a href="examples/readme/basic.ts"><code>examples/readme/basic.ts</code></a></sub>
</p>

## Developing against a local checkout

```sh
cd path/to/svjeez/packages/svjeez && bun link
cd your-scene-project && bun link svjeez
```

`svjeez` then runs straight from the checkout's source (needs `bun`, no build). Imports resolve to source only under the `@svjeez/source` condition, so add it to `tsconfig.json`:

```json
{ "compilerOptions": { "customConditions": ["@svjeez/source"], "allowImportingTsExtensions": true } }
```

Run scenes that import `svjeez` directly with `bun --conditions @svjeez/source scene.ts`. Or build once with `bun run build:package` in `packages/svjeez` and skip the flags.

For repository development, install with `bun install` and use Node 24+ (or Node 22.18+) for the lint tooling. `bun run check` runs lint, formatting, and workspace typechecks; `bun run test` runs the workspace tests. Lint uses [`@cloudflare/oxlint-config`](https://github.com/cloudflare/oxlint-config) with the `tsrs` type-aware backend. Project-specific settings live in `oxlint.config.ts`; `bun run lint:fix` applies automatic fixes.

Git hooks run through [hk](https://hk.jdx.dev): `mise install && hk install` once. Each commit formats and lints the staged files and typechecks the repo; each push checks that `examples/dist` matches the examples. CI runs `check` and `test` on PRs; the browser, Node and package checks run before a release.

Promises must be awaited, returned, or have rejection handling—`void` alone does not handle a failure. Additional checks cover unreachable loop iterations and React hook dependencies in the React examples.

## API conventions

Authoring functions and their types come from `svjeez`. Rendering and inspection live in `svjeez/render`, scene parameters in `svjeez/params`, browser capture in `svjeez/frames`, and playback controls in `svjeez/page`.

- **Timing:** seconds throughout; intervals have `start`, `duration`, and `end`. Pass the value first, timing next, and options last: `track(0).to(1, span(0, 1), { curve: ease.out })`.
- **Builders:** `scene(options, build)` and `ogScene(options, build)` deliberately take configuration first and the build callback last.
- **Spring timing:** `.to`, `enter`, `exit`, and `morph` accept `span(start)` with a spring and use its settle duration. Other curves need `span(start, duration)`. An open `sequence()` runs until its enclosing clock ends.
- **Interpolation:** `mix(from, to, progress)` starts at `from` at 0 and reaches `to` at 1. `alpha(color, opacity)` multiplies its existing opacity.
- **Paint:** strokes use `{ paint, width }`; gradients and noise use `stops`. Shape strokes can layer paints; text strokes take one paint.
- **Derived values:** map number or point tracks to supported animated values, then compose derived outputs with `.map()`.

Custom [`api/*` Oxlint rules](tools/oxlint/api-conventions/README.md) check each source file's exported declarations for canonical option/prop names, options-last argument ordering, named option types, and locally declared option types that need exporting. They run with `bun run lint`. Internal model fields and inherited third-party fields are outside the naming rules; `scene` and `ogScene` are explicit options-first exceptions.

### Migrating from the previous API

| Before | Now |
| --- | --- |
| `span.duration` was named `span.over` | `.duration` on spans, clocks, and timing records |
| `.to(value, when, curve)` / `.rewind(duration, curve)` | `.to(value, when, { curve })` / `.rewind(duration, { curve })` |
| `mix(a, b, shareOfA)` | `mix(a, b, 1 - shareOfA)` to preserve the old color |
| `stroke: { color }` | `stroke: { paint: color }` |
| `noise({ ramp, ... })` | `noise({ stops, ... })` |
| `font.path(text, { spacing, ... })` | `font.path(text, { letterSpacing, ... })` |
| Radial `fit: "inside"` | `fit: "contain"` |
| Capture `colorScheme` | `scheme` |
| Player `fade: 200` (milliseconds) | `fade: 0.2` (seconds) |
| Authoring types from `svjeez/tools` | Import them from `svjeez` |
| Capture `Scene` / `SceneOptions` | `CaptureSession` / `CaptureOptions` from `svjeez/frames` |
| `openScene(svg, options, caller)` | `openScene(svg, { ...options, caller })`; `OpenSceneOptions` names its options |
| `snapshot(svg, options, caller)` | `snapshot(svg, { ...options, caller })` from `@svjeez/og/render` |
| `Limb` / globe windows named `over` | `when` for an interval; `duration` for an elapsed length |
| JSX (`<Shape fill={c} />`, `<Group>{a}{b}</Group>`) and `h()` | `shape({ fill: c })`, `group([a, b])`; `key` and `id` are props |
| `<Limb>` | `rig()`; `limb()` still solves joint points |
| `<Ctx value={v}>…</Ctx>` | `Ctx.provide(v, () => …)` |
| `svg.emit(scene)` from `svjeez/tools` | `emitSvg(scene)` from `svjeez/render` |
| `param`, `defaults`, `parse` from `svjeez` | `svjeez/params` |
| `justify={spread}`, `typed(s, { by: words })`, `none` | `justify: "spread"`, `{ by: "words" }`, `"none"` |
| `within(t, a, b)`, `timeAt(t, v)`, `keyframes(…)` | `t.window(a, b)`, `t.timeAt(v)`, `track.keyframes(…)` |
| `blob(points, { round })` | `spline(points, { closed: true, tension })` |

`wiggle` now animates `skew`. Invalid mapping sources, layered text strokes, and backdrop props on `group()` are rejected by types; runtime checks also catch untyped callers. Point constructors reject non-finite coordinates immediately.

### Companion packages

The same conventions apply across the companion packages:

| Before | Now |
| --- | --- |
| `codeLayout(style, source)` | `codeLayout(source, style)` |
| DOM `film`, `compile`, or `snap` option `ease` | `curve` |
| Globe `ride` option `ease` | `curve` (including springs) |
| Video result `playTime` | `duration` in seconds |
| Video `workers` / `--workers` | `pages` / `--pages`, matching capture options |
| `DiagramOptions.draw` on every diagram kind | `EdgeDiagramOptions.draw` on diagrams with drawable edges; charts use `reveal` |

Globe lookup times (`facing`, `locate`) use the enclosing clock, and riders respect both the turn's start and their own progress window. Layout, sampling, capture timing, font requests, and image rendering reject invalid numeric inputs before doing the work.

Caller-facing types are exported beside the functions that use them, including `SampleOptions` (`@svjeez/math`), `Draws` / `RowId` / `EdgeDiagramOptions` (`@svjeez/diagrams`), `Outline` / `PlaceOptions` (`@svjeez/geo`), `Edited` (`@svjeez/live`), and `GetSceneOptions` (`@svjeez/vite/scene` and `@svjeez/astro/scene`).

## Nodes are functions

A leaf takes one props object; a container takes props, then its children as one child or an array. Containers whose props are all optional also take the children alone. Arrays nest and flatten, so lists need no wrapper.

```text
shape({ key: "a", fill: c })              a leaf
group([a, b])                             children only
stack({ gap: 8 }, [a, ...items.map(f)])   props, then children
text({ font: f, size: 10 }, ["n = ", count(n)])
Card(props, children)                     a component() is called the same way
```

## How the hero works

One spring track drives every moving part: the `stack()` offset, the `morph`, the `ref()` arrows, the ring's `draw`, and the `count()` readout.

<p align="center">
  <img src="examples/dist/readme/hero-explained.svg" alt="A spring track plotted with a moving playhead fans out to five rows, stack() offset, morph, arrow() ref, shape() draw and text() count(), each preview moving in sync with the same track" width="720">
  <br>
  <sub><b>One track, five consumers</b> · <a href="examples/readme/hero-explained.ts"><code>examples/readme/hero-explained.ts</code></a></sub>
</p>

## Morph shapes, code, and math

Give nodes the same `key` across states, and `morph()` diffs the trees at build time. A key in both states tweens, a key only in the source exits, and a key only in the target enters.

<p align="center">
  <img src="examples/dist/readme/morph-explained.svg" alt="Keys a, b, c in state A and b, c, d in state B: b and c slide and recolor along tween lines, a exits, d enters, then it plays back" width="720">
  <br>
  <sub><b>How morph() matches keys</b> · <a href="examples/readme/morph-explained.ts"><code>examples/readme/morph-explained.ts</code></a></sub>
</p>

The same call works on geometry, Shiki code (`@svjeez/code`), and MathJax TeX (`@svjeez/math`).

<p align="center">
  <img src="examples/dist/morph.svg" alt="A bar chart morphing across three quarters as bars reorder, resize, enter, and exit" width="640">
  <br>
  <sub><b>Keyed geometry morph</b> · 11 KB · <a href="examples/morph/index.ts"><code>examples/morph/index.ts</code></a></sub>
</p>

<p align="center">
  <img src="examples/dist/code.svg" alt="A TypeScript function typing itself, with a highlight walking through its blocks" width="480">
  <br>
  <sub><b>Shiki code that types itself</b> · 13 KB · <a href="examples/code/index.ts"><code>examples/code/index.ts</code></a></sub>
</p>

<p align="center">
  <img src="examples/dist/math.svg" alt="Quadratic equation rearranging step by step into the quadratic formula" width="640">
  <br>
  <sub><b>Build-time TeX derivation</b> · 25 KB · <a href="examples/math/index.ts"><code>examples/math/index.ts</code></a></sub>
</p>

## Drive part of a scene from the page

A `sequence({ clock: open }, ...)` plays its span on its own in the `.svg`. When page code mounts the inline SVG, it takes over the clock:

<p align="center">
  <img src="examples/dist/readme/page-clock.svg" alt="scene.tsx declares clock open; in an img the svg plays its span by itself; page.ts mounts the svg, plays or reverses the clock on click, and follows scroll" width="600">
  <br>
  <sub><b>A page takes over a scene clock</b> · drawn from Mermaid by <code>@svjeez/mermaid</code> · <a href="examples/readme/page-clock.ts"><code>examples/readme/page-clock.ts</code></a></sub>
</p>

```ts
import { mount, scrolled } from "svjeez/page";

const scene = mount(document.querySelector("#card svg")!);
const open = scene.clock("open");

card.addEventListener("click", () => (open.time > 0 ? open.reverse() : open.play()));
scene.clock("grow").follow(scrolled(card));
```

Once mounted, the clock also drives the SMIL inside it: morphs, moving gradients, filters, and text-path starts.

<p align="center">
  <img src="examples/dist/clocks.svg" alt="A settings card: a panel slides open, bars grow, a status dot pulses" width="480">
  <br>
  <sub><b>Two clocks and a status dot</b> · 12 KB · <a href="examples/clocks/index.ts"><code>examples/clocks/index.ts</code></a> · <a href="examples/clocks/page.ts"><code>page.ts</code></a></sub>
</p>

## Draw part of a scene with WebGPU

```ts
shader(                       // a box in the layout
  {
    name: "sky",
    inputs: { storm, focus: card.center },   // clocks, anchors, colors
    fragment: (uv, input) => { "use gpu"; return d.vec4f(uv.x, uv.y, input.storm, 1); },
  },                          // build → WGSL in the SVG; mount() draws it every frame
  still(),                    // fallback for the .svg, <img>, and browsers without WebGPU
)
```

A `slot()` is the same box for the page's own HTML: `mount(svg).slot("field").host(canvas)`. Shaders need `typegpu` and `unplugin-typegpu`.

<p align="center">
  <img src="examples/dist/gpu-card.svg" alt="A signal card: a live aurora between a calm or storm badge and three readouts" width="480">
  <br>
  <sub><b>Signal</b> · the aurora is live on <a href="examples/gpu-card/page.ts"><code>the page</code></a> and a still gradient here · <a href="examples/gpu-card/index.ts"><code>examples/gpu-card/index.ts</code></a> · <a href="examples/field-site"><code>examples/field-site</code></a></sub>
</p>

## Film a real web app

`@svjeez/dom` drives a React, Svelte, or HTML app in Playwright and compiles its DOM states into one `.svg`:

```text
film(serve(index, { selector: "#app" }), script, { scheme: "both" })
  snap("start")
  click "move"          → snap("moved", { duration: 0.7 })
  type + click "Add"    → snap("added", { duration: 0.7 })
  ↓
light and dark snapshots → transitions → one zero-JS .svg
```

<p align="center">
  <img src="examples/dist/dom-react.svg" alt="A live React sprint board filmed into an animated light/dark SVG" width="720">
  <br>
  <sub><b>A real React app, filmed to a dual-theme SVG</b> · 28 KB · <a href="examples/dom-react/index.ts"><code>examples/dom-react/index.ts</code></a></sub>
</p>

## Compile-time layout and refs

```text
stack() grid() center() align()        measure text and boxes at build time
ref()                                  handle on a node: .left .right .center .part .side
arrow({ from: a.right, to: b.left })   stays locked to both while they move
```

<p align="center">
  <img src="examples/dist/layout.svg" alt="Cards arranged in a Stack with live ref-attached connectors" width="640">
  <br>
  <sub><b>Build-time <code>stack()</code> layout with moving <code>ref()</code> arrows</b> · 18 KB · <a href="examples/layout/index.ts"><code>examples/layout/index.ts</code></a></sub>
</p>

## Lint with `svjeez check`

```sh
$ svjeez check examples/readme/hero.ts
0 errors, 0 warnings, 0 info; model only
cost: 32.8 animations, 0 repaint
lanes: 27 css, 4 smil
```

```text
svjeez check scene.ts            model only, no browser
  overlapping siblings, clipped nodes
  WCAG contrast, light and dark
  loop seams, tiny fonts
  animation and repaint cost     each with a source location and a fix
  --browser                      check rendered boxes and contrast in Chromium
  --at 0,0.75,2.5                check layout at those times
svjeez frames scene.ts --sheet   PNG contact sheet
svjeez perf scene.ts             fps, dropped frames and the slowest stretch, in Chrome
```

## Texture, not photorealism

```ts
fill: [
  "#F7F3EA",                                                         // paper
  { paint: noise({ frequency: 0.6, seed: 4, stops }), blend: "multiply" }, // grain
  { paint: noise({ frequency: 0.08, seed: 8, stops }), effects: [emboss()] }, // raised tooth
],
```

`noise()`, `emboss()`, layered fills and elliptical gradients paint material for a few hundred bytes. Browsers draw SVG filters on the CPU, though, so a textured layer redraws whenever something inside, under, or above it moves. Keep textured layers still and move plain shapes over them; `svjeez check` warns when a scene doesn't, and `svjeez perf` measures it. For photoreal or lit 3D motion, use `shader()` or render video.

<p align="center">
  <img src="examples/pelican-launch/renders/lab.svg" alt="One pedalling pelican in four finishes: studio, hand-tinted engraving, watercolour on cold-press paper, and a two-ink risograph" width="640">
  <br>
  <sub><b>One rig, four surfaces</b> · 151 KB · <a href="examples/pelican-launch/lab.ts"><code>examples/pelican-launch/lab.ts</code></a></sub>
</p>

## Inside the compiled `.svg`

```text
scene.svg
├── role="img", <title>, <desc>   # accessible
├── @font-face                    # real <text>, subset to the characters used
├── tokens                        # CSS variables under prefers-color-scheme
├── @keyframes                    # most motion, GPU-friendly
├── SMIL <animate>                # only what CSS can't: path d, box sizes, gradients, filters
├── count() strips                # zero-JS counters with CSS steps
└── prefers-reduced-motion        # freezes on your `still` frame
```

No JavaScript. Explicit `span(start, duration)` timing and seeded randomness make the output byte-identical between builds.

## Add-on packages

```text
@svjeez/
├── charts      # animated bar, line, and area charts
├── code        # Shiki code that types in and morphs across edits
├── math        # MathJax TeX, plots, geometric constructions
├── diagrams    # flowcharts, sequence diagrams, state machines
├── mermaid     # Mermaid input for diagrams
├── icons       # Tabler and Lucide icons that draw stroke by stroke
├── geo         # maps and rotating globes from GeoJSON or TopoJSON
├── fonts       # fetches and caches Google Fonts for subsetting
├── dom         # films live web apps into light/dark SVGs
├── vite        # Vite imports
├── astro       # Astro <Scene> component
└── video       # MP4 and WebM export via `svjeez video`
```

## License

svjeez is pre-1.0 and MIT licensed.
