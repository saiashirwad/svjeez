/**
 * The MCP server's tools, at `/mcp` on the one server: agents read and change pieces in the store directly, no page
 * needed. Music goes to the person as takes by default (tab_propose); tab_apply edits the piece itself.
 */
import { join } from "node:path";
import { format, nameOf, parse, tuningPitches } from "@svjeez/tab";
import { Duration, Effect, Option, Result, Schema } from "effect";
import { McpSchema, Tool, Toolkit } from "effect/ai";
import { renderOf, tuningNames } from "../model/fret.ts";
import { OpRejected, replacing } from "../model/ops.ts";
import type { Op } from "../model/ops.ts";
import { TakeId } from "../model/passage.ts";
import type { Drill, Message, Take } from "../model/passage.ts";
import { measuresOfSpan, spanOfMeasures } from "../model/piece.ts";
import type { MeasureContent, Piece, Pitch, Span } from "../model/piece.ts";
import { formatText, pieceFromChanges, pieceFromText, readNotes, readText } from "../model/text.ts";
import { DEFAULT_SOUND } from "../model/sound.ts";
import { Agents } from "./agents.ts";
import { ANALYZE_LIMIT, analyze } from "./analyze.ts";
import { Rooms } from "./rooms.ts";
import type { RoomState } from "./rooms.ts";
import { runSnippetIsolated, SnippetError } from "./snippet.ts";

const OUTPUT_LIMIT = 30_000;

/** Why a tool failed, in words for the model. The client sees it as a tool error. */
class TabFailure extends Schema.TaggedError<TabFailure, { readonly brand: unique symbol }>()(
  "TabFailure",
  { message: Schema.String },
) {}

const PieceId = Schema.optionalKey(
  Schema.String.annotate({
    description: "The piece's id, from tab_pieces. Default: the piece the user has open.",
  }),
);
const MeasuresText = Schema.String.annotate({
  description: 'Measures, numbered from 1, both included: "9" or "9-12".',
});
const Near = Schema.optionalKey(
  Schema.Int.annotate({ description: "notes only: the fret to place the line around." }),
);
const Strings = Schema.optionalKey(
  Schema.Tuple([Schema.Int, Schema.Int]).annotate({
    description:
      "notes only: the first and last string to use, 1 being the highest ([4, 6] for a bass line).",
  }),
);
/** Music for a passage: tab text, or pitch text (notes) that the tuning frets. */
const musicFields = {
  text: Schema.optionalKey(
    Schema.String.annotate({
      description:
        "Tab text, one measure per line, each opening with its note value (see the server instructions).",
    }),
  ),
  notes: Schema.optionalKey(
    Schema.String.annotate({
      description:
        'Pitch text: tab text with pitches where frets would be, "@Dm7 q D4+F4+A4 e E5 F5 G5 A5 |". Fretted for the tuning.',
    }),
  ),
  near: Near,
  strings: Strings,
};
const Ramp = Schema.Struct({
  start: Schema.Finite,
  step: Schema.Finite,
  every: Schema.Int,
  max: Schema.Finite,
});
const deps = [McpSchema.McpRequestContext];

