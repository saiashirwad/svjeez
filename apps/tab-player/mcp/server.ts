#!/usr/bin/env bun
// An MCP server for agents driving the tab player over stdio. See ../AGENTS.md. TAB_URL is the dev server.
import { BunRuntime, BunStdio } from "@effect/platform-bun";
import { format, parse, parseNotes, select, tuningPitches } from "@svjeez/tab";
import { Effect, Layer, Logger, Schema } from "effect";
import { McpProtocol, McpServer, Tool, Toolkit } from "effect/ai";
import { FetchHttpClient } from "effect/http";
import { HttpApiClient } from "effect/http-api";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { apply } from "tab-sync/core";
import type { Doc, Op } from "tab-sync/core";
import { TabApi } from "../src/agent/api.ts";
import type { Snapshot } from "../src/agent/protocol.ts";
import { ANALYZE_LIMIT, analyze } from "./analyze.ts";
import { INSTRUCTIONS } from "./instructions.ts";
import { changedMeasures, measureRange } from "./measures.ts";
import { runSnippetIsolated, SnippetError } from "./snippet.ts";
import { makeSync, stateOf } from "./sync.ts";
import type { Sync } from "./sync.ts";

const base = process.env["TAB_URL"] ?? "http://localhost:5190";
const OUTPUT_LIMIT = 30_000;

/** Why a tool failed, in words for the model. The client sees it as a tool error. */
class TabFailure extends Schema.TaggedError<TabFailure, { readonly brand: unique symbol }>()(
  "TabFailure",
  { message: Schema.String },
) {}

const Measures = Schema.Tuple([Schema.Int, Schema.Int]).annotate({
  description: "First and last measure, 1-based, inclusive.",
});

const ScoreId = Schema.String.annotate({
  description:
    "Synced mode (TAB_SYNC_URL and TAB_SCORE set): the id of the score to use instead of TAB_SCORE.",
});

