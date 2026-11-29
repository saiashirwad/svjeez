import type { Effect } from "effect";
import { ManagedRuntime, Schema } from "effect";
import { FetchHttpClient } from "effect/http";
import { HttpApiClient } from "effect/http-api";
import { Api, Failure, messageOf } from "../api.ts";

/** The page's one runtime: requests go out with `fetch`. */
export const runtime = ManagedRuntime.make(FetchHttpClient.layer);

/** The dev server's API, each method typed from its definition. */
export const api = await runtime.runPromise(HttpApiClient.make(Api));

/** Why a request failed: an error the server answered with, or no answer it could read. */
export type ApiError = Effect.Error<ReturnType<typeof api.state>>;

const isFailure = Schema.is(Schema.Union(Failure));

/** What the page says about a request that failed. */
export const reason = (error: ApiError): string =>
  isFailure(error) ? messageOf(error) : "The dev server did not answer: " + String(error);