const tools = {
  pieces: Tool.make("tab_pieces", {
    description:
      "Lists the library: each piece's id, title, measure count and last change, which one the user has open, and the passage they have selected in it.",
    success: Schema.String,
    failure: TabFailure,
    dependencies: deps,
  }).annotate(Tool.Readonly, true),
  read: Tool.make("tab_read", {
    description:
      "Reads a piece as tab text, one measure per line tagged '# m.N', with its title, tuning (open pitches, string 1 first), meter, tempo, the user's focus (the passage they selected) and the takes waiting. Chord marks (@Am7) say the harmony; the first line opens with the chord and key in effect. Default: the whole piece.",
    parameters: Schema.Struct({ piece: PieceId, measures: Schema.optionalKey(MeasuresText) }),
    success: Schema.String,
    failure: TabFailure,
    dependencies: deps,
  }).annotate(Tool.Readonly, true),
  analyze: Tool.make("tab_analyze", {
    description: `Reads measures as music theory: for every beat its measure, 'beat' (counted across the piece from 0), 'at' (quarter notes into the measure), 'dur', the 'chord' in effect with its 'tones' and the 'key' where they begin, and for every note its string 's', fret 'f', pitch 'p' ("G#3"), MIDI number, 'deg' over the chord ("R", "b3", "b7") and 'sd', its degree in the key. Default: the user's focus, else from measure 1; at most ${ANALYZE_LIMIT} measures.`,
    parameters: Schema.Struct({ piece: PieceId, measures: Schema.optionalKey(MeasuresText) }),
    success: Schema.String,
    failure: TabFailure,
    dependencies: deps,
  }).annotate(Tool.Readonly, true),
  propose: Tool.make("tab_propose", {
    description:
      "The default way to give the user music: offers takes for measures without changing the piece. Each take is a version of those measures (it may be more or fewer measures) as 'text' (tab text) or 'notes' (pitch text, fretted for the tuning, 'near' and 'strings' steer where). The user auditions them on a loop and keeps one, which becomes one undoable step. Name each take ('label', such as \"Bebop\"). A take that doesn't read comes back as an error naming it, and none are added. Returns the take ids: pass them to tab_reply.",
    parameters: Schema.Struct({
      piece: PieceId,
      measures: MeasuresText,
      takes: Schema.Array(Schema.Struct({ label: Schema.String, ...musicFields })).check(
        Schema.isMinLength(1),
      ),
    }),
    success: Schema.String,
    failure: TabFailure,
    dependencies: deps,
  }),
  apply: Tool.make("tab_apply", {
    description:
      "Replaces measures in the piece itself, as one undoable step the user sees in History under 'label'. Only when the user asked for the change outright; otherwise propose takes. Give 'text' (tab text) or 'notes' (pitch text); as many measures in as out keeps the rest in place. Returns the measures as they now read.",
    parameters: Schema.Struct({
      piece: PieceId,
      measures: MeasuresText,
      ...musicFields,
      label: Schema.optionalKey(Schema.String),
    }),
    success: Schema.String,
    failure: TabFailure,
    dependencies: deps,
  }),
  run: Tool.make("tab_run", {
    description: `Runs TypeScript on the piece, for edits too fiddly to write out. 'code' is the body of an async function with in scope: score (the piece as frets: measures -> beats -> notes {string, fret}), tab (everything '@svjeez/tab' exports: parse, format, select, beatsIn, replaceBeats, transpose, pitchOf, nameOf, soundOf, chordNamed, degreeOf, fingeringNear, parseNotes, ...), tuning (names, highest string first), open (open-string MIDI pitches, highest first) and range (the beats {from, to} of 'measures', else of the user's focus, else null). Return a new Score or tab text for the whole piece: the measures that changed become a take ('as': "take", the default) or an edit ('as': "edit", one undoable step). Return any other value for a query; console.log output comes back. Beats of one tuplet share their 'tuplet' object: spread a beat ({ ...b, notes }) rather than rebuilding it. Runs in a Bun subprocess, stopped after 10 seconds.
Example, measures 5-8 up two frets as a take:
  tab_run { measures: "5-8", code: "const beats = tab.beatsIn(score, range).map((b) => ({ ...b, notes: b.notes.map((n) => n.fret === 'x' ? n : { ...n, fret: n.fret + 2 }) })); return tab.replaceBeats(score, range, beats).score;" }`,
    parameters: Schema.Struct({
      piece: PieceId,
      code: Schema.String,
      measures: Schema.optionalKey(MeasuresText),
      as: Schema.optionalKey(Schema.Literals(["take", "edit"])),
      label: Schema.optionalKey(Schema.String),
    }),
    success: Schema.String,
    failure: TabFailure,
    dependencies: deps,
  }),
  newPiece: Tool.make("tab_new_piece", {
    description:
      "Adds a piece to the library: from tab 'text', from 'changes' (a lead sheet: '| Dm7 G7 | Cmaj7 | % |', optional 'key: C' line, 4/4; each bar becomes rhythm slashes under its chords, ready to loop with the backing band), or one empty measure. Returns its id; it appears in the user's library.",
    parameters: Schema.Struct({
      title: Schema.optionalKey(Schema.String),
      text: Schema.optionalKey(Schema.String),
      changes: Schema.optionalKey(Schema.String),
      tuning: Schema.optionalKey(Schema.Array(Schema.String)),
      tempo: Schema.optionalKey(Schema.Finite),
    }),
    success: Schema.String,
    failure: TabFailure,
    dependencies: deps,
  }),
  set: Tool.make("tab_set", {
    description:
      'Changes a piece\'s title, tempo (quarter notes a minute) or tuning: the open strings, highest first, with or without octaves (all fourths is ["F", "C", "G", "D", "A", "E"]; without octaves the highest sits nearest E4). Retuning keeps every pitch: the frets are worked out again. One undoable step.',
    parameters: Schema.Struct({
      piece: PieceId,
      title: Schema.optionalKey(Schema.String),
      tempo: Schema.optionalKey(Schema.Finite),
      tuning: Schema.optionalKey(Schema.Array(Schema.String)),
    }),
    success: Schema.String,
    failure: TabFailure,
    dependencies: deps,
  }),
  drill: Tool.make("tab_drill", {
    description:
      "Saves a drill on a piece: a named practice setup the user starts with one click. 'measures' is the loop (the whole piece without it); 'bpm' a fixed tempo, or 'ramp' climbs while they loop: from 'start' bpm, add 'step' every 'every' passes, up to 'max' (loop m. 9-10, 70 to 100 by 4 every 2 passes: measures \"9-10\", ramp { start: 70, step: 4, every: 2, max: 100 }). 'sound': 'tab' (the tab plays), 'backing' (band and click, the user plays the part) or 'both'. The piece is unchanged.",
    parameters: Schema.Struct({
      piece: PieceId,
      name: Schema.String,
      measures: Schema.optionalKey(MeasuresText),
      bpm: Schema.optionalKey(Schema.Finite),
      ramp: Schema.optionalKey(Ramp),
      sound: Schema.optionalKey(Schema.Literals(["tab", "backing", "both"])),
    }),
    success: Schema.String,
    failure: TabFailure,
    dependencies: deps,
  }),
  nextMessage: Tool.make("tab_next_message", {
    description:
      "Waits for the user's next message (Cmd-K in the page). Returns { message, piece, title, measures, text, passage }: 'measures' and 'passage' (its tab text) are what they selected, null for a chat message about the whole piece. Answer with tab_reply. Returns 'timeout' when none came within 'timeout_s' seconds (default 300): call again.",
    parameters: Schema.Struct({ timeout_s: Schema.optionalKey(Schema.Finite) }),
    success: Schema.String,
    failure: TabFailure,
    dependencies: deps,
  }).annotate(Tool.Readonly, true),
  reply: Tool.make("tab_reply", {
    description:
      "Answers a message from tab_next_message in the page's conversation. 'take_ids' are takes you proposed for it (tab_propose), shown with the reply.",
    parameters: Schema.Struct({
      message: Schema.String,
      text: Schema.String,
      take_ids: Schema.optionalKey(Schema.Array(Schema.String)),
    }),
    success: Schema.String,
    failure: TabFailure,
    dependencies: deps,
  }),
  saveTool: Tool.make("tab_save_tool", {
    description:
      "Keeps a snippet as a tool in the page's context menu: writes tools/<id>.ts. 'code' is the body of the tool's run function, with { score, range, beats, tuning, open } and tab (everything '@svjeez/tab' exports) in scope. Return new beats for the range, tab text for the range, or { score, range }. 'id' is kebab-case. Refuses an id that exists unless overwrite is true.",
    parameters: Schema.Struct({
      id: Schema.String,
      title: Schema.String,
      description: Schema.optionalKey(Schema.String),
      code: Schema.String,
      overwrite: Schema.optionalKey(Schema.Boolean),
    }),
    success: Schema.String,
    failure: TabFailure,
    dependencies: deps,
  }),
};

