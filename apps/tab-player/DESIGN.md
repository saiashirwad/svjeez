# Tab Player — Direction Lock: Harmonic Ink Seismograph Reed Loom

Living interactive reference: [`./design/reed-loom.html`](./design/reed-loom.html) (open directly in any browser to feel the motion, spacing, vernier tempo, and translucent plume density).

## 1. Invented object & spatial grammar

Replace static wrapped PDF-style tablature rows and the top transport toolbar with a single continuous **Seismograph Reed Loom**: six taut, gauge-calibrated guitar strings running edge-to-edge through a vertical **Pick-Reed**.

- **Proportion (~15% wake / ~82% forward runway):** Anchor the Pick-Reed near the left (~`15%` of viewport width, e.g., `112px` in a `720px` stage) so the guitarist sees **~2 full 4/4 measures ahead** at normal tempo while keeping a tight, expressive trailing seismograph wake on the left.
- **Strings (monochrome by real physical gauge):** All six strings render in neutral graphite ink differentiated solely by vertical slot (`e B G D A E`, top to bottom) and physical gauge (`0.85px`, `1.05px`, `1.30px`, `1.65px`, `2.05px`, `2.50px`). On strike, the active string briefly adopts the sounding note's harmonic ink.
- **Borderless Harmonic Ink plumes (right of the reed):** Never draw circular note beads or stroked boxes/triangles. Every note casts a **borderless, exponentially tapering translucent ink wash** (`linearGradient` fading from attack opacity to `0.01` along the beat's duration) so rhythm and sustain read spatially at 100+ BPM:
  - **Plucked note:** Soft rounded attack tapering smoothly to a point along duration; zero stroke outline.
  - **Harmonics (`<12>`, `<7>`, `<5>`):** Symmetric bell-envelope shimmer plume (no outline) with a tiny hollow diamond glint beside the fret digit.
  - **Bends (`b`, `b.5`, `b1.5`):** Soft translucent upward pitch-lift veil curving off the string to target pitch, paired with a single crisp curved pitch-trajectory line on its upper edge and subtle `full` / `½` label.
  - **Vibrato (`~`):** Undulating translucent ribbon with a whisper-thin wave along the centerline.
  - **Legato (`h`, `p`, `s`):** Subtle curved slur arc (`h`/`p`) or dashed glide (`s`) linking consecutive notes on the same string.
  - **Dead notes (`x`):** Short damped cross-hatch directly on the string.
  - **Chords:** Quiet vertical strum-rake hairline tying simultaneous notes across strings.
- **Typography & rhythm grid:**
  - Fret numerals sit carved inline on the string (`tabular-nums` monospace, clean canvas-color cutout, zero borders).
  - Measure numbers are **bare numerals** (`7`, `8`, `12` — never `m.7` or `m.8`) aligned quietly by the barline, well clear of string 1's degree labels.
  - Chord names (`Em7`, `Am7`, `D5`, `Dsus4`) float directly above the exact beat where harmony changes.
  - Quiet beat hairlines (`2`, `3`, `4`) keep subdivisions effortless to feel spatially.
- **Seismograph decay wake (left of the reed):** Behind the Pick-Reed, each struck string dissolves into a live scrolling acoustic decay waveform tinted by its harmonic role and fading softly into the left edge.

## 2. Color grammar & surface registers

Follow **grayscale-first, 60 / 30 / 10 functional color**: 90% tinted neutral ground and monochrome string/grid structure; hue encodes **harmonic role** (never fingers or string index):

- **`R` (Root) & Pick-Reed spine:** Primary signal accent (`--s-root`)
- **`3 / b3` (Major / minor third):** Secondary semantic hue (`--s-third`)
- **`b7 / 4` (Seventh / suspension / color tone):** Muted tertiary hue (`--s-ext`)
- **`5` & passing tones:** Quiet neutral ink (`--s-neut`)

Default light/dark pair: **Archival Paper** (light) + **Studio Graphite** (dark), with **Drafting Slate** as an optional cool schematic register:

| Token | Archival Paper (Light) | Studio Graphite (Dark) | Drafting Slate (Alt) |
| --- | --- | --- | --- |
| `--s-bg` (canvas) | `#F6F3EC` | `#111316` | `#F3F5F8` |
| `--s-bg-2` (deck) | `#EFEAE0` | `#171A1F` | `#E8EDF4` |
| `--s-ink` (primary ink) | `#1E1B18` | `#ECEAE4` | `#141923` |
| `--s-ink-2` (muted) | `#766F66` | `#888D97` | `#616B7C` |
| `--s-root` (`R` / Reed) | `#C84B28` | `#DF7A32` | `#2558D6` |
| `--s-third` (`3 / b3`) | `#216E73` | `#52B59E` | `#C45732` |
| `--s-ext` (`b7 / 4`) | `#7C5295` | `#A98CE0` | `#267B62` |
| Plume attack opacity | `0.26` (`0.12` neutral) | `0.34` (`0.15` neutral) | `0.24` (`0.11` neutral) |

Supported ink layers (cycled directly from the deck's borderless plume key):
1. **Harmonic Ink (default):** Chord-relative degrees (`R`, `3`/`b3`, `b7`/`4`).
2. **Key Degrees:** Scale-relative degrees over the active `@key:` (`1`, `b3`, `4`, `b7`).
3. **Clean Ink:** Monochrome plumes; only the Pick-Reed holds accent hue.

## 3. Bespoke instrument controls (no generic web chrome)

- **No top bar.** Active chord name sits quietly just left of the Pick-Reed cap.
- **Pick-Reed Transport Cap:** Clicking the architectural circular cap atop the Pick-Reed (or pressing `Space`) toggles play/arrest (`RUN` / `HOLD`).
- **Direct string scrub:** Drag horizontally anywhere across the 6 strings to scrub time smoothly through the Pick-Reed.
- **Integrated Chapter Timeline Rail:** Runs directly beneath the strings with a subtle full-song register silhouette, chapter ticks (`1 INTRO`, `5 VERSE`, `9 LEAD`, `12 HARMONICS`), vernier playhead needle, and loop clamp brackets. Click or drag anywhere to jump/scrub.
- **Engraved Vernier Tempo Ruler:** Custom hairline SVG tick scale (`55–145 bpm`) with a knife-edge sliding needle (drag or scroll wheel). Changing tempo **elastically stretches/compresses** horizontal beat spacing (`PX_BEAT ∝ 1 / bpm`) so slower practice tempo physically breathes wider.
- **Hairline Barline Loop Clamp (`CLAMP`):** Snaps twin vertical hairline clamp jaws onto both the bottom chapter rail and the actual measure barlines on the loom.
- **Living Acoustic Audio String (`MUTE` / `LIVE`):** Flat hairline when muted; physically vibrates in real-time sine sympathy with playback energy when unmuted.

## 4. Platform path (`@svjeez/tab` & `apps/tab-player`)

- **Clock & note stream:** Drive horizontal translation, active strike detection, and seismograph amplitude directly from `Timeline.beats` (`packages/tab/src/timeline.ts`) and `Playback.changes` (`src/stage/playback.ts`).
- **Harmonic Ink coloring:** Compute roles straight from `degreeOf()`, `scaleDegreeOf()`, and `harmonyAt()` (`packages/tab/src/theory.ts`), and map user-scoped highlight layers (`doc.layers` / `within(range, h)`) onto plume tinting and degree labels.
- **Loop & tempo:** Wire the Vernier Tempo ruler to `Control.SetRate` and the Barline Loop Clamp to `Control.SetLoop` / `spanOf(timeline, range)`.
- **Long scores (800 measures):** Virtualize visible beats inside `[time - wakeBeats, time + runwayBeats]` so rendering cost stays O(visible beats) regardless of piece length, while the Chapter Rail silhouette is pre-aggregated once per `Drawing`.
- **Selection & Agent Bridge (downstream refinement):** Keep existing `AgentBridge`, `snapshot`, tools, and undo/redo intact; drag-clamping a span on the strings or chapter rail selects `BeatRange` and surfaces tools / agent prompts without bringing back a static top toolbar.

## 5. Anti-retreat guardrails

When implementing this direction, do **not** silently retreat to familiar web-app widgets:

- **No top `TransportBar`** or redundant active-chord / interval-spelling header strip.
- **No native `<input type="range">` browser sliders** (keep the engraved Vernier ruler).
- **No generic rounded pill buttons** (`Pause`, `Loop`, `Audio`, section pills) — keep all controls in the hairline instrument deck & embedded reed/rail grammar.
- **No outlines on sustain plumes** and **no circular fret beads** — keep borderless translucent decay washes.
- **No `m.` prefix on measure numbers** — bare numerals only (`7`, `8`, `12`).
- **No 6-color rainbow strings** and **no always-on fingering-diagram drawer** — spend hue strictly on harmonic role and the Pick-Reed.
