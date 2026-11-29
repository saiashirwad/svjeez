# Aesthetics: font, color, and register pairing

Default AI output converges on one look: Inter or Geist on flat white or pure black, generic gray boxes, and a purple-blue glow. Use pairing heuristics—not a canned menu—to derive typography, color, and material craft directly from the subject.

## Context first

Before inventing a visual system, check the host repository or site:

- If the scene lives inside an existing site, docs repo, or design system, **inherit its tokens and fonts** so the graphic feels native rather than pasted in.
- Invent a fresh aesthetic register only for standalone explainers, launch films, or exploratory pieces.

## Font pairing heuristics

### 1. Concord, Contrast, never Conflict

- **Concord (single family):** One disciplined family across titles, labels, and numbers—separated by clear weight, scale, and color—often beats a forced second font.
- **Contrast (two distinct forms):** Pair faces that differ clearly in structure and purpose (for example, an editorial serif display face paired with a crisp technical mono for data, coordinates, and indices).
- **Conflict (avoid):** Never pair two near-identical grotesques (such as Inter + DM Sans + Roboto) in the same scene. The eye registers an accidental mismatch rather than hierarchy.

### 2. x-Height and glyph distinction

- **Compensate x-height:** Editorial serifs often have lower x-heights than modern sans or mono faces. When a serif title sits beside a mono tag, tune their sizes optically so neither looks unexpectedly tiny.
- **Pass the `1lI` / `O0` test:** For code, math variables, probabilities, or coordinates, pick a mono or technical sans where `1`, `l`, `I` and `0`, `O` are unmistakable at embed width.
- **Use italics sparingly as a semantic layer:** Italic serif or mono works well for variables, mathematical symbols, or parenthetical asides—not whole paragraphs.

### 3. Match voice to material

- Avoid the **"editorial costume"**: slapping a high-contrast magazine serif onto a dense systems telemetry diagram just to look custom.
- Avoid sterile terminal monospace on a warm storytelling or conceptual explainer where an editorial serif or humanist sans fits the tone better.

## Color pairing heuristics

### 1. Functional 60 / 30 / 10 weight

Translate 60 / 30 / 10 by visual role rather than literal area:

- **60% canvas:** Quiet environmental ground that absorbs glare and lets geometry breathe.
- **30% structure:** Primary ink, axes, hairlines, muted labels, and resting geometry.
- **10% accent:** One vivid focal color reserved strictly for *active / changed / selected*.

Avoid **timid pastel spreads** where every region gets a soft tint of equal saturation and the eye has nowhere to land.

### 2. Tinted neutrals and dual-theme discipline

Pure `#FFFFFF` / `#000000` can feel sterile outside stark Swiss layouts. Injecting a subtle temperature tint unifies canvas, fills, and ink:

- **Warm paper / espresso:** Warm off-white paper (`#F7F4EE`) + deep warm charcoal (`#1C1917`) in light mode; deep warm charcoal/ink (`#12100E`) + parchment ink (`#F2ECE2`) in dark mode.
- **Cool slate / obsidian:** Cool mist (`#F5F7FA`) + deep slate (`#131722`) in light mode; deep ink-slate (`#0B0E14`) + crisp silver (`#EDF1F7`) in dark mode.
- **Never naively invert dark mode:** Keep each semantic accent's hue angle stable across schemes, then re-tune its luminance and chroma so thin strokes neither vanish nor halo on dark ground. Always verify both schemes with `svjeez check --browser` and `svjeez frames --color-scheme dark`.

### 3. Semantic color locking

- Use **one primary accent** for attention, focus, and selection.
- Introduce a **second semantic hue** only when two opposing states must read at a glance (for example, vermilion for ban/error vs. cobalt/emerald for selected/passing).
- Never use arbitrary rainbow palettes or default purple-to-indigo glow gradients unless the brand or data genuinely encodes that many categories.

## Orthogonal aesthetic registers (compass, not a fixed menu)

Pick a register that fits the brief's material—never repeat the same register across unrelated projects just because it appears here:

| Register | Best fit | Typography pattern | Surface & color feel | `svjeez` craft cues |
|---|---|---|---|---|
| **Swiss technical** | Product mechanics, data flow, clean UI state | Grotesque sans + tabular mono (or single grotesque) | Crisp paper/obsidian ground, neutral hairlines, one signal accent | Bare canvas, tight optical grids, crisp 1.5–2px strokes |
| **Editorial broadsheet** | Conceptual essays, research explainers, analytical stories | High-contrast serif display (e.g. *Newsreader*, *Instrument Serif*, *Fraunces*) + crisp mono annotations | Warm paper & espresso ink (dark: deep warm charcoal & parchment), muted terracotta/vermilion + deep teal/cobalt accents | Generous margins, fine rules, serif headlines with tabular mono data |
| **Instrument / schematic** | Protocols, timing diagrams, physics, hardware | Technical mono + restrained neo-grotesque | Deep cool slate or drafting vellum, fine ticks, luminous cyan/amber readouts | Coordinate ticks, hairline crosshairs, exact geometric arcs |
| **Tactile print / risograph** | Illustrative metaphors, playful stories, brand spots | Expressive humanist sans or display serif + light mono | Warm off-white stock, 2–3 ink palette with deliberate overlap | Static `noise()` paper/ink texture layer underneath crisp moving vector shapes |

## Typography and color failure modes

Check every scene against these recurring AI anti-patterns:

- **Default median look:** Unjustified Inter + purple/indigo gradients + soft drop shadows on white/black cards.
- **Font conflict:** Pairing two nearly identical sans-serifs with slightly mismatched proportions.
- **Timid palette:** Five equally muted colors fighting with no clear focal accent.
- **Naive dark-mode inversion:** Blinding neon strokes or low-contrast muddy fills when switching schemes.
- **Glassmorphism without layering:** Frosted translucent panels floating over busy graphics without physical depth or readability.
- **Aesthetic costume:** Applying an ornate font or texture that contradicts the technical subject.
