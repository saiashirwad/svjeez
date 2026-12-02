import { UiSchema } from "@effect/ui";
import { Schema } from "effect";

export const Me = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  email: Schema.NullOr(Schema.String),
  anonymous: Schema.Boolean,
});
export type Me = typeof Me.Type;

export const Role = Schema.Literals(["owner", "editor", "viewer"]);

/** A score in the library: mine, or shared with me as `viewer` or `editor`. */
export const ScoreItem = Schema.Struct({
  id: Schema.String,
  title: Schema.String,
  tags: Schema.Array(Schema.String),
  created: Schema.Finite,
  updated: Schema.Finite,
  role: Role,
});
export type ScoreItem = typeof ScoreItem.Type;

export const Share = Schema.Struct({
  token: Schema.String,
  role: Schema.Literals(["viewer", "editor"]),
  created: Schema.Finite,
});
export type Share = typeof Share.Type;

export const Token = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  created: Schema.Finite,
});
export type Token = typeof Token.Type;

export const Entry = Schema.Struct({
  seq: Schema.Finite,
  user: Schema.String,
  at: Schema.Finite,
  op: Schema.Union([
    Schema.TaggedStruct("ReplaceMeasures", {
      from: Schema.Finite,
      removed: Schema.Finite,
      inserted: Schema.Finite,
    }),
    Schema.TaggedStruct("SetTuning", { notes: Schema.Array(Schema.String) }),
  ]),
});
export type Entry = typeof Entry.Type;

/** An older version of the score, shown in place of the live one. */
export const Preview = Schema.Struct({
  seq: Schema.Finite,
  score: Schema.String,
  tuning: Schema.String,
});
export type Preview = typeof Preview.Type;

/** The bar's popovers; one is open at a time. */
export const Panel = Schema.Literals(["account", "share", "score", "history"]);
export type Panel = typeof Panel.Type;

export const AccountMode = Schema.Literals(["menu", "upgrade", "signin", "tokens"]);
export type AccountMode = typeof AccountMode.Type;

export const ProductModel = Schema.Struct({
  /** The score in the address, if any. */
  scoreId: Schema.NullOr(Schema.String),
  /** No server (`VITE_TAB_SYNC_URL` is unset): the library and the scores live in this browser, and there is no account. */
  local: Schema.Boolean,
  /** The address held a share link that did not open. */
  badLink: Schema.Boolean,
  me: Schema.NullOr(Me),
  /** The library: the copy the last visit left, then the server's; null until either arrives. */
  scores: Schema.NullOr(Schema.Array(ScoreItem)),
  /** Library changes made here that the server has not answered yet. */
  waiting: Schema.Finite,
  drawer: Schema.Boolean,
  query: Schema.String,
  rename: Schema.NullOr(Schema.Struct({ id: Schema.String, title: Schema.String })),
  deleting: Schema.NullOr(Schema.String),
  tagging: Schema.NullOr(Schema.Struct({ id: Schema.String, text: Schema.String })),
  /** The "New from changes" dialog: a lead sheet being typed (`perLine`, bars per line, is a hint nothing reads yet). */
  changes: Schema.NullOr(
    Schema.Struct({
      title: Schema.String,
      text: Schema.String,
      perLine: Schema.String,
      problem: Schema.NullOr(Schema.String),
    }),
  ),
  panel: Schema.NullOr(Panel),
  mode: AccountMode,
  email: Schema.String,
  password: Schema.String,
  /** Why the sign-in or save-your-work form was refused. */
  problem: Schema.NullOr(Schema.String),
  busy: Schema.Boolean,
  tokens: Schema.Array(Token),
  /** A token just minted: shown once. */
  minted: Schema.NullOr(Schema.String),
  shares: Schema.Array(Share),
  entries: Schema.Array(Entry),
  preview: Schema.NullOr(Preview),
});
export type ProductModel = typeof ProductModel.Type;

export const ProductMessage = UiSchema.TaggedEnum({
  /** An answer from the Worker, to the request named `tag` (and `key`, which tells apart requests of one kind). */
  Replied: { tag: Schema.String, key: Schema.String, status: Schema.Finite, data: Schema.Unknown },
  /** The library from `SyncLibrary`: null where it has nothing (no cache yet, or no answer to keep). */
  Loaded: {
    me: Schema.NullOr(Me),
    scores: Schema.NullOr(Schema.Array(ScoreItem)),
    waiting: Schema.Finite,
  },
  /** The browser is back online. */
  CameOnline: {},
  ToggledDrawer: {},
  TypedQuery: { text: Schema.String },
  ClickedNewScore: {},
  OpenedChanges: {},
  TypedChanges: { field: Schema.Literals(["title", "text", "perLine"]), text: Schema.String },
  SubmittedChanges: {},
  CancelledChanges: {},
  /** A lead sheet from an agent (the page bridge's `newscore`): the score is made at once. */
  ReceivedChanges: { title: Schema.String, text: Schema.String },
  ClickedScore: { id: Schema.String },
  StartedRename: { id: Schema.String, title: Schema.String },
  TypedRename: { text: Schema.String },
  CommittedRename: {},
  CancelledRename: {},
  AskedDelete: { id: Schema.String },
  ConfirmedDelete: {},
  CancelledDelete: {},
  StartedTag: { id: Schema.String },
  TypedTag: { text: Schema.String },
  CommittedTag: {},
  CancelledTag: {},
  ClickedRemoveTag: { id: Schema.String, tag: Schema.String },
  TogglePanel: { panel: Panel },
  ClosedPanel: {},
  ChoseMode: { mode: AccountMode },
  TypedEmail: { text: Schema.String },
  TypedPassword: { text: Schema.String },
  SubmittedAuth: {},
  ClickedSignOut: {},
  ClickedMint: {},
  ClickedRevokeToken: { id: Schema.String },
  ClickedCreateShare: { role: Schema.Literals(["viewer", "editor"]) },
  ClickedRevokeShare: { token: Schema.String },
  ClickedCopy: { text: Schema.String },
  ClickedVersion: { seq: Schema.Finite },
  ClickedRestore: {},
  ClickedBackToLatest: {},
  ClickedDownload: {},
  ClickedExportAll: {},
  /** Opens the file picker for `accept`: tab text, or a library backup. */
  ClickedImport: { accept: Schema.String },
  /** Files to import: the ones picked, or dropped on the page. */
  GotFiles: { files: Schema.Array(Schema.Struct({ name: Schema.String, text: Schema.String })) },
  ImportDone: { ok: Schema.Boolean, message: Schema.String, open: Schema.NullOr(Schema.String) },
  OpenedHistory: {},
  PressedEscape: {},
  CopyDone: { ok: Schema.Boolean },
  DownloadDone: { ok: Schema.Boolean },
});
export type ProductMessage = typeof ProductMessage.Type;

/** How long ago, in the units a person says it in. */
export const ago = (at: number) => {
  const seconds = Math.max(0, (Date.now() - at) / 1000);

  return seconds < 45
    ? "just now"
    : seconds < 3600
      ? `${Math.round(seconds / 60)}m ago`
      : seconds < 86_400
        ? `${Math.round(seconds / 3600)}h ago`
        : `${Math.round(seconds / 86_400)}d ago`;
};
