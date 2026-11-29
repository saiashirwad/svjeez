import { Schema } from "effect";
import { Range, ReadOnlyReason } from "./types.ts";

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
