import {
  CompileError,
  ControlView,
  Denied,
  DuplicateId,
  InvalidValue,
  NotEditable,
  NothingToRedo,
  NothingToUndo,
  ParseError,
  Rejected,
  RenderError,
  SignalValue,
  StaleSource,
  StorageError,
  UnknownId,
} from "@svjeez/live/schema";
import { Match, Schema, Tuple } from "effect";
import { HttpApi, HttpApiEndpoint, HttpApiGroup, HttpApiSchema } from "effect/http-api";

/** A request dev cannot do as asked: no scene open, no such scene, no such control. Said to the person. */
export class Refused extends Schema.TaggedError<Refused, { readonly brand: unique symbol }>()(
  "Refused",
  {
    message: Schema.String,
  },
) {}

/** The answer to a preview or a sweep that a newer one replaced before it finished. */
export const Stale = Schema.TaggedStruct("Stale", {});
export type Stale = typeof Stale.Type;

/** Every error a request to the dev server can answer with. */
export const Failure = [
  Refused,
  ParseError,
  CompileError,
  RenderError,
  UnknownId,
  NotEditable,
  InvalidValue,
  DuplicateId,
  StaleSource,
  Denied,
  Rejected,
  StorageError,
  NothingToUndo,
  NothingToRedo,
] as const;
export type Failure = InstanceType<(typeof Failure)[number]>;

/** A failure as the page says it. */
export const messageOf = (failure: Failure): string =>
  Match.value(failure).pipe(
    Match.tagsExhaustive({
      Refused: ({ message }) => message,
      ParseError: ({ file, line, col, message }) =>
        message + "\n    at " + file + ":" + line + ":" + col,
      CompileError: ({ file, line, col, message }) =>
        message + "\n    at " + file + ":" + line + ":" + col,
      RenderError: ({ message }) => message,
      UnknownId: ({ target }) => "Nothing has the id " + target + ".",
      NotEditable: ({ target, prop }) => target + "." + prop + " cannot be edited here.",
      InvalidValue: ({ target, issue }) => target + ": " + issue,
      DuplicateId: ({ id }) => "Two elements have the id " + id + ".",
      StaleSource: ({ file }) =>
        file + " changed since this was planned, so the edit would lose that change. Try again.",
      Denied: ({ reason }) => reason,
      Rejected: ({ reason }) => reason,
      StorageError: ({ reason }) => reason,
      NothingToUndo: () => "Nothing to undo.",
      NothingToRedo: () => "Nothing to redo.",
    }),
  );

/** Where a lane or a move was written. */
export const Source = Schema.Struct({
  file: Schema.String,
  line: Schema.Finite,
  column: Schema.optionalKey(Schema.Finite),
});

/** A move's curve, as svjeez reports it. */
export const LaneEase = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("linear") }),
  Schema.Struct({
    kind: Schema.Literal("bezier"),
    points: Schema.Tuple([Schema.Finite, Schema.Finite, Schema.Finite, Schema.Finite]),
  }),
  Schema.Struct({ kind: Schema.Literal("steps"), count: Schema.Finite }),
]);
export type LaneEase = typeof LaneEase.Type;

/** One move of a lane, and the signal written in the call that made it, when one is. */
export const LaneSpan = Schema.Struct({
  start: Schema.Finite,
  duration: Schema.Finite,
  ease: Schema.optionalKey(LaneEase),
  source: Schema.optionalKey(Source),
  signal: Schema.optionalKey(Schema.String),
});
export type LaneSpan = typeof LaneSpan.Type;

/** One animated lane of the picture: what moves, where it was written, and its moves. */
export const LaneView = Schema.Struct({
  key: Schema.String,
  name: Schema.optionalKey(Schema.String),
  source: Schema.optionalKey(Source),
  lane: Schema.String,
  backend: Schema.Literals(["css", "smil"]),
  spans: Schema.Array(LaneSpan),
  period: Schema.optionalKey(Schema.Finite),
});
export type LaneView = typeof LaneView.Type;

/** Where the controls panel puts a control. */
export const Group = Schema.Literals([
  "derived",
  "const",
  "field",
  "param",
  "span",
  "prop",
  "chain",
  "literal",
]);
export type Group = typeof Group.Type;

export const GroupedControl = ControlView.mapMembers(
  Tuple.map(Schema.fieldsAssign({ group: Group })),
);
export type GroupedControl = typeof GroupedControl.Type;

