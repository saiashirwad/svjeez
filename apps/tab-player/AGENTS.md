# Working with the tab player

The page at `http://localhost:5190` shows a tab. A user selects measures and asks you to change them (Cmd-K), or just
messages you. You answer with
tab text. Everything goes through `bun cli/tab.ts` (run from `apps/tab-player/`; `TAB_URL` changes the host).
It prints JSON and exits 1 on an error, with the reason in the JSON.

## MCP

`mcp/server.ts` is an MCP server (stdio) over the same bridge, with a code mode. Register it from `apps/tab-player/`:
`claude mcp add tab -e TAB_URL=http://localhost:5190 -- bun mcp/server.ts` (use an absolute path elsewhere). The page must be open.

- `tab_state`: tuning, open (the open strings' pitches with octaves), bpm, measure count, selection and its text, tools, highlighters, highlight layers.
- `tab_read { from?, to?, as? }`: measures as text (one per line, `# m.N`) or JSON.
- `tab_write { text, measures? }`: replace the selection, or those measures. Parse errors come back verbatim.
- `tab_set_tuning { notes }`: the open strings, highest first, with or without octaves (`F C G D A E` is all fourths).
- `tab_analyze { from?, to? }`: the harmony and every note as theory: chord, chord tones, key, and per note its pitch with
  octave, MIDI number, degree over the chord and degree in the key. Defaults to the selection; at most 32 measures.
- `tab_write_notes { lines, measures?, near?, strings? }`: like `tab_write`, but each note is a pitch (`D4`, `Bb3+F4`) and the
  tool frets it for the current tuning. See Think in music, then fret.
- `tab_propose_variations { measures, variations: [{ label?, text | lines }] }`: when asked for options ("give me 3 licks over these two chords"), propose them instead of overwriting: each is kept in the page's
  Variations panel for those measures, which opens on them so the user can audition each on a loop (`[` `]` step through them) and
  pick one. The score doesn't change. Each is tab text (`text`) or one pitch line per measure (`lines`, as `tab_write_notes`) and must
  be as many measures as `measures`. The CLI: `bun cli/tab.ts variations <a> <b> file.json` with `[{ "label": "Bebop", "text": "..." }]`.
  Variations are kept on this device, per score, and travel in Export all.
- `tab_run { code, measures? }`: run TypeScript on the score (`score`, `tab` = all of `@svjeez/tab`, `tuning`, `open`, `range`).
  Return a Score or tab text to apply it as one undo step; return nothing for a read-only query. Prefer it for multi-step edits.
  Keep each beat's `tuplet` object when rebuilding beats (spread the beat): tuplets are grouped by identity.
- `tab_save_tool { id, title, description?, code, overwrite? }`: keep a snippet as `tools/<id>.ts` (see Add a tool).
- `tab_new_from_changes { text, title? }`: a new score from a lead sheet (`| Dm7 G7 | Cmaj7 | % |`, optional `key: C`, 4/4) in a
  local page's library; the page opens it. Bars become rests with `@` chords (drawn as rhythm slashes). `leadsheet` in
  `@svjeez/tab` is the parser.
- `tab_practice { name?, measures?, bpm?, ramp?, sound? }`: saves a practice item on the open score, in the page's Practice panel
  (`P`): the user applies it with one click (loop, tempo, sound). `ramp: { start, step, every, max }` climbs the tempo while they
  loop: add `step` bpm every `every` completed passes, up to `max` ("loop m. 9-10, 70 to 100 bpm by 4 every 2 passes"). The
  score doesn't change; the CLI is `bun cli/tab.ts practice file.json`. Items are kept on this device, per score, and travel in
  Export all.
- `tab_select`, `tab_undo`, `tab_highlight`, `tab_unhighlight`: as the CLI commands.
- `tab_wait { timeout? }` and `tab_reply { id, message, failed? }`: the loop below, for Cmd-K messages.

A measure can carry `@width:1.5`, its width as a multiple of the natural one.

### Local mode (the default)

Without `VITE_TAB_SYNC_URL` the page never calls the sync Worker: no sign-in, no `/me`, no sockets. The library is the list
in IndexedDB `tab-player-library` (`kv`), each score is its replica in IndexedDB `tab-sync` (the sync client with no
connection: edits are final once saved, undo survives a reload, tabs share a score through the leader tab), and each score's
last 2000 edits are kept next to it (`log`, ops with their inverses and a time) for the History panel. The first visit seeds one
"Untitled" score; an address with no `?score=` (or one not in the library) opens the score edited last. The score menu has
History, Download .txt, Import .txt (or drop a .txt/.tab/.json on the page), Practice (the bar's chip, `P`: named loop + tempo + sound + optional tempo ramp per score, in IndexedDB `tab-player-practice`), Export all and Import backup (one JSON file of the
library, merged by score id). The agent bridge works on whichever score the page has open. Set `VITE_TAB_SYNC_URL` (for
example `ws://localhost:1337`) to sync through the Worker instead; then sign-in, sharing and agent tokens appear.

### Synced scores

With `TAB_SYNC_URL` (the tab-sync Worker, `http://localhost:1337`) and `TAB_SCORE` (a score id) set, the score tools edit
that score in its Durable Object and need no page: `claude mcp add tab -e TAB_SYNC_URL=http://localhost:1337 -e TAB_SCORE=<id> -- bun mcp/server.ts`.
`tab_state`, `tab_read`, `tab_write`, `tab_write_notes`, `tab_set_tuning`, `tab_analyze` and `tab_run` take a `score` id to
use another score. A synced score has no selection, so `tab_write` and `tab_write_notes` need `measures`. An edit is sent as ops
at the seq it read; if the server rejects one, the tool reads again and retries once, then reports the reason. `tab_run` fails if
the score moved while the code ran. `tab_select`, `tab_highlight`, `tab_unhighlight`, `tab_wait` and `tab_reply` need the page
(`http://localhost:5192/?score=<id>`); `tab_undo` is not supported yet.

The Worker needs a sign-in: set `TAB_TOKEN` to a personal access token (`POST /me/tokens` while signed in, see
`apps/tab-sync/README.md`) and the server sends it as `Authorization: Bearer`. The token acts as its user, so `TAB_SCORE`
must be a score that user owns or was shared with as an editor (a viewer's edits are rejected). Without a token every call
gets 401. A full MCP OAuth flow is not built.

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

Other commands: `tuning [notes...]` (read or set the tuning), `state` (score, tuning, selection, selectionMeasures, bpm, tools, highlighters, highlights), `select <fromBeat> <toBeat>`,
`measures <a> <b>` (1-based, inclusive), `score <file>` (replace everything), `tool <id>` (run a tool on the selection),
`highlight <id> [all|selection|measures a b]` (add a highlight layer), `highlights` (list layers and highlighters),
`unhighlight <n|all>` (remove layer n, numbered from 1), `undo`.

## Think in music, then fret

Players use other tunings (all fourths is common), so never assume standard: read `tuning` and `open` from `state`.
Work out the music first and the frets last.

1. Read the harmony: `tab_analyze` gives each beat's chord, chord tones, key, and every note's pitch and degree.
2. Compose in pitches and degrees: chord tones on strong beats, guide tones (3rds and 7ths) that resolve by step to the
   next chord. Write the line with `tab_write_notes`, which frets it for the current tuning. The CLI has no equivalent:
   use `nameOf`, `pitchOf`, `fingeringNear` and `playable` from `@svjeez/tab`, or `parseNotes(text, open)`.
3. Keep it playable: a hand spans 4 or 5 frets, so avoid big jumps unless asked. `near` fixes the position and
   `strings` keeps a bass line on the low strings.
4. When asked to write like a player (Tim Henson, Tom Quayle), say in the reply which techniques you borrowed.
5. Licks over changes are for practice: suggest the user loop the selection and turn on Backing in the Sound menu.

```text
tab_write_notes { measures: [1, 2], lines: [
  "@Dm7 e D4 F4 A4 C5 E5 C5 A4 F4 |",
  "@G7 e F4 B4 D5 F5 E5 D5 B4 G4 |" ] }
```

A note is a name and an octave. Everything else is as in tab text (note values, `r`, tuplets, `@` markers, `h` `p` `s` `~`
`b` after a note, `-D4` to tie). A note nothing can play comes back as an error naming it.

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

## Backing band

Sound settings carry an optional `band` (`audio/settings.ts`): chord comping `pad | swing | bossa | ballad`, bass
`roots | walking | two-feel`, drums `off | swing | bossa | brushes`, and `swing` (0 straight, 0.67 triplet). `songOf`
builds the plain song (notes, click, pad, root bass) plus its chord spans and grid; `arrange(song, band)` (`audio/band.ts`)
swaps in the comping, bass line (`bassline.ts`) and drums for the engine, which re-arranges when the band changes.
Swing delays only the off-beat eighths of notes, comping and drums (`swing.ts`); the cursor stays on the straight grid.