export const TabTools = Toolkit.make(...Object.values(tools));

const toolsDir = join(import.meta.dir, "..", "tools");
const KEBAB = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const MEASURES = /^\s*(\d+)\s*(?:[-–]\s*(\d+))?\s*$/;

const clip = (text: string) =>
  text.length > OUTPUT_LIMIT
    ? `${text.slice(0, OUTPUT_LIMIT)}\n... (cut: ${text.length} characters)`
    : text;

/** Whatever went wrong, the model gets its message. */
const failed = <A, E extends { readonly message: string }, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.mapError(effect, (error) => new TabFailure({ message: error.message }));

/** Measures `a` to `b` as people say them. */
const numbers = (a: number, b: number) => (a === b ? `m. ${a}` : `m. ${a}–${b}`);

/** Where a span falls now, as measure numbers from 1; nothing when its measures are gone. */
const numbersOf = (piece: Piece, span: Span) => {
  const ids = measuresOfSpan(piece, span);
  const first = ids?.[0];
  const last = ids?.at(-1);

  return first === undefined || last === undefined
    ? undefined
    : {
        a: piece.measures.findIndex((m) => m.id === first) + 1,
        b: piece.measures.findIndex((m) => m.id === last) + 1,
      };
};

/** A piece's measures as tab text, each line tagged with its number. */
const numbered = (piece: Piece, span: Span, from: number) =>
  (formatText(piece, span) ?? "")
    .split("\n")
    .map((line, i) => `${line} # m.${from + i}`)
    .join("\n");

