# Working with the tab player

One server (`server/main.ts`, Bun) holds everything: the library of pieces, each piece's log (its only history), and the
takes, drills and conversation kept next to it, in SQLite. The page (`src/`) talks to it over one WebSocket (`/ws`) and the
library's HTTP API (`/api`); agents talk to it over MCP (`/mcp`). `model/` is the contract both sides share:
`model/protocol.ts` describes the socket step by step.

## Run it

- `bun run dev`: the server on port 5300 and Vite on 5190 together; Vite proxies `/api`, `/ws` and `/mcp` to the server.
- `bun run server`: the server alone. `TAB_PORT` sets its port (default 5300), `TAB_DB` its SQLite file (default
  `.data/tabs.sqlite`, ignored by git). An empty database starts with one demo piece.
- `bun run test`, `bun run typecheck`.

Connect an agent (no page needed; every tool acts on the store):

```sh
claude --mcp-config '{"mcpServers":{"tab":{"type":"http","url":"http://localhost:5300/mcp"}}}'
```

## The nouns

- **piece**: title, tuning (open strings as MIDI pitches, string 1 the highest), meter, tempo, measures. It stores pitches,
  rhythms and harmony, never frets: frets are worked out from the tuning on every read, so retuning keeps every pitch.
- **measure**: beats (each with its own duration) and chord and key marks. Measures have ids; tools number them from 1.
- **passage**: a stretch of measures ("9-12"), stored as a span of measure ids so it survives edits around it.
- **take**: a proposed version of a passage. Agents give music as takes; the user auditions them and keeps one, which is
  one undoable step ("Kept take 'Bebop' for m. 9–10").
- **drill**: a practice setup: a loop, a fixed tempo or a ramp, and the mix.
- **message**: the user's Cmd-K ask (with the passage they selected), or an agent's reply.

## Tools

- `tab_pieces`: the library, which piece the user has open and their selected passage.
- `tab_read { piece?, measures? }`: tab text with `# m.N` per line, the tuning, tempo, the user's focus and waiting takes.
- `tab_analyze { piece?, measures? }`: each beat's chord, chord tones and key; each note's pitch, degree and scale degree.
- `tab_propose { piece?, measures, takes: [{ label, text | notes, near?, strings? }] }`: offer takes. The default way to give
  the user music.
- `tab_apply { piece?, measures, text | notes, label? }`: change the piece itself, one undoable step authored "agent". Only
  when the user asked for the change outright.
- `tab_run { code, piece?, measures?, as?: "take" | "edit" }`: TypeScript on the piece as frets (`score`, `tab`, `tuning`,
  `open`, `range`) in a Bun subprocess with a 10 s limit. A returned score's changed measures become a take, or an edit.
- `tab_new_piece { title?, text | changes, tuning?, tempo? }`, `tab_set { piece?, title?, tempo?, tuning? }`.
- `tab_drill { piece?, name, measures?, bpm | ramp, sound? }`.
- `tab_next_message { timeout_s? }` and `tab_reply { message, text, take_ids? }`: the Cmd-K loop.
- `tab_save_tool { id, title, code }`: writes `tools/<id>.ts` (see Add a tool).

`piece` defaults to the piece the user has open.

## The Cmd-K loop

1. `tab_next_message` waits for the user's next message: `{ message, piece, measures, text, passage }`. `measures` is null
   for a chat message about the whole piece.
2. Do the work: usually `tab_propose` takes for those measures.
3. `tab_reply { message, text, take_ids }`. The user sees the reply in the conversation with the takes beside it.
4. Go back to 1.

## Think in music, then fret

Never assume standard tuning: `tab_read` shows it. Read the harmony with `tab_analyze`, compose in pitches and degrees
(chord tones on strong beats, guide tones resolving by step), then write pitch text (`notes`) and let the server fret it:

```text
@Dm7 e D4 F4 A4 C5 E5 C5 A4 F4 |
@G7 e F4 B4 D5 F5 E5 D5 B4 G4 |
```

`near` picks the position and `strings` [highest, lowest] keeps a bass line low. Keep it playable: a hand spans 4 or 5 frets.

## Tab text

One measure per line, each ending in `|`. Tokens are separated by spaces. Strings count from 1, the highest.

