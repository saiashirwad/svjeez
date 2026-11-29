import { Schema } from "effect";

/** Plain data only: everything here survives `JSON.stringify`, so a facade, an MCP server or another language can use it. */

export type Json = string | number | boolean | null | ReadonlyArray<Json> | JsonObject;

export interface JsonObject {
  readonly [key: string]: Json;
}

export const Json: Schema.Codec<Json> = Schema.Json;

/** A JSON Schema document. */
export type JsonSchema = JsonObject;

/** An element's id: `"note"`, or `"card.ts#NoteCard/note"` when written inside the component `NoteCard` of `card.ts`. */
export type Id = string;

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

export type Prop =
  | {
      readonly editable: true;
      readonly value: Json;
      readonly schema: JsonSchema;
      readonly range: Range;
    }
  | {
      readonly editable: false;
      readonly reason: ReadOnlyReason;
      readonly text: string;
      readonly range: Range;
      readonly param?: string;
    };

export interface Node {
  readonly id: Id;
  /** The function as called. */
  readonly component: string;
  /** The key of its component in `Program.components`, when the function names one. */
  readonly definition?: string;
  readonly range: Range;
  readonly props: Readonly<Record<string, Prop>>;
  readonly children: ReadonlyArray<Id>;
}

export interface Description {
  readonly root: Id;
  readonly nodes: Readonly<Record<Id, Node>>;
  readonly params: JsonSchema;
}

/** What an edit wrote: every file after the edit, and a unified diff of the files that changed. */
export interface Change {
  readonly files: Files;
  readonly diff: string;
}

/** How a literal prop is written in the source, which decides how a new value is written back. */
export type LiteralKind = "string" | "color" | "number" | "boolean" | "null" | "ease" | "json";

/** One entry of an element's props object: `name: value`, a shorthand `name`, or a `...spread`. */
export type Property =
  | {
      readonly kind: "literal";
      readonly name: string;
      readonly lit: LiteralKind;
      readonly value: Json;
      /** The source text of the value. */
      readonly text: string;
      /** The whole property, `name:` included. */
      readonly range: Range;
      /** Just the value. */
      readonly valueRange: Range;
    }
  | {
      readonly kind: ReadOnlyReason;
      readonly name: string;
      readonly text: string;
      readonly range: Range;
      /** The scene or component parameter an expression reads, as `guest` in `guest.name`. */
      readonly param?: string;
    };

/** A call such as `shape({ id: "bg", ... })`: a function called with a props object that has a literal `id`. Calls without one cannot be addressed and are not listed. */
export interface Element {
  readonly id: Id;
  /** The id as written in the source, without the scope. */
  readonly local: string;
  /** The `file#binding` of the `component(…)` it is written inside, or `""` for scene code. */
  readonly scope: string;
  /** The function as called, `noteCard` in `noteCard({ id: "one" })`. See `definitionOf` for the component it stands for. */
  readonly component: string;
  /** The whole call. */
  readonly range: Range;
  /** The `"…"` of `id: "…"`, quotes included. */
  readonly idRange: Range;
  readonly props: Readonly<Record<string, Property>>;
  /** The props object's entries in source order, spreads included. */
  readonly properties: ReadonlyArray<Property>;
  readonly parent?: Id;
  readonly children: ReadonlyArray<Id>;
}

/** The component a called function stands for. */
export interface Definition {
  /** Its export in `Program.components`: `/groups/a/card.ts#Card` for a scene file, `wedding#Card` for a library. */
  readonly key: string;
  /** The scope of the ids written inside it, `card.ts#Card`, when its source is among the files. */
  readonly scope?: string;
}

/** A `ref("…")` call. */
export interface Ref {
  /** The string it holds. */
  readonly id: string;
  /** The `file#binding` of the `component(…)` it is written inside, or `""`. */
  readonly scope: string;
  /** The quoted string, quotes included. */
  readonly range: Range;
}

export interface Duplicate {
  readonly id: Id;
  readonly ranges: readonly [Range, Range];
}

/** A set of files read into an index of elements, props and refs. Nothing in the source ran. */
export interface Parsed {
  readonly files: Files;
  /** The deepest nesting of calls that take a props object or a children array, in any file, ids or not. */
  readonly maxDepth: number;
  /** What each called function stands for, by file and name as called. See `definitionOf`. */
  readonly definitions: Readonly<Record<string, Readonly<Record<string, Definition>>>>;
  /** A short hash of each file's text, to tell whether the source an edit was planned against has changed. */
  readonly hashes: Readonly<Record<string, string>>;
  /** Every element with an id, in source order. */
  readonly order: ReadonlyArray<Id>;
  readonly elements: Readonly<Record<Id, Element>>;
  readonly refs: ReadonlyArray<Ref>;
  /** Ids written twice in one scope. Only the first element of each is in `elements`. */
  readonly duplicates: ReadonlyArray<Duplicate>;
}
