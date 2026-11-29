/**
 * The agent bridge's protocol, shared by the page, the dev server's bridge (server/agent-bridge.ts) and the agent CLI
 * (cli/tab.ts). Everything that crosses the HMR socket or HTTP is decoded and encoded with these Schemas.
 */
import { Schema } from "effect";
import { BeatRange } from "../doc/layers.ts";

const Measures = Schema.Tuple([Schema.Number, Schema.Number]);

/** A command for the page, as `POST /api/tab/<type>` takes it: the type from the path, the args from the body. */
export const AgentCommand = Schema.Union([
  Schema.Struct({
    type: Schema.Literal("select"),
    args: Schema.Union([Schema.Struct({ measures: Measures }), BeatRange]),
  }),
  Schema.Struct({
    type: Schema.Literal("selection"),
    args: Schema.Struct({ text: Schema.String }),
  }),
  Schema.Struct({ type: Schema.Literal("score"), args: Schema.Struct({ text: Schema.String }) }),
  Schema.Struct({ type: Schema.Literal("tool"), args: Schema.Struct({ id: Schema.String }) }),
  Schema.Struct({
    type: Schema.Literal("highlight"),
    args: Schema.Struct({
      id: Schema.String,
      range: Schema.optionalKey(Schema.Literals(["all", "selection"])),
      measures: Schema.optionalKey(Measures),
    }),
  }),
  Schema.Struct({
    type: Schema.Literal("unhighlight"),
    args: Schema.Struct({ index: Schema.Union([Schema.Number, Schema.Literal("all")]) }),
  }),
  Schema.Struct({ type: Schema.Literal("undo"), args: Schema.Struct({}) }),
]);
export type AgentCommand = typeof AgentCommand.Type;

export const COMMANDS: ReadonlySet<string> = new Set(
  AgentCommand.members.map((member) => member.fields.type.literal),
);

/** A command on its way to the page, with the id its acknowledgement answers. */
export const CommandEnvelope = Schema.Struct({ id: Schema.String, command: AgentCommand });

/** What an agent is told about the page. */
export const Snapshot = Schema.Struct({
  score: Schema.String,
  tuning: Schema.Array(Schema.String),
  selection: Schema.NullOr(BeatRange),
  selectionText: Schema.NullOr(Schema.String),
  selectionMeasures: Schema.NullOr(Measures),
  measures: Schema.Number,
  bpm: Schema.Number,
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
      index: Schema.Number,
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

/** An ask the user typed, with the page's state when they typed it. */
export const AskRequest = Schema.Struct({ instruction: Schema.String, state: Snapshot });

export const AskCreated = Schema.Struct({ id: Schema.String });

/** What an agent waiting for an ask gets. */
export const AskTaken = Schema.Struct({
  id: Schema.String,
  instruction: Schema.String,
  selection: Schema.NullOr(BeatRange),
  selectionText: Schema.NullOr(Schema.String),
  score: Schema.String,
  tuning: Schema.Array(Schema.String),
});

/** An agent finishing an ask: done, or failed, with a message for the user. */
export const AskFinish = Schema.Struct({
  status: Schema.optionalKey(Schema.Literals(["done", "failed"])),
  message: Schema.optionalKey(Schema.String),
});

/** What the bridge answers a post with that has nothing else to say. */
export const Ok = Schema.Struct({ ok: Schema.Literal(true) });

/** An error the bridge answers with; `timeout` when the page never acknowledged. */
export const BridgeError = Schema.Struct({
  error: Schema.String,
  id: Schema.optionalKey(Schema.String),
  timeout: Schema.optionalKey(Schema.Boolean),
});