```text
w h q e s t        note value for the beats after it; add . for a dot (q. = dotted quarter)
5/3                fret 5 on string 3
0/6+2/5+2/4        a chord: notes joined by +
r                  a rest
/                  a rhythm slash (lead-sheet comping)
3{ e 5/1 7/1 8/1 } a tuplet: three in the time of two
x/5 (5)/3 <12>/2   dead, ghost, harmonic
-/3                tied from the last note on string 3
5/3h 7/3           h, p or ^ slur to the next note on the string; s slides
7/3b 7/3b.5 5/2~   bend a full step or a half; vibrato
# comment          to the end of the line
@Am7               the chord from the next beat on, across barlines, until the next chord
@N.C.              no chord from here
@key:F#m           the key from the next beat on
@width:1.5         the measure's width as a multiple of its natural width
```

- Every measure starts with a note value: values do not carry across barlines, so a measure reads alone. Text without one
  is refused, naming the measure.
- A passage's text opens with the chord and key in effect at its start. Write them again in a replacement; the harmony
  after the passage stays as it was.
- Frets are for the piece's tuning; the server reads them back as pitches, each pinned to the string it was written on.

## Add a tool

Create `tools/<name>.ts`; it appears in the right-click menu at once. Default-export a `TabTool` or an array of them.
`run` gets `{ score, range, beats, tuning, open }` (`open` = open-string pitches) and returns new beats for the range
(same length keeps measures), tab text, or `{ score, range? }`. Give a `description` only when the title can't say what the
tool does.

```ts
import type { TabTool } from "@svjeez/tab";

const tool: TabTool = {
  id: "mute-all",
  title: "Mute everything",
  run: ({ beats }) => beats.map((b) => ({ ...b, notes: b.notes.map((n) => ({ ...n, fret: "x" as const })) })),
};
export default tool;
```

Helpers from `@svjeez/tab`: `tuningPitches`, `soundOf(open, string, fret)`, `chordOf(pitches)`, `degreeOf`, `nameOf`,
`fingerings(pitches, open)`, `fingeringNear(pitches, open, near)`, `voicings(bass, classes, open)`, `playable(pitches, open, near)`
(nearest playable fingering, trying other voicings of the chord when the exact notes don't fit), and the built-in
`TOOLS` and tool factories (`transpose(n)`, `invert(±1)`, `toPosition(fret)`).

## Highlights

A highlight is a layer: a highlighter applied to a range of beats, or to everything. Layers stack in order, later ones
winning field by field, and move with edits. Different stretches can use different highlighters, which suits harmony that
changes along the piece.

Add a highlighter in `highlights/<name>.ts`; the page picks it up at once. Default-export
`{ id, title, notes }`. `notes` is a `Highlight`: it gets `{ note, beat, index, measure, pitch, name, chord, spelled, degree, key, scaleDegree, tuning }`
and returns a `NoteLook` or nothing. Every part of a `NoteLook` is independent, so use one or all:

```text
color    the number's color              { color: theme.orange }
opacity  the number's opacity
label    shown in place of the fret      { label: "R" }
mark     a translucent mark behind it    { mark: theme.blue }  (a paint: fill .22 and a .6 edge, pill)
         or { fill, fillOpacity, edge, edgeOpacity, edgeWidth, shape: "pill" | "box" | "circle" | "underline" }
```

Combinators from `@svjeez/tab`: `layer(...)` merges highlights, `within(range, h)`, `when(test, look | h)`,
`byDegree({ R: look, "3": look })` (over the chord in effect), `byScaleDegree({ "1": look })` (over the key), and
`labels("degree" | "scaleDegree" | "name" | fn)`. Use theme tokens from `../src/theme.ts` so light and dark both work.

```ts
import { byDegree, layer } from "@svjeez/tab";
import { theme } from "../src/theme.ts";
import type { Highlighter } from "../src/registry.ts";

const highlighter: Highlighter = {
  id: "fifths",
  title: "Fifths",
  notes: layer(
    byDegree({ "5": { mark: { fill: theme.green, shape: "circle" } } }),
    byDegree({ R: { color: theme.orange } }),
  ),
};
export default highlighter;
```

## Backing band

Sound settings carry an optional `band` (`model/sound.ts`): chord comping `pad | swing | bossa | ballad`, bass
`roots | walking | two-feel`, drums `off | swing | bossa | brushes`, and `swing` (0 straight, 0.67 triplet). `songOf`
builds the plain song (notes, click, pad, root bass) plus its chord spans and grid; `arrange(song, band)` (`audio/band.ts`)
swaps in the comping, bass line (`bassline.ts`) and drums for the engine, which re-arranges when the band changes.
Swing delays only the off-beat eighths of notes, comping and drums (`swing.ts`); the cursor stays on the straight grid.
