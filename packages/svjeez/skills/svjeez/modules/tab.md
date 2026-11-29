# `@svjeez/tab`

Guitar tablature with rhythm (stems, beams, flags, rests, tuplets) drawn from a small text form, plus the edit,
theory and playback pieces a tab editor needs.

## Setup

```sh
npm install @svjeez/tab svjeez
```

## Mental model

- **Score text:** one measure per `|`. `q`, `e`, `s`… set the note value (`.` dots it); `5/3` is fret 5 on string 3
  (1 is the highest); `+` joins a chord; `r` rests; `3{ e … }` is a tuplet; `h p s` slur and slide, `b` bends, `~` vibrato,
  `x` mutes, `(5)` ghosts, `<12>` harmonics, `-/3` ties. `@Am7` and `@key:F#m` set the harmony from that beat on.
  `parse(text)` reads it and `format(score)` writes it back.
- **Drawing:** `tab(props)` returns a node; `measureTab(props)` gives its `size` and the `end` time first, so the scene can
  be sized to fit. Measures wrap at `width`. Colors come from `colors` (`ink`, `line`, `muted`, `accent`); `style` sets
  each part's color, opacity and width.
- **Playback:** `play: { start, bpm }` moves a cursor through the SVG. Add `clock` and drive it from the page with
  `player()` from `@svjeez/tab/page`; `tabTimeline(props)` maps beats to times and positions for seeking and selection.
- **Per-note looks:** `notes(info)` returns a color, a label or a translucent mark per note. Compose them with `layer`,
  `within`, `when`, `byDegree` (over the chord in effect), `byScaleDegree` (over the key) and `labels`.
- **Edits:** a `TabTool` returns new beats, tab text, or a score for a range; `applyTool` runs it. `TOOLS` has transpose,
  octave, invert, refinger and more. A score, tuning or edit the library can't take throws a `SceneError` that says why.

```ts
import { byDegree, measureTab, tab } from "@svjeez/tab";
import { font, group, scene } from "svjeez";

const geist = font.load("https://cdn.jsdelivr.net/fontsource/fonts/geist@5.3.0/latin-400-normal.ttf");
const props = {
  score: "@Em q 0/6+2/5+2/4 e 0/6 2/5 h 3/6 | w 0/6+2/5+2/4+0/3 |",
  font: geist,
  width: 600,
  at: [20, 20] as const,
  colors: { ink: "#e5e5ea", line: "#7c7c82", muted: "#a1a1a6", accent: "#ff9f0a" },
  play: { start: 0, bpm: 90 },
  notes: byDegree({ R: { mark: "#ff9f0a" } }),
};
const { size, end = 0 } = measureTab(props);

export default scene({ size: [640, size[1] + 40], duration: end + 1 }, () => group([tab(props)]));
```

## API map

| Export | Summary |
|---|---|
| `tab(props)`, `measureTab(props)` | Draw the tab; measure its size and end time. Props: `score`, `font`, `width`, `colors`, `style?`, `notes?`, `size?` (12), `tuning?`, `play?`, `at?`. |
| `parse`, `format`, `select`, `harmonyAt` | Text to score and back; the text of a beat range with its harmony; the chord and key in effect at a beat. |
| `applyTool`, `replaceText`, `replaceBeats`, `beatsIn` | Edit a beat range with a tool, tab text or beats. |
| `TOOLS`, `transpose`, `octave`, `invert`, `refinger`, `toPosition`, `reverse`, `nameChords`, `playable` | Built-in tools and the voicing search they use. |
| `layer`, `within`, `when`, `byDegree`, `byScaleDegree`, `labels` | Compose `notes` highlights. |
| `tabTimeline`, `beatAt`, `timeAt`, `pointAt`, `beatNear`, `rangeOf`, `spanOf`, `areasOf` | Beats against time and position. |
| `chordOf`, `chordNamed`, `keyNamed`, `degreeOf`, `scaleDegreeOf`, `fingerings`, `voicings`, … | Music theory and fretting. |
| `player`, `playback`, `overlay`, `pointIn` (`@svjeez/tab/page`) | Play, pause and seek a drawn tab in the page; draw selections over it. |