const tools = {
  state: Tool.make("tab_state", {
    description:
      "The page's state without the score: tuning (highest string first) and 'open', the open strings' pitches with octaves, bpm, measure count, the selection (beats, measures and its text), tools, highlighters and highlight layers.",
    parameters: Schema.Struct({ score: Schema.optionalKey(ScoreId) }),
    success: Schema.String,
    failure: TabFailure,
  }).annotate(Tool.Readonly, true),
  read: Tool.make("tab_read", {
    description:
      "Reads measures as tab text, one per line, each tagged with a '# m.N' comment, or as the score's JSON. Default: the whole score as text. Each line opens with the harmony in effect when it differs from the line before.",
    parameters: Schema.Struct({
      from: Schema.optionalKey(Schema.Int),
      to: Schema.optionalKey(Schema.Int),
      as: Schema.optionalKey(Schema.Literals(["text", "json"])),
      score: Schema.optionalKey(ScoreId),
    }),
    success: Schema.String,
    failure: TabFailure,
  }).annotate(Tool.Readonly, true),
  write: Tool.make("tab_write", {
    description:
      "Replaces the selection with tab text, or with 'measures' [a, b] selects those measures first. Same number of measures in as out keeps each in place. A parse error comes back verbatim: fix it and write again. One undo step.",
    parameters: Schema.Struct({
      text: Schema.String,
      measures: Schema.optionalKey(Measures),
      score: Schema.optionalKey(ScoreId),
    }),
    success: Schema.String,
    failure: TabFailure,
  }),
  setTuning: Tool.make("tab_set_tuning", {
    description:
      'Sets the tuning. \'notes\' are the open strings, highest string first, with or without octaves: all fourths is ["F", "C", "G", "D", "A", "E"]. Without octaves the highest string sits nearest E4 and each next one the closest pitch below; name octaves for anything else, such as a bass. Existing frets keep their numbers, so they sound different: rewrite the notes you want to keep with tab_write_notes. Returns the tuning and its open pitches.',
    parameters: Schema.Struct({
      notes: Schema.Array(Schema.String),
      score: Schema.optionalKey(ScoreId),
    }),
    success: Schema.String,
    failure: TabFailure,
  }),
  analyze: Tool.make("tab_analyze", {
    description: `Reads measures as music theory: for every beat its measure, 'beat' (counted across the score from 0, as tab_select counts), 'at' (quarter notes into the measure), 'dur', the 'chord' in effect with its 'tones' and the 'key' where they begin to apply, and for every note its string 's', fret 'f', pitch with octave 'p' (such as "G#3"), MIDI number, 'deg' over the chord ("R", "b3", "b7") and 'sd', its degree in the key. Also the tuning and its open pitches. Default: the selection, else the score from measure 1; at most ${ANALYZE_LIMIT} measures at a time. Compose from this in pitches and degrees, then place them with tab_write_notes.`,
    parameters: Schema.Struct({
      from: Schema.optionalKey(Schema.Int),
      to: Schema.optionalKey(Schema.Int),
      score: Schema.optionalKey(ScoreId),
    }),
    success: Schema.String,
    failure: TabFailure,
  }).annotate(Tool.Readonly, true),
  writeNotes: Tool.make("tab_write_notes", {
    description: `Writes music as pitches and frets it for the current tuning, so the same line works on any tuning. 'lines' are measures in tab text with a pitch (name and octave) where a note would have fret/string: "@Dm7 q D4+F4+A4+C5 e E5 F5 G5 A5 |". Note values, r, tuplets, @chord and @key markers and techniques (h p ^ s ~ b) are as in tab text; -D4 ties to the D4 before it. Each beat is fingered near the one before, within a hand's reach, so lines stay put; 'near' is a fret to start around, 'strings' [highest, lowest] limits the strings used (a bass line: [4, 6]). A note nothing can play comes back as an error naming it. Writes over 'measures' [a, b] (one line each) or the selection, like tab_write, and returns the selection's text: the fingering it chose. One undo step.`,
    parameters: Schema.Struct({
      lines: Schema.Array(Schema.String),
      measures: Schema.optionalKey(Measures),
      near: Schema.optionalKey(Schema.Int),
      strings: Schema.optionalKey(
        Schema.Tuple([Schema.Int, Schema.Int]).annotate({
          description: "First and last string to use, 1 being the highest.",
        }),
      ),
      score: Schema.optionalKey(ScoreId),
    }),
    success: Schema.String,
    failure: TabFailure,
  }),
  run: Tool.make("tab_run", {
    description: `Runs TypeScript against the score: the way to make multi-step edits. 'code' is the body of an async function with in scope: score (the IR: measures -> beats -> notes), tab (everything '@svjeez/tab' exports: parse, format, select, beatsIn, replaceBeats, transpose, ...), tuning (names, highest string first), open (open-string pitches as MIDI numbers, highest string first: tab.nameOf(open[0]) is "F4" in all fourths) and range (the beats {from, to} of 'measures' or else the current selection; null with neither). Return a new Score, or tab text for the whole score, to apply it as one undo step; the reply names the measures that changed. Return nothing (or any JSON value) for a read-only query. console.log output comes back. Beats of one tuplet share their 'tuplet' object: spread a beat ({ ...b, notes }) rather than rebuilding it. Runs in a Bun subprocess with a 10 second limit.
Think in pitches, not frets, so a snippet works in any tuning: tab.pitchOf("D4") and tab.nameOf(pitch) convert names and MIDI numbers; tab.soundOf(open, string, fret) is what a fret sounds; tab.chordNamed("Dm7") has the chord's root and tones (pitch classes) and tab.degreeOf(pitch, root) names a pitch's degree over it; tab.fingeringNear(pitches, open, near) and tab.playable(pitches, open, near) place pitches for the current tuning near the hand at [{ string, fret }]; tab.parseNotes(text, open) frets whole lines written in pitches.
Example, finger D4 F4 A4 for the current tuning, near fret 7 on string 3:
  tab_run { code: "return tab.fingeringNear(['D4', 'F4', 'A4'].map(tab.pitchOf), open, [{ string: 3, fret: 7 }]) ?? 'not playable';" }
Example, measures 5-8 up two frets:
  tab_run { measures: [5, 8], code: "const beats = tab.beatsIn(score, range).map((b) => ({ ...b, notes: b.notes.map((n) => n.fret === 'x' ? n : { ...n, fret: n.fret + 2 }) }));
  return tab.replaceBeats(score, range, beats).score;" }`,
    parameters: Schema.Struct({
      code: Schema.String,
      measures: Schema.optionalKey(Measures),
      score: Schema.optionalKey(ScoreId),
    }),
    success: Schema.String,
    failure: TabFailure,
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
  }),
  select: Tool.make("tab_select", {
    description:
      "Selects measures ('measures' [a, b], 1-based, inclusive) or beats ('from' and 'to', counted across the score from 0). Returns the selection's text.",
    parameters: Schema.Struct({
      measures: Schema.optionalKey(Measures),
      from: Schema.optionalKey(Schema.Int),
      to: Schema.optionalKey(Schema.Int),
    }),
    success: Schema.String,
    failure: TabFailure,
  }),
  undo: Tool.make("tab_undo", {
    description: "Undoes the last edit in the page.",
    success: Schema.String,
    failure: TabFailure,
  }),
  newFromChanges: Tool.make("tab_new_from_changes", {
    description:
      "Makes a new score in the page's library from chord changes alone, and opens it. 'text' is a lead sheet: bars between |, chords share a bar evenly (1 to 4 chords), % repeats the bar before, an optional 'key: C' line, 4/4 only: '| Dm7 G7 | Cmaj7 | % |'. Each bar becomes rests with @chord markers (drawn as rhythm slashes), ready to loop with the Backing sound. A bad lead sheet comes back as an error saying which bar. Local pages only; the page moves to the new score, so tab_state afterwards describes it.",
    parameters: Schema.Struct({ text: Schema.String, title: Schema.optionalKey(Schema.String) }),
    success: Schema.String,
    failure: TabFailure,
  }),
  highlight: Tool.make("tab_highlight", {
    description:
      "Adds a highlight layer: highlighter 'id' (see tab_state) over measures [a, b], 'all' or the 'selection' (default). Layers stack; later ones win.",
    parameters: Schema.Struct({
      id: Schema.String,
      measures: Schema.optionalKey(Measures),
      range: Schema.optionalKey(Schema.Literals(["all", "selection"])),
    }),
    success: Schema.String,
    failure: TabFailure,
  }),
  unhighlight: Tool.make("tab_unhighlight", {
    description: "Removes highlight layer 'index' (numbered from 1, see tab_state) or 'all'.",
    parameters: Schema.Struct({ index: Schema.Union([Schema.Int, Schema.Literal("all")]) }),
    success: Schema.String,
    failure: TabFailure,
  }),
  proposeVariations: Tool.make("tab_propose_variations", {
    description: `Offers alternatives for measures [a, b] without changing the score: each variation is kept in the page's Variations panel, which opens on them with those measures selected, so the user can audition each on a loop and pick one. Use it instead of tab_write when asked for options ("give me 3 licks over these two chords"), and name each ('label'). Give each variation as 'text' (tab text, as tab_write) or as 'lines' (one line per measure, with pitches, as tab_write_notes; 'near' and 'strings' work as there). Every variation must read as a replacement for exactly those measures: a bad one comes back as an error naming it, and nothing is added. Returns how many variations the page holds for those measures.`,
    parameters: Schema.Struct({
      measures: Measures,
      variations: Schema.Array(
        Schema.Struct({
          label: Schema.optionalKey(Schema.String),
          text: Schema.optionalKey(Schema.String),
          lines: Schema.optionalKey(Schema.Array(Schema.String)),
          near: Schema.optionalKey(Schema.Int),
          strings: Schema.optionalKey(Schema.Tuple([Schema.Int, Schema.Int])),
        }),
      ),
    }),
    success: Schema.String,
    failure: TabFailure,
  }),
  practice: Tool.make("tab_practice", {
    description:
      "Saves a practice item on the open score, in the page's Practice panel (press P): a named setup the user applies with one click, which sets the loop, tempo and sound. 'measures' [a, b] is the loop (omit it to loop the whole score); 'bpm' the tempo (default the page's own); 'sound' is 'tab', 'backing' (backing and click, tab muted: the user plays the part) or 'both'. 'ramp' makes the tempo climb while the user loops: from 'start' bpm, add 'step' bpm every 'every' completed passes of the loop, up to 'max' (such as loop m. 9-10, 70 to 100 bpm by 4 every 2 passes: measures [9, 10], ramp { start: 70, step: 4, every: 2, max: 100 }). The score is unchanged. Needs the page.",
    parameters: Schema.Struct({
      name: Schema.optionalKey(Schema.String),
      measures: Schema.optionalKey(Measures),
      bpm: Schema.optionalKey(Schema.Finite),
      ramp: Schema.optionalKey(
        Schema.Struct({
          start: Schema.Finite,
          step: Schema.Finite,
          every: Schema.Int,
          max: Schema.Finite,
        }),
      ),
      sound: Schema.optionalKey(Schema.Literals(["tab", "backing", "both"])),
    }),
    success: Schema.String,
    failure: TabFailure,
  }),
  wait: Tool.make("tab_wait", {
    description:
      "Waits for the next message the user sent with Cmd-K. Returns { id, instruction, selection, selectionText, tuning, open }; the page has selected that range. A null selection is a chat message: answer it with tab_reply and write nothing. Returns 'timeout' when none came within 'timeout' seconds (default 300): call again.",
    parameters: Schema.Struct({ timeout: Schema.optionalKey(Schema.Finite) }),
    success: Schema.String,
    failure: TabFailure,
  }).annotate(Tool.Readonly, true),
  reply: Tool.make("tab_reply", {
    description:
      "Finishes an ask from tab_wait. The user sees 'message' in the page's thread; 'failed' marks it as one you could not do.",
    parameters: Schema.Struct({
      id: Schema.String,
      message: Schema.String,
      failed: Schema.optionalKey(Schema.Boolean),
    }),
    success: Schema.String,
    failure: TabFailure,
  }),
};

