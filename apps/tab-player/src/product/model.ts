import { UiSchema } from "@effect/ui";
import { Schema } from "effect";
import { CreatePiece, PieceSummary } from "../../model/protocol.ts";

/** How a new piece starts: empty, from a lead sheet's changes, or from pasted tab text. */
export const NewMode = Schema.Literals(["blank", "changes", "text"]);
export type NewMode = typeof NewMode.Type;

/** A file to import: picked, or dropped on the page. */
export const PickedFile = Schema.Struct({ name: Schema.String, text: Schema.String });
export type PickedFile = typeof PickedFile.Type;

export const ProductModel = Schema.Struct({
  /** The piece in the address (`?piece=`), if any. */
  pieceId: Schema.NullOr(Schema.String),
  /** The library; null until the server answers. */
  pieces: Schema.NullOr(Schema.Array(PieceSummary)),
  drawer: Schema.Boolean,
  query: Schema.String,
  rename: Schema.NullOr(Schema.Struct({ id: Schema.String, title: Schema.String })),
  deleting: Schema.NullOr(Schema.String),
  /** The "New" dialog: how the piece starts, its title, the text it starts from, and why that didn't read. */
  creating: Schema.NullOr(
    Schema.Struct({
      mode: NewMode,
      title: Schema.String,
      text: Schema.String,
      problem: Schema.NullOr(Schema.String),
    }),
  ),
  /** The piece's "…" menu is open. */
  menu: Schema.Boolean,
});
export type ProductModel = typeof ProductModel.Type;

/** What the library is asked to do over its HTTP API. */
export const LibraryRequest = UiSchema.TaggedEnum({
  List: {},
  Create: { piece: CreatePiece },
  Rename: { id: Schema.String, title: Schema.String },
  Remove: { id: Schema.String },
  Export: { id: Schema.String, title: Schema.String },
  Import: { files: Schema.Array(PickedFile) },
});
export type LibraryRequest = typeof LibraryRequest.Type;

export const ProductMessage = UiSchema.TaggedEnum({
  Listed: { pieces: Schema.Array(PieceSummary) },
  /** A new piece, made or imported: the page opens it. */
  Opened: { id: Schema.String },
  /** A new piece's text didn't read: the dialog says why. */
  Refused: { message: Schema.String },
  Failed: { message: Schema.String },
  Exported: {},
  ToggledDrawer: {},
  TypedQuery: { text: Schema.String },
  ClickedPiece: { id: Schema.String },
  ClickedNew: {},
  ChoseNewMode: { mode: NewMode },
  TypedNew: { field: Schema.Literals(["title", "text"]), text: Schema.String },
  SubmittedNew: {},
  CancelledNew: {},
  StartedRename: { id: Schema.String, title: Schema.String },
  TypedRename: { text: Schema.String },
  CommittedRename: {},
  CancelledRename: {},
  AskedDelete: { id: Schema.String },
  ConfirmedDelete: {},
  CancelledDelete: {},
  ToggledMenu: {},
  ClickedExport: {},
  ClickedImport: {},
  /** Files to import: the ones picked, or dropped on the page. */
  GotFiles: { files: Schema.Array(PickedFile) },
  PressedEscape: {},
});
export type ProductMessage = typeof ProductMessage.Type;
