import { Schema } from "effect";
import { HttpApi, HttpApiEndpoint, HttpApiGroup, HttpApiSchema } from "effect/http-api";
import {
  Ack,
  AskCreated,
  AskFinish,
  AskRequest,
  AskTaken,
  HighlightArgs,
  ProposeArgs,
  NewScoreArgs,
  SelectArgs,
  Snapshot,
  TextArgs,
  ToolArgs,
  TuningArgs,
  UnhighlightArgs,
} from "./protocol.ts";
import { PracticeArgs } from "../practice/args.ts";

export class NoPage extends Schema.TaggedError<NoPage, { readonly brand: unique symbol }>()(
  "NoPage",
  { message: Schema.String },
  { httpApiStatus: 503 },
) {}

/** The page never answered a command. Is it open on this server? */
export class PageTimeout extends Schema.TaggedError<
  PageTimeout,
  { readonly brand: unique symbol }
>()("PageTimeout", { message: Schema.String }, { httpApiStatus: 504 }) {}

/** The page could not apply a command, and says why. */
export class PageRefused extends Schema.TaggedError<
  PageRefused,
  { readonly brand: unique symbol }
>()("PageRefused", { message: Schema.String }, { httpApiStatus: 422 }) {}

export class NoSuchAsk extends Schema.TaggedError<NoSuchAsk, { readonly brand: unique symbol }>()(
  "NoSuchAsk",
  { message: Schema.String },
  { httpApiStatus: 404 },
) {}

const sent = { success: Snapshot, error: [PageTimeout, PageRefused] } as const;

/** What the page tells the bridge. */
export class PageApi extends HttpApiGroup.make("page").add(
  HttpApiEndpoint.post("publish", "/state", { payload: Snapshot }),
  HttpApiEndpoint.post("acknowledge", "/ack", { payload: Ack }),
  HttpApiEndpoint.post("ask", "/asks", { payload: AskRequest, success: AskCreated }),
) {}

/** What agents do. Each command goes to the page, and answers with the page's new state. */
export class AgentApi extends HttpApiGroup.make("agent").add(
  HttpApiEndpoint.get("state", "/", { success: Snapshot, error: NoPage }),
  HttpApiEndpoint.post("select", "/select", { payload: SelectArgs, ...sent }),
  HttpApiEndpoint.post("selection", "/selection", { payload: TextArgs, ...sent }),
  HttpApiEndpoint.post("score", "/score", { payload: TextArgs, ...sent }),
  HttpApiEndpoint.post("tool", "/tool", { payload: ToolArgs, ...sent }),
  HttpApiEndpoint.post("highlight", "/highlight", { payload: HighlightArgs, ...sent }),
  HttpApiEndpoint.post("unhighlight", "/unhighlight", { payload: UnhighlightArgs, ...sent }),
  HttpApiEndpoint.post("tuning", "/tuning", { payload: TuningArgs, ...sent }),
  HttpApiEndpoint.post("undo", "/undo", sent),
  HttpApiEndpoint.post("practice", "/practice", { payload: PracticeArgs, ...sent }),
  HttpApiEndpoint.post("propose", "/variations", { payload: ProposeArgs, ...sent }),
  HttpApiEndpoint.post("newScore", "/new-score", { payload: NewScoreArgs, ...sent }),
  /** Long polls for the next ask a user typed, waiting up to `wait` seconds; nothing when none came. */
  HttpApiEndpoint.get("next", "/asks/next", {
    query: { wait: Schema.optionalKey(Schema.Finite) },
    success: [AskTaken, HttpApiSchema.NoContent],
  }),
  HttpApiEndpoint.post("finish", "/asks/:id", {
    params: { id: Schema.String },
    payload: AskFinish,
    error: NoSuchAsk,
  }),
) {}

/** The bridge's HTTP API, served by the dev server and called by the page and the agent CLI. */
export class TabApi extends HttpApi.make("tab").add(PageApi).add(AgentApi).prefix("/api/tab") {}