const Tools = Toolkit.make(...Object.values(tools));

const toolsDir = join(import.meta.dir, "..", "tools");
const KEBAB = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** A tool file's source: `code` is the body of `run`. */
const toolSource = (p: {
  readonly id: string;
  readonly title: string;
  readonly description?: string | undefined;
  readonly code: string;
}) =>
  [
    'import * as tab from "@svjeez/tab";',
    'import type { TabTool } from "@svjeez/tab";',
    "",
    "const tool: TabTool = {",
    `  id: ${JSON.stringify(p.id)},`,
    `  title: ${JSON.stringify(p.title)},`,
    ...(p.description === undefined ? [] : [`  description: ${JSON.stringify(p.description)},`]),
    "  run: ({ score, range, beats, tuning, open }) => {",
    p.code,
    "  },",
    "};",
    "export default tool;",
    "",
  ].join("\n");

const clip = (text: string) =>
  text.length > OUTPUT_LIMIT
    ? `${text.slice(0, OUTPUT_LIMIT)}\n... (cut: ${text.length} characters)`
    : text;

// Whatever went wrong, the model gets its message.
const failed = <A, E extends { readonly message: string }, R>(effect: Effect.Effect<A, E, R>) =>
  effect.pipe(Effect.mapError((error) => new TabFailure({ message: error.message })));

