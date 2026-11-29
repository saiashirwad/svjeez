import type { ControlValue } from "@svjeez/live";
import { Data, Effect, Predicate } from "effect";
import { HttpClient, HttpClientRequest } from "effect/http";
import type { Preview, StateView, Variant } from "../workspace.ts";

export type { ControlValue };

export type Reply<A> = A | { readonly failure: string };

/** The dev server answered with something that is not an object. */
class NotAReply extends Data.TaggedError("NotAReply") {
  override get message() {
    return "The dev server answered with something other than a reply.";
  }
}

/** The page trusts its own server's shape, so any object is taken as the reply. */
const isReply = <A extends object>(value: unknown): value is Reply<A> => Predicate.isObject(value);

export const isError = <A extends object>(reply: Reply<A>): reply is { readonly failure: string } =>
  "failure" in reply;

type Body = Readonly<Record<string, ControlValue>>;

/** Sends a request and reads its reply: the page trusts its own server's shape, so an object is enough. */
const send = <A extends object>(
  request: HttpClientRequest.HttpClientRequest,
): Effect.Effect<Reply<A>, never, HttpClient.HttpClient> =>
  Effect.gen(function* () {
    const response = yield* HttpClient.execute(request);
    const reply = yield* response.json;

    if (!isReply<A>(reply)) {
      return yield* new NotAReply();
    }

    return reply;
  }).pipe(
    Effect.catch((error) =>
      Effect.succeed({ failure: "The dev server did not answer: " + String(error) }),
    ),
  );

const post = <A extends object>(url: string, body?: Body) =>
  send<A>(HttpClientRequest.post(url).pipe(HttpClientRequest.bodyJsonUnsafe(body ?? {})));

export const api = {
  state: () => send<StateView>(HttpClientRequest.get("/api/state")),
  open: (file: string) => post<StateView>("/api/open", { file }),
  preview: (key: string, value: ControlValue) =>
    post<Preview | { readonly stale: true }>("/api/preview", { key, value }),
  commit: (key: string, value: ControlValue) => post<StateView>("/api/commit", { key, value }),
  extract: (key: string, name: string) => post<StateView>("/api/extract", { key, name }),
  variants: (key: string) =>
    post<{ readonly variants: ReadonlyArray<Variant> }>("/api/variants", { key }),
  undo: () => post<StateView>("/api/undo"),
  redo: () => post<StateView>("/api/redo"),
};
