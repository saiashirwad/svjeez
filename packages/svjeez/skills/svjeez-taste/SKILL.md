---
name: svjeez-taste
description: Direct creative ideation and visual taste for svjeez animated SVGs and videos—escaping local minima, what to show, scene copy, layout and framing, motion and pacing, and `sheet.png` critique. Use when planning, authoring, or reviewing svjeez scenes, promo films, or docs graphics to avoid default clichés, AI-slop slogans, slide-deck grids, and gratuitous motion.
---

# svjeez Taste

`svjeez check` proves a scene compiles, fits the canvas, and meets contrast. It cannot tell whether the scene is worth watching.

Weak animated SVGs fail before the first `shape()` call: they settle for the first obvious layout, list features instead of showing one concrete event, box everything into a slide deck, move unrelated parts at once, and stamp a marketing slogan on top explaining what the animation already proved.

## Before writing a scene

Separate **divergence** (editor off) from **convergence** (editor on).

### 1. Diverge past the first idea

When starting a new scene or film (skip for small edits or copy-only audits), spend 30 seconds on [references/ideation.md](references/ideation.md) before locking layout or code:

1. **Name and burn the default:** state the most predictable visualization in one line and ban it.
2. **Sample the tail (`p < 0.10`):** pitch 4–5 two-line concepts across orthogonal visual grammars, with at least 3 low-probability tail ideas.
3. **Pick one:** choose the concept with the highest *surprise × instant legibility*, then turn the taste editor back on.

### 2. Lock the concept (four questions)

Answer four questions in one line each. Tighten any vague answer before coding.

1. **What is the one event?** Name the concrete state change the viewer watches happen (e.g. one value edits and the layout morphs to match). If you have a list of five capabilities, pick one or split them into separate shots.
2. **What is the hero artifact?** One subject owns the frame. Everything else supports it or gets cut.
3. **What moves, and why?** Every track needs a job: show a cause, carry identity across a state change, or guide the eye to the next beat.
4. **What text survives?** Start at zero strings. Keep only concrete identifiers, direct labels, chapter framing, and invisible facts the picture cannot show.

## Reference guides

Load the guide matching the decision or audit you are doing:

| When you are… | Read |
|---|---|
| Brainstorming a new concept, escaping cliché templates, or breaking creative local minima | [references/ideation.md](references/ideation.md) |
| Picking font pairings, dual-theme color palettes, or an aesthetic register that fits the subject | [references/aesthetics.md](references/aesthetics.md) |
| Choosing what a scene or shot should demonstrate, simplifying real code/UI/data, or cutting filler shots | [references/subject.md](references/subject.md) |
| Writing or auditing headlines, captions, tile labels, badges, or closing cards | [references/copy.md](references/copy.md) |
| Framing the stage, checking layout hierarchy, micro-optical alignment, or diagnosing slide-deck / bento slop | [references/design.md](references/design.md) |
| Picking curves, durations, entrances, non-crossing lanes, pauses, `morph()` continuity and shot timelines, or reviewing pacing | [references/motion.md](references/motion.md) |

Load all six when starting a new promo film or hero graphic from scratch. Load one when running a targeted pass (e.g. a copy audit or aesthetic refresh on an existing film).

## The `sheet.png` director pass

`svjeez frames <file> --sheet` is a critique step, not a formality. Inspect `sheet.png`—and `@2x` full frames (`--scale 2`)—as an editor:

1. **Squint test (hierarchy).** Does your eye land on one clear subject in half a second? If every card carries equal visual weight, drop borders, crop tighter, or quiet secondary chrome.
2. **Thumb over the headline (copy).** Cover the headline or footer caption. If the visual still makes sense, delete the text.
3. **Beat-by-beat check (motion).** Are two unrelated regions moving at once, crossing paths mid-glide, or spoiling a later reveal in accent color? Is there a still hold after each change?
4. **Stuck-sticker & pareidolia check (subject).** Is a mascot, badge, icon, or label sitting idle without acting on the subject—or do dot clusters accidentally form an unintended shape? Fix or cut it.
5. **Optical `@2x` precision check (design).** Inspect key frames at `--scale 2` (and crop dense typography marks at `--scale 4` when needed). Verify strikethroughs/underlines hit optical x-height midlines, icons share visual weight and sit centered inside brackets, arcs stay concentric, and short vertical strokes survive Retina rendering.
6. **Reduced-motion still check.** Inspect the `still` frame on its own in both light and dark schemes. It should read as a finished, balanced graphic—never a half-faded transition or blank stage.

## Audit output format

When reviewing an existing scene or video for taste:

- Group findings under **Subject**, **Copy**, **Design**, and **Motion**.
- Cite exact `file:line` locations (and timestamps or frames from `sheet.png` when rendered).
- For every failing string, quote it, name the rung from [references/copy.md](references/copy.md), and give either `cut` or a plain replacement.
- Skip what already works.