const attempt = <A>(run: () => A) =>
  Effect.try({
    try: run,
    catch: (e) => new TabFailure({ message: e instanceof Error ? e.message : String(e) }),
  });

// The page's answer to a command, as the model needs it: where the selection is now.
const outcome = (state: Pick<Snapshot, "measures" | "selectionMeasures" | "selectionText">) =>
  JSON.stringify({
    measures: state.measures,
    selectionMeasures: state.selectionMeasures,
    selectionText: state.selectionText,
  });

/** The doc `op` makes of `doc`, or why not. */
const applied = (doc: Doc, op: Op) => {
  const result = apply(doc, op);

  return result.ok
    ? Effect.succeed(result.doc)
    : Effect.fail(new TabFailure({ message: result.reason }));
};

/** tab_write on a synced score: there is no selection, so the measures must be named. */
const writeMeasures = (
  sync: Sync,
  score: string,
  measures: readonly [number, number] | undefined,
  text: string,
) =>
  Effect.gen(function* () {
    if (measures === undefined) {
      return yield* new TabFailure({
        message: "A synced score has no selection: give 'measures' [a, b].",
      });
    }
    const lines = format(yield* attempt(() => parse(text))).split("\n");
    const { after } = yield* failed(
      sync.edit(score, (doc) =>
        applied(doc, {
          _tag: "ReplaceMeasures",
          from: measures[0] - 1,
          count: measures[1] - measures[0] + 1,
          lines,
        }),
      ),
    );

    return outcome({
      measures: after.measures.length,
      selectionMeasures: [measures[0], measures[0] + lines.length - 1],
      selectionText: lines.join("\n"),
    });
  });