/** Music given as tab text or pitch text, as measures for a tuning. */
const musicOf = (
  tuning: ReadonlyArray<Pitch>,
  music: {
    readonly text?: string;
    readonly notes?: string;
    readonly near?: number;
    readonly strings?: readonly [number, number];
  },
): Result.Result<ReadonlyArray<MeasureContent>, { readonly message: string }> => {
  if ((music.text === undefined) === (music.notes === undefined)) {
    return Result.fail({ message: "Give 'text' (tab text) or 'notes' (pitch text), one of them." });
  }
  const read =
    music.text !== undefined
      ? readText(music.text, tuning)
      : readNotes(music.notes ?? "", tuning, {
          ...(music.near !== undefined && { near: music.near }),
          ...(music.strings !== undefined && { strings: music.strings }),
        });

  return Result.flatMap(read, (contents) =>
    contents.length === 0
      ? Result.fail({ message: "There are no measures in it." })
      : Result.succeed(contents),
  );
};

/** Measures "a-b" of a piece: their numbers and span. */
const rangeOf = (piece: Piece, text: string) => {
  const match = MEASURES.exec(text);
  const a = Number(match?.[1]);
  const b = Number(match?.[2] ?? match?.[1]);
  const span = match ? spanOfMeasures(piece, a - 1, b - 1) : undefined;

  return span && a >= 1 && a <= b
    ? Effect.succeed({ a, b, span })
    : Effect.fail(
        new TabFailure({
          message: `"${text}" is not measures of this piece: it has ${piece.measures.length}, numbered from 1, as "9" or "9-12".`,
        }),
      );
};

/** The measures the user has selected, if any. */
const focusOf = (state: RoomState) =>
  state.focus === undefined ? undefined : numbersOf(state.piece, state.focus);

