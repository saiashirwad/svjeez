/**
 * The agent bridge's data, shared by the page, the dev server's bridge (server/) and the agent CLI (cli/tab.ts). The
 * HTTP endpoints are in ./api.ts; what crosses the HMR socket is decoded and encoded with these Schemas.
 */
import { Schema } from "effect";
import { BeatRange } from "../doc/layers.ts";
import { PracticeArgs } from "../practice/args.ts";

const Measures = Schema.Tuple([Schema.Int, Schema.Int]);

export const SelectArgs = Schema.Union([Schema.Struct({ measures: Measures }), BeatRange]);
export const TextArgs = Schema.Struct({ text: Schema.String });
/** A lead sheet (see `leadsheet` in @svjeez/tab) to make a new score of, in the page's local library. */
export const NewScoreArgs = Schema.Struct({
  text: Schema.String,
  title: Schema.optionalKey(Schema.String),
});
export const ToolArgs = Schema.Struct({ id: Schema.String });
export const HighlightArgs = Schema.Struct({
  id: Schema.String,
  range: Schema.optionalKey(Schema.Literals(["all", "selection"])),
  measures: Schema.optionalKey(Measures),
});
/** Open-string names, highest string first, with or without octaves. */
export const TuningArgs = Schema.Struct({ notes: Schema.Array(Schema.String) });
export const UnhighlightArgs = Schema.Struct({
  index: Schema.Union([Schema.Int, Schema.Literal("all")]),
});

/** Options for measures: each is tab text (as `TextArgs`) for exactly those measures, with an optional name. */
export const ProposeArgs = Schema.Struct({
  measures: Measures,
  variations: Schema.Array(
    Schema.Struct({ label: Schema.optionalKey(Schema.String), text: Schema.String }),
  ),
});

/** A command for the page. Each one is an endpoint of the bridge's API (./api.ts), which sends it on to the page. */
export const AgentCommand = Schema.Union([
  Schema.Struct({ type: Schema.Literal("select"), args: SelectArgs }),
  Schema.Struct({ type: Schema.Literal("selection"), args: TextArgs }),
  Schema.Struct({ type: Schema.Literal("score"), args: TextArgs }),
  Schema.Struct({ type: Schema.Literal("tool"), args: ToolArgs }),
  Schema.Struct({ type: Schema.Literal("highlight"), args: HighlightArgs }),
  Schema.Struct({ type: Schema.Literal("unhighlight"), args: UnhighlightArgs }),
  Schema.Struct({ type: Schema.Literal("tuning"), args: TuningArgs }),
  Schema.Struct({ type: Schema.Literal("undo"), args: Schema.Struct({}) }),
  Schema.Struct({ type: Schema.Literal("practice"), args: PracticeArgs }),
  Schema.Struct({ type: Schema.Literal("propose"), args: ProposeArgs }),
  Schema.Struct({ type: Schema.Literal("newscore"), args: NewScoreArgs }),
]);
export type AgentCommand = typeof AgentCommand.Type;

/** A command on its way to the page, with the id its acknowledgement answers. */
export const CommandEnvelope = Schema.Struct({ id: Schema.String, command: AgentCommand });

/** What an agent is told about the page. */
export const Snapshot = Schema.Struct({
  score: Schema.String,
  tuning: Schema.Array(Schema.String),
  /** The open strings' pitches with octaves, highest first, such as "F4" for the top string of all fourths. */
  open: Schema.Array(Schema.String),
  selection: Schema.NullOr(BeatRange),
  selectionText: Schema.NullOr(Schema.String),
  selectionMeasures: Schema.NullOr(Measures),
  measures: Schema.Finite,
  bpm: Schema.Finite,
  tools: Schema.Array(
    Schema.Struct({
      id: Schema.String,
      title: Schema.String,
      description: Schema.NullOr(Schema.String),
    }),
  ),
  highlighters: Schema.Array(Schema.Struct({ id: Schema.String, title: Schema.String })),
  highlights: Schema.Array(
    Schema.Struct({
      index: Schema.Finite,
      id: Schema.String,
      title: Schema.String,
      range: Schema.Union([BeatRange, Schema.Literal("all")]),
      measures: Schema.NullOr(Measures),
    }),
  ),
});
export type Snapshot = typeof Snapshot.Type;

/** The page's answer to a command: its new state, or why the command failed. */
export const Ack = Schema.Union([
  Schema.Struct({ id: Schema.String, state: Snapshot }),
  Schema.Struct({ id: Schema.String, error: Schema.String }),
]);
export type Ack = typeof Ack.Type;

export const AskStatus = Schema.Literals(["waiting", "working", "done", "failed"]);

/** Where an ask the user typed is, as the bridge tells the page. */
export const AskUpdate = Schema.Struct({
  id: Schema.String,
  status: AskStatus,
  message: Schema.optionalKey(Schema.String),
});
export type AskUpdate = typeof AskUpdate.Type;

/** An ask the user typed, with the page's state when they typed it. The page names it, so its updates can't outrun the answer. */
export const AskRequest = Schema.Struct({
  id: Schema.String,
  instruction: Schema.String,
  state: Snapshot,
});

export const AskCreated = Schema.Struct({ id: Schema.String });

/** What an agent waiting for an ask gets. With no selection, the ask is a chat message. */
export const AskTaken = Schema.Struct({
  id: Schema.String,
  instruction: Schema.String,
  selection: Schema.NullOr(BeatRange),
  selectionText: Schema.NullOr(Schema.String),
  score: Schema.String,
  tuning: Schema.Array(Schema.String),
  open: Schema.Array(Schema.String),
});

/** An agent finishing an ask: done, or failed, with a message for the user. */
export const AskFinish = Schema.Struct({
  status: Schema.optionalKey(Schema.Literals(["done", "failed"])),
  message: Schema.optionalKey(Schema.String),
});