const Handlers = Tools.toLayer(
  Effect.gen(function* () {
    const { agent } = yield* HttpApiClient.make(TabApi, { baseUrl: base });
    const syncUrl = process.env["TAB_SYNC_URL"];
    const syncScore = process.env["TAB_SCORE"];
    const sync =
      syncUrl !== undefined && syncScore !== undefined
        ? { ...(yield* makeSync(syncUrl, process.env["TAB_TOKEN"])), score: syncScore }
        : undefined;

    // Runs `page` against the page, or `synced` against the synced score: the one named by `score`, else TAB_SCORE.
    const route = <A, E, R, B, E2, R2>(
      score: string | undefined,
      page: Effect.Effect<A, E, R>,
      synced: (sync: Sync, score: string) => Effect.Effect<B, E2, R2>,
    ) =>
      sync !== undefined
        ? synced(sync, score ?? sync.score)
        : score === undefined
          ? page
          : Effect.fail(
              new TabFailure({
                message:
                  "'score' needs TAB_SYNC_URL and TAB_SCORE: this server drives the page without them.",
              }),
            );

    // For what only the page can do.
    const pageOnly = <A, E, R>(tool: string, page: Effect.Effect<A, E, R>) =>
      sync === undefined
        ? page
        : Effect.fail(
            new TabFailure({
              message: `${tool} needs the page: open http://localhost:5192/?score=${sync.score}`,
            }),
          );

    // The score as the read tools see it: the page's state, or a synced doc in the same shape.
    const view = (score: string | undefined) =>
      route(score, failed(agent.state()), (sync, id) =>
        failed(sync.load(id)).pipe(Effect.map(({ doc }) => stateOf(doc))),
      );

    return Tools.of({
      tab_state: ({ score }) =>
        route(
          score,
          failed(agent.state()).pipe(Effect.map(({ score: _, ...rest }) => JSON.stringify(rest))),
          (sync, id) =>
            failed(sync.load(id)).pipe(
              Effect.map(({ seq, doc }) => {
                const { score: _, ...rest } = stateOf(doc);

                return JSON.stringify({ score: id, seq, ...rest });
              }),
            ),
        ),

      tab_read: ({ from, to, as, score: id }) =>
        Effect.gen(function* () {
          const state = yield* view(id);
          const score = yield* attempt(() => parse(state.score));
          const a = from ?? 1;
          const b = to ?? score.measures.length;

          if (!(1 <= a && a <= b && b <= score.measures.length)) {
            return yield* new TabFailure({
              message: `Measures ${a} to ${b} are not inside the score's ${score.measures.length}.`,
            });
          }
          const measures = select(score, measureRange(score, a, b)).measures;

          return clip(
            as === "json"
              ? JSON.stringify(measures)
              : format({ measures })
                  .split("\n")
                  .map((line, i) => `${line} # m.${a + i}`)
                  .join("\n"),
          );
        }),

      tab_write: ({ text, measures, score }) =>
        route(
          score,
          Effect.gen(function* () {
            if (measures !== undefined) {
              yield* failed(agent.select({ payload: { measures } }));
            }

            return outcome(yield* failed(agent.selection({ payload: { text } })));
          }),
          (sync, id) => writeMeasures(sync, id, measures, text),
        ),

      tab_set_tuning: ({ notes, score }) =>
        route(
          score,
          failed(agent.tuning({ payload: { notes } })).pipe(
            Effect.map(({ tuning, open }) => JSON.stringify({ tuning, open })),
          ),
          (sync, id) =>
            failed(sync.edit(id, (doc) => applied(doc, { _tag: "SetTuning", notes }))).pipe(
              Effect.map(({ after }) =>
                JSON.stringify({ tuning: after.tuning, open: stateOf(after).open }),
              ),
            ),
        ),

      tab_analyze: ({ from, to, score: id }) =>
        Effect.gen(function* () {
          const state = yield* view(id);
          const score = yield* attempt(() => parse(state.score));
          const a = from ?? state.selectionMeasures?.[0] ?? 1;
          const b = to ?? state.selectionMeasures?.[1] ?? score.measures.length;

          if (!(1 <= a && a <= b && b <= score.measures.length)) {
            return yield* new TabFailure({
              message: `Measures ${a} to ${b} are not inside the score's ${score.measures.length}.`,
            });
          }

          return clip(JSON.stringify(analyze(score, state.tuning, a, b)));
        }),

      tab_write_notes: ({ lines, measures, near, strings, score }) =>
        Effect.gen(function* () {
          const state = yield* view(score);

          if (measures !== undefined && lines.length !== measures[1] - measures[0] + 1) {
            return yield* new TabFailure({
              message: `Measures ${measures[0]} to ${measures[1]} take ${measures[1] - measures[0] + 1} lines; got ${lines.length}.`,
            });
          }
          const text = format(
            yield* attempt(() =>
              parseNotes(
                lines.map((line) => (line.trimEnd().endsWith("|") ? line : `${line} |`)).join("\n"),
                tuningPitches(state.tuning),
                { ...(near !== undefined && { near }), ...(strings && { strings }) },
              ),
            ),
          );

          return yield* route(
            score,
            Effect.gen(function* () {
              if (measures !== undefined) {
                yield* failed(agent.select({ payload: { measures } }));
              }

              return outcome(yield* failed(agent.selection({ payload: { text } })));
            }),
            (sync, id) => writeMeasures(sync, id, measures, text),
          );
        }),

      tab_run: ({ code, measures, score: id }) =>
        Effect.gen(function* () {
          const state = yield* view(id);
          const score = yield* attempt(() => parse(state.score));
          const range = measures ? measureRange(score, measures[0], measures[1]) : state.selection;
          const { text, value, logs } = yield* Effect.tryPromise({
            try: () => runSnippetIsolated(code, { text: state.score, tuning: state.tuning, range }),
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
          const next = yield* attempt(() => parse(text));
          const changes = changedMeasures(format(score).split("\n"), format(next).split("\n"));

          if (changes.count === 0) {
            return clip(`No change.${logged}`);
          }
          yield* route(id, failed(agent.score({ payload: { text } })), (sync, name) =>
            failed(
              sync.edit(name, (doc) =>
                // The snippet ran on the score as read: a score that moved since is not its to overwrite.
                doc.measures.join("\n") === state.score
                  ? applied(doc, {
                      _tag: "ReplaceMeasures",
                      from: 0,
                      count: doc.measures.length,
                      lines: format(next).split("\n"),
                    })
                  : Effect.fail(
                      new TabFailure({
                        message: "The score changed while the code ran. Run it again.",
                      }),
                    ),
              ),
            ),
          );

          return clip(
            `Changed measures ${changes.text} (${changes.count} of ${next.measures.length}). ${
              next.measures.length === score.measures.length
                ? ""
                : `The score went from ${score.measures.length} to ${next.measures.length} measures. `
            }${sync === undefined ? "One undo step." : ""}${logged}`,
          );
        }),

      tab_save_tool: ({ id, title, description, code, overwrite }) =>
        Effect.gen(function* () {
          const file = join(toolsDir, `${id}.ts`);

          if (!KEBAB.test(id)) {
            return yield* new TabFailure({
              message: `The id "${id}" is not kebab-case, such as "drop-fifths".`,
            });
          }
          if (existsSync(file) && overwrite !== true) {
            return yield* new TabFailure({
              message: `tools/${id}.ts exists. Pass overwrite: true to replace it.`,
            });
          }
          const source = toolSource({ id, title, description, code });

          yield* attempt(() => new Bun.Transpiler({ loader: "ts" }).transformSync(source));
          yield* Effect.promise(() => Bun.write(file, source));

          return `Wrote tools/${id}.ts. It is in the page's context menu.`;
        }),

      tab_select: ({ measures, from, to }) =>
        pageOnly(
          "tab_select",
          Effect.gen(function* () {
            if (measures === undefined && (from === undefined || to === undefined)) {
              return yield* new TabFailure({
                message: "Give 'measures' [a, b], or 'from' and 'to' beats.",
              });
            }
            const state = yield* failed(
              agent.select({ payload: measures ? { measures } : { from: from ?? 0, to: to ?? 0 } }),
            );

            return outcome(state);
          }),
        ),

      tab_undo: () =>
        sync === undefined
          ? failed(agent.undo()).pipe(Effect.map(outcome))
          : Effect.fail(
              new TabFailure({ message: "tab_undo is not supported on synced scores yet." }),
            ),

      tab_new_from_changes: ({ text, title }) =>
        pageOnly(
          "tab_new_from_changes",
          failed(agent.newScore({ payload: { text, ...(title !== undefined && { title }) } })).pipe(
            Effect.as("Created: the page is opening the new score."),
          ),
        ),

      tab_highlight: ({ id, measures, range }) =>
        pageOnly(
          "tab_highlight",
          failed(
            agent.highlight({
              payload: { id, ...(measures && { measures }), ...(range && { range }) },
            }),
          ).pipe(Effect.map((state) => JSON.stringify(state.highlights))),
        ),

      tab_unhighlight: ({ index }) =>
        pageOnly(
          "tab_unhighlight",
          failed(agent.unhighlight({ payload: { index } })).pipe(
            Effect.map((state) => JSON.stringify(state.highlights)),
          ),
        ),

      tab_propose_variations: ({ measures, variations }) =>
        pageOnly(
          "tab_propose_variations",
          Effect.gen(function* () {
            const state = yield* failed(agent.state());
            const texts = yield* Effect.forEach(
              variations,
              ({ label, text, lines, near, strings }, i) =>
                Effect.gen(function* () {
                  const name = `Variation ${i + 1}${label === undefined ? "" : ` (${label})`}`;

                  if ((text === undefined) === (lines === undefined)) {
                    return yield* new TabFailure({ message: `${name}: give 'text' or 'lines'.` });
                  }
                  if (lines !== undefined && lines.length !== measures[1] - measures[0] + 1) {
                    return yield* new TabFailure({
                      message: `${name}: measures ${measures[0]} to ${measures[1]} take ${measures[1] - measures[0] + 1} lines; got ${lines.length}.`,
                    });
                  }

                  return {
                    ...(label !== undefined && { label }),
                    text:
                      text ??
                      format(
                        yield* attempt(() =>
                          parseNotes(
                            (lines ?? [])
                              .map((line) => (line.trimEnd().endsWith("|") ? line : `${line} |`))
                              .join("\n"),
                            tuningPitches(state.tuning),
                            { ...(near !== undefined && { near }), ...(strings && { strings }) },
                          ),
                        ),
                      ),
                  };
                }),
            );

            yield* failed(agent.propose({ payload: { measures, variations: texts } }));

            return `Added ${texts.length} ${texts.length === 1 ? "variation" : "variations"} for measures ${measures[0]} to ${measures[1]}. The score is unchanged; the user can audition them in the Variations panel.`;
          }),
        ),

      tab_practice: (item) =>
        pageOnly(
          "tab_practice",
          failed(agent.practice({ payload: item })).pipe(
            Effect.as(
              `Saved ${item.name ?? "a practice item"} in the Practice panel${item.ramp ? `, ramping ${item.ramp.start} to ${item.ramp.max} bpm` : ""}. The score is unchanged.`,
            ),
          ),
        ),

      tab_wait: ({ timeout }) =>
        pageOnly(
          "tab_wait",
          Effect.gen(function* () {
            const deadline = Date.now() + (timeout ?? 300) * 1000;

            for (;;) {
              const left = Math.ceil((deadline - Date.now()) / 1000);

              if (left <= 0) {
                return "timeout";
              }
              const ask = yield* failed(agent.next({ query: { wait: Math.min(55, left) } }));

              if (ask !== undefined) {
                const { id, instruction, selection, selectionText, tuning, open } = ask;

                return JSON.stringify(
                  { id, instruction, selection, selectionText, tuning, open },
                  null,
                  1,
                );
              }
            }
          }),
        ),

      tab_reply: ({ id, message, failed: couldNot }) =>
        pageOnly(
          "tab_reply",
          failed(
            agent.finish({
              params: { id },
              payload: { status: couldNot === true ? "failed" : "done", message },
            }),
          ).pipe(Effect.as("Sent.")),
        ),
    });
  }),
).pipe(Layer.provide(FetchHttpClient.layer));

const server = McpServer.layerStdio({
  name: "tab",
  version: "0.1.0",
  instructions: INSTRUCTIONS,
  protocols: [McpProtocol.v2025_11_25],
  registrations: McpServer.toolkit(Tools).pipe(Layer.provide(Handlers)),
}).pipe(Layer.provide(BunStdio.layer));

// stdout carries the protocol: logs go to stderr.
Layer.launch(server).pipe(Effect.provideService(Logger.LogToStderr, true), BunRuntime.runMain);
