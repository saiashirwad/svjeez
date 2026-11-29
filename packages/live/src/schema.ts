import { Schema } from "effect";

/*
 * The package's schemas and tagged errors. This module imports only `effect`, so a browser can use it
 * through `@svjeez/live/schema` without the parser, compiler or authoring code.
 */

/** Plain data only: everything here survives `JSON.stringify`, so a facade, an MCP server or another language can use it. */

export type Json = string | number | boolean | null | ReadonlyArray<Json> | JsonObject;

export interface JsonObject {
  readonly [key: string]: Json;
}

export const Json: Schema.Codec<Json> = Schema.Json;

export const Files = Schema.Record(Schema.String, Schema.String);
export type Files = typeof Files.Type;

/** Offsets are UTF-16 code units into the file's text, as `String.prototype.slice` counts them. */
export const Range = Schema.Struct({ file: Schema.String, from: Schema.Int, to: Schema.Int });
export type Range = typeof Range.Type;

export const Position = Schema.Union([Schema.Int, Schema.Struct({ after: Schema.String })]);
export type Position = typeof Position.Type;

export const Edit = Schema.Union([
  Schema.Struct({
    op: Schema.Literal("set"),
    target: Schema.String,
    prop: Schema.String,
    value: Json,
  }),
  Schema.Struct({ op: Schema.Literal("unset"), target: Schema.String, prop: Schema.String }),
  Schema.Struct({
    op: Schema.Literal("insert"),
    parent: Schema.String,
    at: Position,
    element: Schema.Struct({
      component: Schema.String,
      id: Schema.String,
      props: Schema.optionalKey(Schema.Record(Schema.String, Json)),
      /** The module that exports `component`. When the file does not import it yet, `import { component } from "from"` is added. */
      from: Schema.optionalKey(Schema.String),
    }),
  }),
  Schema.Struct({ op: Schema.Literal("remove"), target: Schema.String }),
  Schema.Struct({
    op: Schema.Literal("move"),
    target: Schema.String,
    parent: Schema.String,
    at: Position,
  }),
  Schema.Struct({ op: Schema.Literal("rename"), target: Schema.String, to: Schema.String }),
  /** Replaces a whole file, or creates it. */
  Schema.Struct({ op: Schema.Literal("replaceFile"), file: Schema.String, text: Schema.String }),
]);
export type Edit = typeof Edit.Type;

export const ReadOnlyReason = Schema.Literals(["param", "expression", "spread"]);
export type ReadOnlyReason = typeof ReadOnlyReason.Type;

export const SignalKind = Schema.Literals([
  "number",
  "color",
  "text",
  "boolean",
  "ease",
  "span",
  "vec",
]);
export type SignalKind = typeof SignalKind.Type;

/**
 * Where a signal came from: a top-level `const`, the scene's `params`, a `span(…)` call, a literal prop, a field
 * of an object or list const, a literal anywhere else, or a step of a `track(…)` chain.
 */
export const Origin = Schema.Literals([
  "const",
  "param",
  "span",
  "prop",
  "literal",
  "field",
  "chain",
]);
export type Origin = typeof Origin.Type;

/** Named: written with a name, or an id. Deep: a literal found anywhere else in the code. */
export const Prominence = Schema.Literals(["named", "deep"]);
export type Prominence = typeof Prominence.Type;

/** A point: `[x, y]`. */
export const Point = Schema.Tuple([Schema.Finite, Schema.Finite]);
export type Point = typeof Point.Type;

/** A `span(start, duration)` written with two number literals: svjeez's `Interval`. */
export const Span = Schema.Struct({ start: Schema.Finite, duration: Schema.Finite });
export type Span = typeof Span.Type;

export const SignalValue = Schema.Union([
  Schema.Finite,
  Schema.String,
  Schema.Boolean,
  Span,
  Point,
]);
export type SignalValue = typeof SignalValue.Type;

/** A literal in the source: its offsets in UTF-16 code units, and its text as written. */
export const Site = Schema.Struct({ ...Range.fields, text: Schema.String });
export type Site = typeof Site.Type;

/** The range a control can sweep. Declared by a param, otherwise guessed from the value as written. */
export const Hint = Schema.Struct({ min: Schema.Finite, max: Schema.Finite, step: Schema.Finite });
export type Hint = typeof Hint.Type;

/** Where a signal sits in a track chain: a `.to`/`.set`, a `.rewind` or a keyframe. */
export const Step = Schema.Struct({
  /** The chain's name: the `const` it is bound to, else where it is written. */
  chain: Schema.String,
  /** Its place among the steps of its chain, from 0. */
  index: Schema.Int,
  kind: Schema.Literals(["to", "rewind", "frame"]),
  /** The key of the signal for the value it goes to, when that is a number or color literal. */
  target: Schema.optionalKey(Schema.String),
  /** The key of the signal for its curve, when that is a literal `ease.x` or `ease.bezier(…)`. */
  ease: Schema.optionalKey(Schema.String),
});
export type Step = typeof Step.Type;

const shared = {
  key: Schema.String,
  label: Schema.String,
  origin: Origin,
  prominence: Prominence,
  /** The 1-based line of the first site. */
  line: Schema.Int,
  /** Every place the source reads a named signal, not counting where it is written. */
  uses: Schema.optionalKey(Schema.Array(Site)),
  /** For a step of a track chain: where it is, and the keys of its target and curve. */
  step: Schema.optionalKey(Step),
};

const One = Schema.Tuple([Site]);

/** A span's start then its length, or a point's x then y. */
const Two = Schema.Tuple([Site, Site]);

