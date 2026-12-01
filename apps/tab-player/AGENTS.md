# Working with the tab player

The page at `http://localhost:5190` shows a tab. A user selects measures and asks you to change them (Cmd-K), or just
messages you. You answer with
tab text. Everything goes through `bun cli/tab.ts` (run from `apps/tab-player/`; `TAB_URL` changes the host).
It prints JSON and exits 1 on an error, with the reason in the JSON.

## MCP

`mcp/server.ts` is an MCP server (stdio) over the same bridge, with a code mode. Register it from `apps/tab-player/`:
`claude mcp add tab -e TAB_URL=http://localhost:5190 -- bun mcp/server.ts` (use an absolute path elsewhere). The page must be open.

- `tab_state`: tuning, bpm, measure count, selection and its text, tools, highlighters, highlight layers.
- `tab_read { from?, to?, as? }`: measures as text (one per line, `# m.N`) or JSON.
- `tab_write { text, measures? }`: replace the selection, or those measures. Parse errors come back verbatim.
- `tab_run { code, measures? }`: run TypeScript on the score (`score`, `tab` = all of `@svjeez/tab`, `tuning`, `open`, `range`).
  Return a Score or tab text to apply it as one undo step; return nothing for a read-only query. Prefer it for multi-step edits.
  Keep each beat's `tuplet` object when rebuilding beats (spread the beat): tuplets are grouped by identity.
- `tab_save_tool { id, title, description?, code, overwrite? }`: keep a snippet as `tools/<id>.ts` (see Add a tool).
- `tab_select`, `tab_undo`, `tab_highlight`, `tab_unhighlight`: as the CLI commands.
- `tab_wait { timeout? }` and `tab_reply { id, message, failed? }`: the loop below, for Cmd-K messages.

A measure can carry `@width:1.5`, its width as a multiple of the natural one.

The CLI below does the same without MCP.

## The loop

1. `bun cli/tab.ts wait` blocks until the user asks. It prints
   `{ id, instruction, selection, selectionText, score, tuning }`. The page selects that range for you.
   `selection` can be null: the user sent a chat message with nothing selected. Answer it with
   `bun cli/tab.ts done <id> "reply"`; there is nothing to write.
2. Write the new text for `selectionText`, then replace the selection:
   `bun cli/tab.ts write file.txt` (or `write -` with the text on stdin).
   A parse error comes back in the JSON; fix it and write again. `undo` reverts the last edit.
3. `bun cli/tab.ts done <id> "what you did"` (or `fail <id> "why"`). The user sees the message in the thread panel.
4. Go back to 1.

Other commands: `state` (score, tuning, selection, selectionMeasures, bpm, tools, highlighters, highlights), `select <fromBeat> <toBeat>`,
`measures <a> <b>` (1-based, inclusive), `score <file>` (replace everything), `tool <id>` (run a tool on the selection),
`highlight <id> [all|selection|measures a b]` (add a highlight layer), `highlights` (list layers and highlighters),
`unhighlight <n|all>` (remove layer n, numbered from 1), `undo`.

## Tab text

Tokens are separated by spaces. Strings count from 1, the highest.

```text
w h q e s t        note value for the beats after it; add . for a dot (q. = dotted quarter)
5/3                fret 5 on string 3
0/6+2/5+2/4        a chord: notes joined by +
r                  a rest
|                  a barline
3{ e 5/1 7/1 8/1 } a tuplet: three in the time of two
x/5 (5)/3 <12>/2   dead, ghost, harmonic
-/3                tied from the last note on string 3
5/3h 7/3           h, p or ^ slur to the next note on the string; s slides
7/3b 7/3b.5 5/2~   bend a full step or a half; vibrato
# comment          to the end of the line
@Am7               the chord in effect from the next beat on (until another @ chord)
@-                 ends the chord
@key:F#m           the key in effect from the next beat on
```

Chords and keys are harmony: they draw above the staff where they change, and highlights read notes against them
(`R`, `3`, `5` are degrees over the chord in effect). They stay in effect across barlines, so a chord marker covers every
beat after it until the next one. A selection's text opens with the chord and key in effect at its first beat, so you can see
what it plays over; write your replacement in the same form. Edits never change the harmony after the selection.
`name-chords` writes `@` markers where the notes spell a new chord.

A note value stays until changed, and applies across barlines. Write it again at the start of a measure you replace.

## Replacing a selection

`selectionText` has one measure per line, each ending in `|`. Reply with the same number of measures, one per line, each
ending in `|`: every measure then stays in place. A different number of measures puts all the beats in the first one.
Keep the beat count when you only change pitches. The tuning (`state.tuning`, highest string first) decides which
fret gives which pitch.

## Add a tool

Create `tools/<name>.ts`; it appears in the right-click menu at once. Default-export a `TabTool` or an array of them.
`run` gets `{ score, range, beats, tuning, open }` (`open` = open-string pitches) and returns new beats for the range
(same length keeps measures), tab text, or `{ score, range? }`. Give a `description` only when the title can't say what the
tool does: agents read it in `state`.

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
`TOOLS` and tool factories (`transpose(n)`, `invert(±1)`, `toPosition(fret)`). Run it with `tool <id>`.

## Highlights

A highlight is a layer: a highlighter applied to a range of beats, or to everything. Layers stack in order, later ones
winning field by field, and move with edits. Add one for a stretch with `highlight chord-tones measures 13 16`, list them
with `highlights`, remove with `unhighlight 1` or `unhighlight all`. Different stretches can use different highlighters, which
suits harmony that changes along the piece.

Add a highlighter in `highlights/<name>.ts`; it is available to `highlight <id>` at once. Default-export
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
