# Visual design and framing for animated SVGs

SVGs live inside READMEs, docs, blog posts, and launch videos. Aim for crisp editorial diagrams and focused product shots—never generated PowerPoint slides or uniform SaaS bento grids.

## Five ways SVG layouts fail

Adapted from Benji Taylor's *Stageshow* failure taxonomy:

1. **Boxed:** Wrapping every diagram or chart inside a pale-gray rounded rectangle with uniform padding, then nesting *that* inside a window frame. Boxes shrink the subject and spend pixels on borders.
2. **Flat:** Every element carrying the same visual weight—same card size, same 1px border, same muted label in the bottom-left corner. The eye has nowhere to land.
3. **Slide-deck syndrome:** A giant bold headline pinned top-left over awkward dead space, with two unrelated blocks sitting underneath. If a frame reads like Keynote, drop the headline and let the subject fill the stage.
4. **Too Much:** Packing 6+ mini-demos, dense code blocks, legends, and badges into one frame. Every extra object steals clarity from the hero.
5. **Bland default styling:** Generic gray boxes on white, arbitrary purple-blue gradients, soft drop shadows on everything, decorative icon tiles placed above every heading.

## Framing and focal hierarchy

- **One focal anchor per frame.** Decide what the viewer sees first, second, and third before choosing coordinates. Build hierarchy through **scale, contrast, and whitespace**—not borders around every group.
- **Drop unnecessary containers.** A chart, equation, map, or code listing often reads cleaner directly on `theme.background` (or separated by whitespace or a single hairline) than enclosed in a bordered `shape({ geometry: rect(...) })`. Only draw a card surface when grouping is genuinely unclear without it, or when the card itself moves or morphs as an object.
- **Crop with intent.** Frame tight around the region where the change happens. You rarely need a full file or an entire app chrome. Tight framing keeps glyphs and motion crisp when embedded at 600–720px width.
- **Optical alignment.** Use one explicit margin and grid rhythm (`stack()`, `grid()`, `align()`, shared top edges and baselines). A misaligned filename header above a code listing next to a chart card immediately feels amateur.

## Data-ink ratio and direct labeling

From Edward Tufte: every visible stroke, fill, and glyph should carry information.

- **Label directly.** Put `12k`, `Q1`, `hit`, `miss`, or `@svjeez/geo` right beside the geometry it names. Avoid legends that force the eye to bounce back and forth.
- **Strip chart junk.** When bars carry direct values above them, skip heavy gridlines, outer plot boxes, and redundant y-axis labels.
- **Use `stack()`, `grid()`, `center()`, and `align()` for structure** instead of hand-nudging coordinates—layout stays honest when values or text change.

## Micro-optical and geometric precision

Passing `svjeez check` guarantees shapes fit the canvas, not that they align optically. Inspect tight `@2x` or `@4x` crops for these craft failures:

- **Bounding-box vs. optical alignment:** Do not place strikethroughs, underlines, arrows, or framing brackets blindly at a text node's nominal box center. Align strikethroughs to the actual x-height / cap-height optical midline (measured from the rendered SVG baseline), and optically center asymmetric glyph groups inside caliper brackets.
- **Unnormalized specimen weight:** Sibling icons, badges, or geometric specimens must share one optical visual diameter (~36–40px, not a `50px` circle beside a `32px` square).
- **Broken geometric relationships:** Keep arcs concentric with their pivots, taper math curves smoothly to the baseline instead of leaving vertical cliff walls at the canvas edges, align shaded region cutoffs to exact curve valleys/inflections, and match overlay stem endpoints to the exact pixel so underlying strokes never peek out.
- **Accidental pareidolia:** Check dot clusters, node triads, and symmetric markers in `sheet.png` for unintended faces or awkward silhouettes; rearrange into deliberate grids, linear stacks, or honest coordinates.
- **HiDPI / Retina rendering traps:** Always verify key frames at `--scale 2`. Short zero-width vertical `<line>` strokes animated via `pathLength="1"` / `stroke-dashoffset` (or vertical `<mask>` draws) can disappear in Chromium at `2×` DPR; prefer top-anchored `scale: [1, 0] → [1, 1]` hairline `rect()`s or discrete staggered dash pills for short vertical guides.

## Typography and color

For font pairing heuristics, 60 / 30 / 10 color balance, tinted dual-theme neutrals, and aesthetic registers, read [aesthetics.md](aesthetics.md). Keep these structural rules on every canvas:

- **Two roles max per scene** (e.g. display/editorial face + mono for identifiers and numerals).
- **Obvious scale steps.** Avoid pairing near-identical sizes (e.g. `16px` next to `18px`). Separate hero numerals/titles, primary labels, and quiet metadata clearly.
- **Tune tracking by size.** Large display text (`>= 28px`) usually wants slight negative `letterSpacing`; small mono labels (`11–13px`) want `0` or slight positive tracking.
- **Design for embed width, not canvas pixels.** A `1280×720` scene viewed at `640px` in a README halves every font size (`12px` becomes `6px`—unreadable). Author at or near real display width (such as `720×420`) or size type explicitly for downscaling.

## Texture and depth

- Reach for `noise()`, `emboss()`, and layered fills when tactile illustration is the subject—not as decorative grain over clean UI diagrams.
- Keep filtered and textured layers still and move plain vector shapes above them so playback stays smooth (`svjeez perf`).
