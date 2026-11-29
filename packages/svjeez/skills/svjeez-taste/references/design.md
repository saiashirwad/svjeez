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

## Typography

- **Two roles max per scene** (typically one sans for display/UI labels + one mono for code, filenames, numerals, and package names).
- **Obvious scale steps.** Avoid pairing near-identical sizes (e.g. `16px` next to `18px`). Separate hero numerals/titles, primary labels, and quiet metadata clearly.
- **Tune tracking by size.** Large display text (`>= 48px`) usually wants slight negative `letterSpacing` (`-0.03em` to `-0.05em` in px); small mono labels (`12–14px`) want `0` or slight positive tracking.
- **Design for embed width, not canvas pixels.** A `1280×720` scene viewed at `640px` in a README halves every font size (`12px` becomes `6px`—unreadable). Check legibility scaled down to the real display size.

## Color and dual-theme discipline

- **Tight palette budget:** 1 `background`, 1 optional quiet `surface`, 1 primary `text`, 1 `muted`, 1 subtle `line`, and **1 primary accent** meaning "active / changed / look here." Add extra semantic accents only when distinct roles require them (syntax highlighting, equation variables, ok vs. error).
- **Accent means attention.** Keep resting geometry neutral (`theme.strong` / `theme.muted`) so vivid color immediately marks the active bar, moving packet, or edited token.
- **Keep color meanings stable.** If `theme.blue` marks the active bar in shot 1 and variable `a` in shot 2, keep semantic roles consistent within each graphic.
- **Author `light` and `dark` tokens with care.** Never blindly invert hex codes. Verify contrast, line weight, and accent balance in both schemes with `svjeez check --browser` and `svjeez frames --color-scheme dark`.

## Texture and depth

- Reach for `noise()`, `emboss()`, and layered fills when tactile illustration is the subject—not as decorative grain over clean UI diagrams.
- Keep filtered and textured layers still and move plain vector shapes above them so playback stays smooth (`svjeez perf`).