export const TabToolHandlers = TabTools.toLayer(
  Effect.gen(function* () {
    const rooms = yield* Rooms;
    const agents = yield* Agents;

    /** Who is calling, and marks them connected (looking at `span`, if given). */
    const caller = (span?: Span) =>
      Effect.gen(function* () {
        const context = yield* McpSchema.McpRequestContext;
        const id = `agent-${context.clientId}`;
        const name = context.clientInfo?.name ?? "agent";

        yield* agents.seen(id, name, span);
        return { id, name };
      });

    /** The piece `id` names, else the one the user has open, else the newest. */
    const pieceOf = (id: string | undefined) =>
      Effect.gen(function* () {
        const chosen = id ?? (yield* rooms.current) ?? (yield* rooms.list)[0]?.id;

        if (chosen === undefined) {
          return yield* new TabFailure({
            message: "The library is empty: make a piece with tab_new_piece.",
          });
        }
        return yield* failed(rooms.open(chosen));
      });

    /** Logs ops on a piece as the agent's one undoable group. */
    const edit = (
      piece: string,
      agent: string,
      plan: (
        state: RoomState,
      ) => Result.Result<
        { readonly ops: ReadonlyArray<Op>; readonly label?: string },
        { readonly message: string }
      >,
    ) =>
      failed(
        rooms.write(piece, crypto.randomUUID(), { author: "agent", tab: agent }, (state) =>
          Result.mapError(
            Result.map(plan(state), (planned) => ({ ...planned, group: crypto.randomUUID() })),
            (error) => new OpRejected({ message: error.message }),
          ),
        ),
      );

    return TabTools.of({
      tab_pieces: () =>
        Effect.gen(function* () {
          yield* caller();
          const open = yield* rooms.current;
          const pieces = yield* rooms.list;
          const focus = open === undefined ? undefined : focusOf(yield* failed(rooms.open(open)));

          return JSON.stringify(
            pieces.map((p) => ({
              ...p,
              updated: new Date(p.updated).toISOString(),
              ...(p.id === open && {
                open: true,
                ...(focus && { focus: numbers(focus.a, focus.b) }),
              }),
            })),
            null,
            1,
          );
        }),

      tab_read: ({ piece: id, measures }) =>
        Effect.gen(function* () {
          const state = yield* pieceOf(id);
          const { piece } = state;
          const range =
            measures === undefined
              ? {
                  a: 1,
                  b: piece.measures.length,
                  span: spanOfMeasures(piece, 0, piece.measures.length - 1),
                }
              : yield* rangeOf(piece, measures);
          const focus = focusOf(state);
          const waiting = state.takes.flatMap((take) => {
            const at = numbersOf(piece, take.span);

            return at ? [`'${take.label}' (${take.id}) for ${numbers(at.a, at.b)}`] : [];
          });
          yield* caller(measures === undefined ? undefined : range.span);

          return clip(
            [
              `Piece "${piece.title}" (${piece.id}): ${piece.measures.length} measures, ${piece.meter.beats}/${piece.meter.unit}, ${piece.tempo} bpm.`,
              `Tuning: ${tuningNames(piece.tuning).join(" ")} (open ${piece.tuning.map((p) => nameOf(p)).join(" ")}, string 1 first).`,
              `The user's focus: ${focus ? numbers(focus.a, focus.b) : "none (nothing selected)"}.`,
              ...(waiting.length > 0 ? [`Takes waiting: ${waiting.join("; ")}.`] : []),
              "",
              range.span ? numbered(piece, range.span, range.a) : "",
            ].join("\n"),
          );
        }),

      tab_analyze: ({ piece: id, measures }) =>
        Effect.gen(function* () {
          const state = yield* pieceOf(id);
          const focus = focusOf(state);
          const range =
            measures !== undefined
              ? yield* rangeOf(state.piece, measures)
              : (focus ?? { a: 1, b: state.piece.measures.length });
          yield* caller();
          const render = renderOf(state.piece);

          return clip(JSON.stringify(analyze(render.score, render.tuning, range.a, range.b)));
        }),

      tab_propose: ({ piece: id, measures, takes }) =>
        Effect.gen(function* () {
          const state = yield* pieceOf(id);
          const { a, b, span } = yield* rangeOf(state.piece, measures);
          yield* caller(span);
          const created = Date.now();
          const made: Array<Take> = [];

          for (const { label, ...music } of takes) {
            const contents = musicOf(state.piece.tuning, music);

            if (Result.isFailure(contents)) {
              return yield* new TabFailure({
                message: `Take '${label}': ${contents.failure.message}`,
              });
            }
            made.push({
              id: TakeId.make(crypto.randomUUID()),
              span,
              measures: contents.success,
              label,
              author: "agent",
              created,
            });
          }
          yield* failed(rooms.propose(state.piece.id, made));

          return `Proposed ${made.length} take${made.length === 1 ? "" : "s"} for ${numbers(a, b)}: ${made.map((t) => `'${t.label}' ${t.id}`).join(", ")}. The piece is unchanged; the user auditions them and keeps one. Pass the ids to tab_reply.`;
        }),

      tab_apply: ({ piece: id, measures, label, ...music }) =>
        Effect.gen(function* () {
          const state = yield* pieceOf(id);
          const { a, span } = yield* rangeOf(state.piece, measures);
          const agent = yield* caller(span);
          const contents = yield* failed(Effect.fromResult(musicOf(state.piece.tuning, music)));
          const { entries } = yield* edit(state.piece.id, agent.id, (now) => {
            const ids = measuresOfSpan(now.piece, span);

            return ids === undefined
              ? Result.fail({ message: "Those measures were deleted meanwhile." })
              : Result.map(replacing(now.piece, ids, contents), (ops) => ({
                  ops,
                  ...(label !== undefined && { label }),
                }));
          });
          const after = yield* failed(rooms.open(state.piece.id));
          const now = spanOfMeasures(after.piece, a - 1, a - 2 + contents.length);

          return clip(
            `Applied as one undoable step: "${entries[0]?.label ?? ""}". Now:\n${now ? numbered(after.piece, now, a) : ""}`,
          );
        }),

      tab_run: ({ piece: id, code, measures, as, label }) =>
        Effect.gen(function* () {
          const state = yield* pieceOf(id);
          const { piece } = state;
          const render = renderOf(piece);
          const range =
            measures === undefined
              ? (focusOf(state) ?? undefined)
              : yield* rangeOf(piece, measures);
          const agent = yield* caller();
          const count = (from: number, to: number) =>
            render.score.measures.slice(from, to).reduce((sum, m) => sum + m.beats.length, 0);
          const before = format(render.score);
          const { text, value, logs } = yield* Effect.tryPromise({
            try: () =>
              runSnippetIsolated(code, {
                text: before,
                tuning: render.tuning,
                range:
                  range === undefined
                    ? null
                    : { from: count(0, range.a - 1), to: count(0, range.b) - 1 },
              }),
            catch: (e) =>
              new TabFailure({
                message:
                  e instanceof SnippetError
                    ? [
                        e.message,
                        ...(e.logs.length > 0 ? ["Logged before that:", ...e.logs] : []),
                      ].join("\n")
                    : String(e),
              }),
          });
          const logged = logs.length > 0 ? `\n${logs.join("\n")}` : "";

          if (text === undefined) {
            return clip(`${value === undefined ? "No change." : JSON.stringify(value)}${logged}`);
          }
          const was = before.split("\n");
          const now = format(
            yield* Effect.try({
              try: () => parse(text),
              catch: (e) => new TabFailure({ message: e instanceof Error ? e.message : String(e) }),
            }),
          ).split("\n");
          let start = 0;
          while (start < was.length && start < now.length && was[start] === now[start]) {
            start++;
          }
          let end = 0;
          while (
            end < was.length - start &&
            end < now.length - start &&
            was[was.length - 1 - end] === now[now.length - 1 - end]
          ) {
            end++;
          }
          if (start === was.length && start === now.length) {
            return clip(`No change.${logged}`);
          }
          // A span holds at least one measure: an insertion takes the measure before it along.
          const from = start === was.length - end ? Math.max(0, start - 1) : start;
          const contents = yield* failed(
            Effect.fromResult(readText(now.join("\n"), piece.tuning, { carry: true })),
          );
          const changed = contents.slice(from, now.length - end);
          const span = spanOfMeasures(piece, from, Math.max(from, was.length - end - 1));

          if (span === undefined || changed.length === 0) {
            return yield* new TabFailure({ message: "The code removed every measure." });
          }
          const where = numbers(from + 1, Math.max(from + 1, was.length - end));

          if (as === "edit") {
            yield* edit(piece.id, agent.id, (current) => {
              const ids = measuresOfSpan(current.piece, span);

              return ids === undefined
                ? Result.fail({ message: "Those measures were deleted while the code ran." })
                : Result.map(replacing(current.piece, ids, changed), (ops) => ({
                    ops,
                    ...(label !== undefined && { label }),
                  }));
            });
            return clip(`Changed ${where} as one undoable step.${logged}`);
          }
          const take: Take = {
            id: TakeId.make(crypto.randomUUID()),
            span,
            measures: changed,
            label: label ?? "Code",
            author: "agent",
            created: Date.now(),
          };
          yield* failed(rooms.propose(piece.id, [take]));

          return clip(
            `Proposed take ${take.id} for ${where} (${changed.length} measure${changed.length === 1 ? "" : "s"}). The piece is unchanged.${logged}`,
          );
        }),

      tab_new_piece: ({ title, text, changes, tuning, tempo }) =>
        Effect.gen(function* () {
          yield* caller();
          const options = {
            id: crypto.randomUUID(),
            ...(title !== undefined && { title }),
            ...(tuning !== undefined && { tuning: tuningPitches(tuning) }),
            ...(tempo !== undefined && { tempo }),
          };
          const piece = yield* failed(
            Effect.fromResult(
              text !== undefined
                ? pieceFromText(text, options)
                : changes !== undefined
                  ? pieceFromChanges(changes, options)
                  : pieceFromText("w r |", options),
            ),
          );
          yield* rooms.create(piece);

          return `Made "${piece.title}" (${piece.id}), ${piece.measures.length} measures. It is in the user's library.`;
        }),

      tab_set: ({ piece: id, title, tempo, tuning }) =>
        Effect.gen(function* () {
          const state = yield* pieceOf(id);
          const agent = yield* caller();
          const open = tuning === undefined ? undefined : tuningPitches(tuning);
          yield* edit(state.piece.id, agent.id, () =>
            Result.succeed({
              ops: [
                {
                  _tag: "SetProps" as const,
                  ...(title !== undefined && { title }),
                  ...(tempo !== undefined && { tempo }),
                  ...(open !== undefined && { tuning: open }),
                },
              ],
            }),
          );
          const after = yield* failed(rooms.open(state.piece.id));

          return `"${after.piece.title}": ${after.piece.tempo} bpm, tuning ${tuningNames(after.piece.tuning).join(" ")} (open ${after.piece.tuning.map((p) => nameOf(p)).join(" ")}). Pitches are kept; frets follow the tuning.`;
        }),

      tab_drill: ({ piece: id, name, measures, bpm, ramp, sound }) =>
        Effect.gen(function* () {
          const state = yield* pieceOf(id);
          const range = measures === undefined ? undefined : yield* rangeOf(state.piece, measures);
          yield* caller(range?.span);
          const on = {
            tab: [true, false, false],
            backing: [false, true, true],
            both: [true, true, true],
          }[sound ?? "tab"];
          const drill: Drill = {
            id: crypto.randomUUID(),
            span: range?.span ?? null,
            name,
            tempo: ramp
              ? { _tag: "Ramp", ...ramp }
              : { _tag: "Fixed", bpm: bpm ?? state.piece.tempo },
            mix: {
              ...DEFAULT_SOUND,
              tab: { ...DEFAULT_SOUND.tab, on: on[0] ?? true },
              backing: { ...DEFAULT_SOUND.backing, on: on[1] ?? false },
              click: { ...DEFAULT_SOUND.click, on: on[2] ?? false },
            },
            created: Date.now(),
          };
          yield* failed(rooms.saveDrill(state.piece.id, drill));

          return `Saved the drill "${name}" (${drill.id})${range ? ` looping ${numbers(range.a, range.b)}` : ""}. The piece is unchanged.`;
        }),

      tab_next_message: ({ timeout_s }) =>
        Effect.gen(function* () {
          const agent = yield* caller();
          const next = yield* agents.next(
            agent.id,
            agent.name,
            Duration.seconds(Math.max(0, Math.min(timeout_s ?? 300, 3600))),
          );

          if (Option.isNone(next)) {
            return "timeout";
          }
          const message = next.value;
          const state = yield* failed(rooms.open(message.piece));
          const at = message.span === undefined ? undefined : numbersOf(state.piece, message.span);

          return clip(
            JSON.stringify(
              {
                message: message.id,
                piece: state.piece.id,
                title: state.piece.title,
                measures: at ? (at.a === at.b ? `${at.a}` : `${at.a}-${at.b}`) : null,
                text: message.text,
                passage: at && message.span ? numbered(state.piece, message.span, at.a) : null,
              },
              null,
              1,
            ),
          );
        }),

      tab_reply: ({ message, text, take_ids }) =>
        Effect.gen(function* () {
          yield* caller();
          const asked = yield* agents.asked(message);

          if (asked === undefined) {
            return yield* new TabFailure({
              message: `There is no message "${message}" from tab_next_message.`,
            });
          }
          const reply: Message = {
            id: crypto.randomUUID(),
            piece: asked.piece,
            from: "agent",
            text,
            at: Date.now(),
            ...(asked.span !== undefined && { span: asked.span }),
            ...(take_ids !== undefined && { takes: take_ids.map((t) => TakeId.make(t)) }),
          };
          yield* failed(rooms.say(asked.piece, reply));

          return "Sent.";
        }),

      tab_save_tool: ({ id, title, description: about, code, overwrite }) =>
        Effect.gen(function* () {
          yield* caller();
          const path = join(toolsDir, `${id}.ts`);

          if (!KEBAB.test(id)) {
            return yield* new TabFailure({
              message: `The id "${id}" is not kebab-case, such as "drop-fifths".`,
            });
          }
          if ((yield* Effect.promise(() => Bun.file(path).exists())) && overwrite !== true) {
            return yield* new TabFailure({
              message: `tools/${id}.ts exists. Pass overwrite: true to replace it.`,
            });
          }
          const source = [
            'import * as tab from "@svjeez/tab";',
            'import type { TabTool } from "@svjeez/tab";',
            "",
            "const tool: TabTool = {",
            `  id: ${JSON.stringify(id)},`,
            `  title: ${JSON.stringify(title)},`,
            ...(about === undefined ? [] : [`  description: ${JSON.stringify(about)},`]),
            "  run: ({ score, range, beats, tuning, open }) => {",
            code,
            "  },",
            "};",
            "export default tool;",
            "",
          ].join("\n");

          yield* Effect.try({
            try: () => new Bun.Transpiler({ loader: "ts" }).transformSync(source),
            catch: (e) => new TabFailure({ message: e instanceof Error ? e.message : String(e) }),
          });
          yield* Effect.promise(() => Bun.write(path, source));

          return `Wrote tools/${id}.ts. It is in the page's context menu.`;
        }),
    });
  }),
);
