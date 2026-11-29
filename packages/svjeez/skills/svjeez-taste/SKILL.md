---
name: svjeez-taste
description: Direct visual taste for svjeez animated SVGs and videos—what to show, scene copy, layout and framing, motion and pacing, and `sheet.png` critique. Use when planning, authoring, or reviewing svjeez scenes, promo films, or docs graphics to cut AI-slop slogans, slide-deck grids, and gratuitous motion.
---

# svjeez Taste

`svjeez check` proves a scene compiles, fits the canvas, and meets contrast. It cannot tell whether the scene is worth watching.

Weak animated SVGs fail before the first `shape()` call: they list features instead of showing one concrete event, box everything into a slide deck, move unrelated parts at once, and stamp a marketing slogan on top explaining what the animation already proved.

## Before writing a scene

Answer four questions in one line each. Tighten any vague answer before coding.

1. **What is the one event?** Name the concrete state change the viewer watches happen (e.g. one number in `sales.ts` changes from `9` to `31`, and the bars, highlight, and total update). If you have a list of five capabilities, pick one or split them into separate shots.
2. **What is the hero artifact?** One subject owns the frame (the code + chart, the filmed UI, the equation, the map). Everything else supports it or gets cut.
3. **What moves, and why?** Every track needs a job: show a cause, carry identity across a state change, or guide the eye to the next beat.
4. **What text survives?** Start at zero strings. Keep only concrete identifiers, direct labels, and facts the picture cannot show.

## Reference guides

Load the guide matching the decision or audit you are doing:

| When you are… | Read |
|---|---|
| Choosing what a scene or shot should demonstrate, simplifying real code/UI/data, or cutting filler shots | [references/subject.md](references/subject.md) |
| Writing or auditing headlines, captions, tile labels, badges, or closing cards | [references/copy.md](references/copy.md) |
| Framing the stage, choosing layout, hierarchy, typography, color, or diagnosing slide-deck / bento slop | [references/design.md](references/design.md) |
| Picking curves, durations, entrances, staging, pauses, `morph()` / `series()` continuity, or reviewing pacing | [references/motion.md](references/motion.md) |

Load all four when starting a new promo film or hero graphic from scratch. Load one when running a targeted pass (e.g. a copy audit on an existing film).

## The `sheet.png` director pass

`svjeez frames <file> --sheet` is a critique step, not a formality. Inspect `sheet.png` as an editor:

1. **Squint test (hierarchy).** Does your eye land on one clear subject in half a second? If every card carries equal visual weight, drop borders, crop tighter, or quiet secondary chrome.
2. **Thumb over the headline (copy).** Cover the headline or footer caption. If the visual still makes sense, delete the text.
3. **Beat-by-beat check (motion).** Are two unrelated regions moving at the same time? Is there a still hold after each change so a first-time viewer can read the result?
4. **Stuck-sticker check (subject).** Is a mascot, badge, icon, or label sitting on the frame without acting on the subject? Give it a physical job in the beat or remove it.
5. **Reduced-motion still check.** Inspect the `still` frame on its own. It should read as a finished, balanced graphic—never a half-faded transition or blank stage.

## Audit output format

When reviewing an existing scene or video for taste:

- Group findings under **Subject**, **Copy**, **Design**, and **Motion**.
- Cite exact `file:line` locations (and timestamps or frames from `sheet.png` when rendered).
- For every failing string, quote it, name the rung from [references/copy.md](references/copy.md), and give either `cut` or a plain replacement.
- Skip what already works.