/** A highlighted run of source. */
export const Token = Schema.Struct({ from: Schema.Finite, to: Schema.Finite, tone: Schema.String });
export type Token = typeof Token.Type;

/** An unanchored `at` names the top-left of the circle's box; `offset` names its center. */
export const CircleCenter = Schema.Struct({ key: Schema.String, corner: Schema.Boolean });
export type CircleCenter = typeof CircleCenter.Type;

/** Where the source writes a signal, or reads a named one. */
export const Mark = Schema.Struct({
  key: Schema.String,
  from: Schema.Finite,
  to: Schema.Finite,
  use: Schema.optionalKey(Schema.Literal(true)),
});
export type Mark = typeof Mark.Type;

/** Everything the page draws. */
export const StateView = Schema.Struct({
  mode: Schema.Literals(["file", "project"]),
  root: Schema.String,
  scenes: Schema.Array(Schema.String),
  /** The open scene's revision: one more for every change it keeps or takes in from disk. */
  revision: Schema.Finite,
  file: Schema.optionalKey(Schema.String),
  name: Schema.optionalKey(Schema.String),
  source: Schema.optionalKey(Schema.String),
  tokens: Schema.Array(Token),
  /** Radius signal to its named center point. */
  centers: Schema.Record(Schema.String, CircleCenter),
  svg: Schema.optionalKey(Schema.String),
  warnings: Schema.Array(Schema.String),
  lanes: Schema.Array(LaneView),
  duration: Schema.optionalKey(Schema.Finite),
  loop: Schema.optionalKey(Schema.Boolean),
  ms: Schema.optionalKey(Schema.Finite),
  error: Schema.optionalKey(Schema.String),
  controlsError: Schema.optionalKey(Schema.String),
  controls: Schema.Array(GroupedControl),
  marks: Schema.Array(Mark),
  log: Schema.Struct({ labels: Schema.Array(Schema.String), at: Schema.Finite }),
});
export type StateView = typeof StateView.Type;

/** A build of a change that is not kept. */
export const Preview = Schema.Struct({
  svg: Schema.String,
  ms: Schema.Finite,
  duration: Schema.optionalKey(Schema.Finite),
  lanes: Schema.Array(LaneView),
  warnings: Schema.Array(Schema.String),
});
export type Preview = typeof Preview.Type;

/** The scene with one control at one value. */
export const Variant = Schema.Struct({
  value: SignalValue,
  svg: Schema.optionalKey(Schema.String),
  error: Schema.optionalKey(Schema.String),
});
export type Variant = typeof Variant.Type;

/** A failure is a 400 the page shows, never a crash: a scene that does not build is a state, not a server error. */
const Refusals = Failure.map((failure) => failure.pipe(HttpApiSchema.status(400)));

const Assign = Schema.Struct({ key: Schema.String, value: SignalValue });

/** The dev server's API: read the open scene, open another, and turn its controls. */
export const Api = HttpApi.make("svjeez-dev").add(
  HttpApiGroup.make("dev", { topLevel: true })
    .add(HttpApiEndpoint.get("state", "/api/state", { success: StateView, error: Refusals }))
    .add(
      HttpApiEndpoint.post("open", "/api/open", {
        payload: Schema.Struct({ file: Schema.String }),
        success: StateView,
        error: Refusals,
      }),
    )
    .add(
      HttpApiEndpoint.post("preview", "/api/preview", {
        payload: Assign,
        success: Schema.Union([Preview, Stale]),
        error: Refusals,
      }),
    )
    .add(
      HttpApiEndpoint.post("commit", "/api/commit", {
        payload: Assign,
        success: StateView,
        error: Refusals,
      }),
    )
    .add(
      HttpApiEndpoint.post("extract", "/api/extract", {
        payload: Schema.Struct({ key: Schema.String, name: Schema.String }),
        success: StateView,
        error: Refusals,
      }),
    )
    .add(
      HttpApiEndpoint.post("variants", "/api/variants", {
        payload: Schema.Struct({ key: Schema.String }),
        success: Schema.Union([Schema.Array(Variant), Stale]),
        error: Refusals,
      }),
    )
    .add(HttpApiEndpoint.post("undo", "/api/undo", { success: StateView, error: Refusals }))
    .add(HttpApiEndpoint.post("redo", "/api/redo", { success: StateView, error: Refusals })),
);
