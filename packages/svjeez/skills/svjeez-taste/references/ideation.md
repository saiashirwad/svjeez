# Ideation: escaping local minima

Good taste rules catch bad execution, but running a strict editor while inventing a concept pushes you straight back to the safest cliché—code on the left, bordered card on the right, or a feature grid.

Separate **divergent ideation** (editor off) from **convergent taste filtering** (editor on).

## Why first ideas converge

Three forces pull animated SVG concepts toward the same local minimum:

1. **Typicality bias:** default single-shot generation picks the single highest-probability visual trope for a topic.
2. **Early constraint collapse:** worrying about API ergonomics, layout rules, and copy budgets during brainstorming deflects unusual concepts back into safe templates.
3. **Example anchoring:** concrete examples in earlier scenes—or in this skill (`sales.ts`, two-box `arrow()`, pelicans)—become new templates if you do not push past them.

## The Diverge → Converge loop

Run this 30-second pass before answering the four lock-in questions in [SKILL.md](../SKILL.md) or writing any code. Keep pitches to 2–3 lines each.

### 1. Turn the editor off

Suspend layout, copy, and implementation rules for the pitch round. Do not design helper components or check API details yet.

### 2. Name and burn the default

Write your #1 most obvious visualization of the brief in one sentence—then ban that structure for the rest of the brainstorm.

- Example default to burn: *"Split screen with TypeScript on the left and a bordered preview card on the right,"* or *"four feature cards fading in."*

### 3. Sample the tail (`p < 0.10`)

Instead of picking "the best idea," pitch **4–5 distinct concepts** and tag each with an estimated typicality probability `p` (how likely it is to be your first default answer). Require at least **3 candidates from the tail (`p < 0.10`)**.

Forcing a probability distribution pulls concepts out of the central mode without sacrificing coherence.

### 4. Spread candidates across orthogonal grammars

Do not pitch five slight variations of the same layout. Place each candidate in a different visual grammar—ideally spanning two independent axes (for example `literal ↔ abstract` × `minimal ↔ mechanical`):

- **Silent-film proof:** prove the claim with zero prose—geometry, timing, and state change only.
- **Extreme macro:** zoom 10× into one detail (a single token diff, bezier handle, byte, or joint) instead of drawing the whole system.
- **Single continuous object:** one hero geometry stays on screen from start to finish and transforms (`track(geomA).to(geomB)`, `morph()`, `rig()`) with no card swaps.
- **Physical mechanism:** map the software behavior onto a real-world instrument or physical process that shares the same mechanic. Derive it from the subject's own physics rather than a recycled metaphor list.
- **Consequence-first:** open on the finished artifact or the failure state, then peel back or rewind to reveal the cause.

### 5. Apply one subtractive disruptor (when pitches feel flat)

If the tail pitches still look predictable, rewrite one candidate under a single creative constraint:

- *"Nothing fades in—every element enters by transforming out of something already on screen."*
- *"Prove the point with at most six words across the entire scene."*
- *"Make the failure mode or edge case the hero instead of the happy path."*

### 6. Turn the taste editor back on (Converge)

Pick the **one** candidate with the highest *surprise × instant legibility*. Reject ideas that are weird without making the claim clearer.

Then lock it down with the four questions in [SKILL.md](../SKILL.md) and apply [subject.md](subject.md), [copy.md](copy.md), [design.md](design.md), and [motion.md](motion.md) to cut excess and execute cleanly.

## Anti-anchoring rules

- **Never copy this skill's own examples as defaults.** Treat `sales.ts`, bar charts, and sample diagrams in these references as illustrations of principles, not a menu of motifs.
- **Vary visual grammar across shots.** In a multi-shot film, avoid repeating the same composition twice in a row unless continuity (one keyed element carried across the cut) is the point.

## Flagship films: separate contexts

For hero or launch videos where a single brainstorm still clusters around one motif, generate 2–3 independent pitches in separate subagent contexts—each given only the brief and one assigned visual grammar—then pick or synthesize the strongest direction before coding.
