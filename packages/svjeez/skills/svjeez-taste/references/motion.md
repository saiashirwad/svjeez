# Motion, movement, and pacing in svjeez

Good motion looks calm because most of the frame stays still until it is its turn. Weak AI motion is either flat and slow, or hyperactive—everything popping in from `scale: 0` at the same time.

## Core principles

1. **Every motion has a cause.** Animate to show a state change, preserve spatial identity across a transition, or direct the eye to the next beat. Cut idling wiggles, decorative bobs, and background pulses whenever the viewer is trying to read.
2. **Restraint beats spectacle.** Shorter distances, gentler scales, and fewer simultaneous tracks almost always look more refined. When motion feels loud, cut travel distance and overshoot by 30–50%.
3. **Stillness is half of pacing.** A change that doesn't hold long enough to register never landed. Script deliberate pauses after every meaningful beat.

## Curves and physics

Grounded in Emil Kowalski's and Jakub Krehel's motion principles, mapped to `svjeez`:

- **Entrances: `ease.out` or a settled `ease.spring()`.** Never use `ease.in` on an entrance—it starts slow and feels sluggish. Arriving elements should start decisively and decelerate cleanly to rest.
- **Exits: `ease.in` or a brisk `ease.out`.** Make exits shorter than entrances (~60–75% of enter duration) so departing elements clear the stage without lingering.
- **In-place state changes and `morph()`s: `ease.inOut` or `ease.spring()`.** Things already on screen accelerate smoothly out of rest and settle cleanly (`ease.inOut`), or react to a trigger with a crisp spring (`ease.spring({ stiffness: 280, damping: 28 })`, letting `span(start)` infer settle duration).
- **Continuous mechanical motion: `ease.linear`.** Spinners, playheads, and constant-speed sweeps use `ease.linear` so loops never stutter at the seam.
- **Use `ease.pop` sparingly.** `ease.pop` overshoots noticeably. Keep it for small punctuation (a dot landing, a checkmark confirming, a playful mascot hop)—not for panels, cards, text blocks, or whole slides.

## Scale, travel distance, and origin

- **No `scale: 0` for cards, panels, or text.** Real UI surfaces don't materialize from zero pixels; `scale: 0` looks cartoonish. Enter panels and chips from `from: { opacity: 0, scale: 0.95 }` or a tight vertical shift `from: { opacity: 0, offset: [0, 10] }`.
- **Keep travel distances short.** A `8–16px` rise over `0.35–0.5s` with `ease.out` reads sharp; flying `80px` across the canvas looks floaty.
- **Pivot where the motion originates.** Match `origin` to the physical anchor: bars grow from their bottom edge, callouts scale from the side facing their trigger (`origin: "left"` or `{ own: [x, y] }`).

## Timing and rhythm

- **Micro-beats (`0.2s–0.45s`):** label reveals, caret moves, highlights, checkmarks, panel appearances.
- **Main state changes (`0.5s–1.0s`):** `draw` strokes, `morph()` transitions rearranging bars or equations, map route arcs.
- **Tight staggers:** use `span(start, dur).cascade(n, step)` with `step` around `0.06s–0.16s` for sibling items (bars, cards, rows). Long `0.5s` gaps between identical items drag unless each item triggers its own distinct event.
- **Overlap exits and entrances.** Avoid dead blank gaps between shots. Overlap transitions by `0.15s–0.3s` with `series({ gap: -0.25 }, [...])`, or carry a shared keyed element across the cut with `series({ gap: -0.5, share: "frame" }, [...])`.
- **Leave real cognitive breath.** Hold still for `0.8s–1.5s` after every key morph or reveal (longer when there is code or text to read). First-time viewers need roughly twice the reading time the author expects.

## Choreography and continuity

- **One focal move per beat.** When code edits on the left and a graphic responds on the right, let the edit land *first*, wait `0.2s–0.4s`, then run the chart `morph()`. Moving both simultaneously splits attention.
- **No premature spoilers.** Do not paint the winning item in accent color, add a special border to it, or visually single it out *before* the selection beat arrives. Keep sibling candidates at equal visual weight during divergence so convergence lands as an actual decision.
- **Clean transition lanes (no crossing paths).** When items glide from one arrangement to another (such as a 1D row expanding into 2D quadrants), map neighbors to matching sides so moving objects never pass directly through or behind each other mid-flight.
- **Stroke before fill.** When an outline draws onto the canvas, delay its under-curve or interior fill until the stroke finishes (or nears completion) so the fill never leaks ahead of the drawing pen.
- **Avoid universal fade-up monotony.** Do not enter every shape, curve, and card with the same generic `offset: [0, 10]` fade-up. Match the entrance to the object's physical role (`draw` for paths, `ride()` for trajectories, `morph()` for transformations, `scale` from anchor for stems and bars).
- **Prefer `morph()` over fade-swap.** When a chart reorders, an equation rearranges, or code edits in place, give shared nodes matching `key`s and call `morph()` (or `morph.between()`) so the eye tracks identity instead of re-parsing a new image.
- **Preserve continuity across shots.** Use `series({ gap: -0.5, share: "stage" }, [...])` when an outer frame, pill, or element carries from one shot into the next.
- **Move in reading order.** Left-to-right or top-to-bottom for pipelines, code, and equations; hub-to-destination for map routes.

## Loops, `still`, and playback smoothness

- **Choose `loop: false` vs `loop: true` deliberately.** Explain-once films and walkthroughs usually use `loop: false` (or hold generously at the settled result before smoothly rewinding). Ambient loops (`loop: true`) must return cleanly to `0s` with `exit()` or `.rewind()`—never snap back abruptly.
- **Pick `still` intentionally.** Set `still` to a timestamp where the graphic is settled and self-explanatory for `prefers-reduced-motion` viewers, and verify it in `sheet.png`.
- **Protect 60 fps.** Choppy playback ruins good timing. Keep filtered/textured layers static, fade finished shots to `opacity: 0` so svjeez culls them, use `rig()` over high-sample `brush()` for articulated parts, and check long scenes with `svjeez perf`.
