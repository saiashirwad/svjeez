import { Context, Data, Effect, Layer, Option, Queue, Schema, Stream } from "effect";
import { HttpClient, HttpClientRequest, HttpClientResponse } from "effect/http";
import { Ack, AskCreated, AskRequest, AskUpdate, CommandEnvelope, Snapshot } from "./protocol.ts";

/** What the dev server's agent bridge tells the page over the HMR socket. */
export const BridgeEvent = Schema.Union([
  Schema.TaggedStruct("Command", CommandEnvelope.fields),
  Schema.TaggedStruct("Ask", AskUpdate.fields),
  Schema.TaggedStruct("Connected", {}),
]);
export type BridgeEvent = typeof BridgeEvent.Type;

const commandOf = Schema.decodeUnknownOption(CommandEnvelope);
const askOf = Schema.decodeUnknownOption(AskUpdate);

const noop = () => {};

/** Events from the bridge, for as long as the page listens; nothing outside the dev server. */
export const bridgeEvents: Stream.Stream<BridgeEvent> = Stream.callback<BridgeEvent>((queue) => {
  const offer = (event: Option.Option<BridgeEvent>) => {
    if (Option.isSome(event)) {
      Queue.offerUnsafe(queue, event.value);
    }
  };
  const commanded = (data: unknown) =>
    offer(Option.map(commandOf(data), (envelope) => ({ _tag: "Command", ...envelope })));
  const asked = (data: unknown) =>
    offer(Option.map(askOf(data), (update) => ({ _tag: "Ask", ...update })));
  const connected = () => offer(Option.some({ _tag: "Connected" }));

  return Effect.acquireRelease(
    Effect.sync(() => {
      const hot = import.meta.hot;

      if (!hot) {
        return noop;
      }
      hot.on("tab:command", commanded);
      hot.on("tab:ask", asked);
      hot.on("vite:ws:connect", connected);

      return () => {
        hot.off("tab:command", commanded);
        hot.off("tab:ask", asked);
        hot.off("vite:ws:connect", connected);
      };
    }),
    (off) => Effect.sync(off),
  );
});

/** Whether the page runs on the dev server, where the bridge is. */
export const bridged = (): boolean => import.meta.hot !== undefined;

export class BridgeUnreachable extends Data.TaggedError("BridgeUnreachable") {}

/** The page's side of the bridge's HTTP endpoints. */
export class AgentBridge extends Context.Service<
  AgentBridge,
  {
    /** Tells the bridge what the page holds, so agents read it fresh. Best effort. */
    readonly publish: (state: Snapshot) => Effect.Effect<void>;
    /** Answers a command. Best effort: the bridge times out an answer that never arrives. */
    readonly acknowledge: (ack: Ack) => Effect.Effect<void>;
    /** Hands an ask to agents; its id names it in later status updates. */
    readonly ask: (
      instruction: string,
      state: Snapshot,
    ) => Effect.Effect<string, BridgeUnreachable>;
  }
>()("tab-player/AgentBridge") {
  static readonly layer = Layer.effect(
    AgentBridge,
    Effect.gen(function* () {
      const client = (yield* HttpClient.HttpClient).pipe(
        HttpClient.mapRequestInput(HttpClientRequest.prependUrl("/api/tab")),
        HttpClient.filterStatusOk,
      );
      const send = <S extends Schema.Top & { readonly EncodingServices: never }>(
        path: string,
        schema: S,
        body: S["Type"],
      ) =>
        HttpClientRequest.post(path).pipe(
          HttpClientRequest.schemaBodyJson(schema)(body),
          Effect.flatMap(client.execute),
        );

      return AgentBridge.of({
        publish: (state) => send("/state", Snapshot, state).pipe(Effect.ignore),
        acknowledge: (ack) => send("/ack", Ack, ack).pipe(Effect.ignore),
        ask: (instruction, state) =>
          send("/asks", AskRequest, { instruction, state }).pipe(
            Effect.flatMap(HttpClientResponse.schemaBodyJson(AskCreated)),
            Effect.map(({ id }) => id),
            Effect.mapError(() => new BridgeUnreachable()),
          ),
      });
    }),
  );
}