/** One value the source is written with, its value and sites fixed by its kind. Plain JSON. */
export const Signal = Schema.Union([
  Schema.Struct({
    ...shared,
    kind: Schema.Literal("number"),
    value: Schema.Finite,
    sites: One,
    range: Hint,
  }),
  Schema.Struct({ ...shared, kind: Schema.Literal("span"), value: Span, sites: Two, range: Hint }),
  Schema.Struct({ ...shared, kind: Schema.Literal("vec"), value: Point, sites: Two, range: Hint }),
  Schema.Struct({ ...shared, kind: Schema.Literal("color"), value: Schema.String, sites: One }),
  Schema.Struct({
    ...shared,
    kind: Schema.Literal("text"),
    value: Schema.String,
    sites: One,
    /** The values a `param.choice` may take. */
    options: Schema.optionalKey(Schema.Array(Schema.String)),
  }),
  Schema.Struct({ ...shared, kind: Schema.Literal("boolean"), value: Schema.Boolean, sites: One }),
  /** Its value is the curve's source text, `ease.out` or `ease.bezier(…)`. */
  Schema.Struct({ ...shared, kind: Schema.Literal("ease"), value: Schema.String, sites: One }),
]);
export type Signal = typeof Signal.Type;

export const Signals = Schema.Record(Schema.String, Signal);
export type Signals = typeof Signals.Type;

/** A text change: the source between `from` and `to`, which read `was` when it was planned, becomes `text`. */
export const Splice = Schema.Struct({ ...Range.fields, was: Schema.String, text: Schema.String });
export type Splice = typeof Splice.Type;

const Viewed = {
  key: Schema.String,
  label: Schema.String,
  /** The keys of the signals it is made of. */
  from: Schema.Array(Schema.String),
  sites: Schema.Array(Site),
};

const SignalView = Schema.Struct({
  ...Viewed,
  origin: Origin,
  kind: SignalKind,
  value: SignalValue,
  range: Schema.optionalKey(Hint),
  options: Schema.optionalKey(Schema.Array(Schema.String)),
  line: Schema.Int,
  prominence: Prominence,
  uses: Schema.optionalKey(Schema.Array(Site)),
  step: Schema.optionalKey(Step),
});

const DerivedView = Schema.Struct({
  ...Viewed,
  origin: Schema.Literal("derived"),
  kind: SignalKind,
  value: SignalValue,
  range: Schema.optionalKey(Hint),
});

export const NumberView = Schema.Union([SignalView, DerivedView]);
export type NumberView = typeof NumberView.Type;

const PadView = Schema.Struct({
  ...Viewed,
  origin: Schema.Literal("pad"),
  kind: Schema.Literal("pad"),
  value: Point,
  x: NumberView,
  y: NumberView,
});

/** A control as plain JSON for a renderer: what it is, what it reads now, its range and where it is written. */
export const ControlView = Schema.Union([SignalView, DerivedView, PadView]);
export type ControlView = typeof ControlView.Type;

const Located = {
  file: Schema.String,
  line: Schema.Int,
  col: Schema.Int,
  message: Schema.String,
};

export class ParseError extends Schema.TaggedError<ParseError, { readonly brand: unique symbol }>()(
  "ParseError",
  Located,
) {}

export class CompileError extends Schema.TaggedError<
  CompileError,
  { readonly brand: unique symbol }
>()("CompileError", Located) {}

export class RenderError extends Schema.TaggedError<
  RenderError,
  { readonly brand: unique symbol }
>()("RenderError", {
  message: Schema.String,
  node: Schema.optionalKey(Schema.String),
}) {}

export class UnknownId extends Schema.TaggedError<UnknownId, { readonly brand: unique symbol }>()(
  "UnknownId",
  {
    target: Schema.String,
  },
) {}

export class NotEditable extends Schema.TaggedError<
  NotEditable,
  { readonly brand: unique symbol }
>()("NotEditable", {
  target: Schema.String,
  prop: Schema.String,
  reason: ReadOnlyReason,
}) {}

export class InvalidValue extends Schema.TaggedError<
  InvalidValue,
  { readonly brand: unique symbol }
>()("InvalidValue", {
  target: Schema.String,
  prop: Schema.String,
  issue: Schema.String,
}) {}

export class DuplicateId extends Schema.TaggedError<
  DuplicateId,
  { readonly brand: unique symbol }
>()("DuplicateId", {
  id: Schema.String,
  ranges: Schema.Tuple([Range, Range]),
}) {}

export class StaleSource extends Schema.TaggedError<
  StaleSource,
  { readonly brand: unique symbol }
>()("StaleSource", {
  file: Schema.String,
  expected: Schema.String,
  actual: Schema.String,
}) {}

/** A `beforeEdit` hook refused an edit. */
export class Denied extends Schema.TaggedError<Denied, { readonly brand: unique symbol }>()(
  "Denied",
  {
    reason: Schema.String,
  },
) {}

/** A `validate` hook refused the state an edit would produce. */
export class Rejected extends Schema.TaggedError<Rejected, { readonly brand: unique symbol }>()(
  "Rejected",
  {
    reason: Schema.String,
    node: Schema.optionalKey(Schema.String),
  },
) {}

/** An `afterEdit` hook could not keep an edit, so the session keeps its old state. */
export class StorageError extends Schema.TaggedError<
  StorageError,
  { readonly brand: unique symbol }
>()("StorageError", {
  reason: Schema.String,
}) {}

/** `undo` with no kept batch before the session's place in its history. */
export class NothingToUndo extends Schema.TaggedError<
  NothingToUndo,
  { readonly brand: unique symbol }
>()("NothingToUndo", {}) {}

/** `redo` with no undone batch after the session's place in its history. */
export class NothingToRedo extends Schema.TaggedError<
  NothingToRedo,
  { readonly brand: unique symbol }
>()("NothingToRedo", {}) {}

export type EditError = UnknownId | NotEditable | InvalidValue | DuplicateId | StaleSource;
