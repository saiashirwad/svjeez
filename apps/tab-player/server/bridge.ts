import {
  Context,
  Deferred,
  Duration,
  Effect,
  HashMap,
  Layer,
  Option,
  Ref,
  Schema,
  Stream,
  SubscriptionRef,
} from "effect";
import { NoPage, NoSuchAsk, PageRefused, PageTimeout } from "../src/agent/api.ts";
import { AskUpdate, CommandEnvelope } from "../src/agent/protocol.ts";
import type { Ack, AgentCommand, Snapshot } from "../src/agent/protocol.ts";

/** An ask the user typed, and how far an agent has got with it. */
export interface Ask {
  readonly id: string;
  readonly instruction: string;
  readonly state: Snapshot;
  readonly status: AskUpdate["status"];
  readonly message?: string;
}

/** How the bridge reaches the page: in the dev server, Vite's HMR socket. */
export class PageSocket extends Context.Service<
  PageSocket,
  { readonly send: (event: string, data: unknown) => Effect.Effect<void> }
>()("tab-player/PageSocket") {}

const ACK_TIMEOUT = Duration.seconds(5);

const isWaiting = (ask: Ask) => ask.status === "waiting";

const newId = Effect.sync((): string => crypto.randomUUID());

/** The first waiting ask, now working, and the list with it marked. */
const claimFirst = (asks: ReadonlyArray<Ask>): [Option.Option<Ask>, ReadonlyArray<Ask>] => {
  const index = asks.findIndex(isWaiting);
  const ask = asks[index];

  if (ask === undefined) {
    return [Option.none(), asks];
  }
  const taken: Ask = { ...ask, status: "working" };

  return [Option.some(taken), asks.with(index, taken)];
};

/**
 * The bridge between the page and agents. It holds the page's latest state, passes commands to the page and waits
 * for each answer, and keeps the asks the user typed until an agent takes and finishes them.
 */
export class Bridge extends Context.Service<
  Bridge,
  {
    /** The page's latest state. */
    readonly snapshot: Effect.Effect<Snapshot, NoPage>;
    readonly publish: (state: Snapshot) => Effect.Effect<void>;
    /** Sends a command to the page and waits for its answer: the page's new state. */
    readonly command: (sent: AgentCommand) => Effect.Effect<Snapshot, PageTimeout | PageRefused>;
    /** The page's answer to a command it was sent. */
    readonly acknowledge: (ack: Ack) => Effect.Effect<void>;
    /** Queues an ask the user typed, and returns its id. */
    readonly ask: (instruction: string, state: Snapshot) => Effect.Effect<string>;
    /** Takes the oldest waiting ask, waiting up to `wait` for one. The page selects what it was about. */
    readonly take: (wait: Duration.Duration) => Effect.Effect<Option.Option<Ask>>;
    readonly finish: (
      id: string,
      status: "done" | "failed",
      message: string | undefined,
    ) => Effect.Effect<void, NoSuchAsk>;
  }
>()("tab-player/Bridge") {
  static readonly layer = Layer.effect(
    Bridge,
    Effect.gen(function* () {
      const socket = yield* PageSocket;
      const latest = yield* Ref.make(Option.none<Snapshot>());
      const answers = yield* Ref.make(HashMap.empty<string, Deferred.Deferred<Ack>>());
      const asks = yield* SubscriptionRef.make<ReadonlyArray<Ask>>([]);

      const announce = (ask: Ask) =>
        Schema.encodeEffect(AskUpdate)({
          id: ask.id,
          status: ask.status,
          ...(ask.message !== undefined && { message: ask.message }),
        }).pipe(
          Effect.orDie,
          Effect.flatMap((data) => socket.send("tab:ask", data)),
        );

      const command = Effect.fn("Bridge.command")(function* (sent: AgentCommand) {
        const id = yield* newId;
        const answer = yield* Deferred.make<Ack>();
        yield* Ref.update(answers, HashMap.set(id, answer));
        const envelope = yield* Schema.encodeEffect(CommandEnvelope)({ id, command: sent }).pipe(
          Effect.orDie,
        );
        yield* socket.send("tab:command", envelope);
        const ack = yield* Deferred.await(answer).pipe(
          Effect.timeoutOrElse({
            duration: ACK_TIMEOUT,
            orElse: () =>
              Effect.fail(
                new PageTimeout({ message: "The page did not answer. Is it open on this server?" }),
              ),
          }),
          Effect.ensuring(Ref.update(answers, HashMap.remove(id))),
        );

        return "state" in ack ? ack.state : yield* new PageRefused({ message: ack.error });
      });

      const claim = SubscriptionRef.modify(asks, claimFirst).pipe(
        Effect.tap(
          Option.match({
            onNone: () => Effect.void,
            onSome: (ask) =>
              announce(ask).pipe(
                // So that `write` lands on what the ask was about. Best effort: the agent can select again.
                Effect.andThen(
                  ask.state.selection
                    ? command({ type: "select", args: ask.state.selection }).pipe(
                        Effect.ignore,
                        Effect.forkDetach,
                      )
                    : Effect.void,
                ),
              ),
          }),
        ),
      );

      /** Waits until some ask is waiting. Interruptible, so a client that hangs up stops it. */
      const someWaiting = SubscriptionRef.changes(asks).pipe(
        Stream.filter((list) => list.some(isWaiting)),
        Stream.runHead,
        Effect.interruptible,
      );

      return Bridge.of({
        snapshot: Ref.get(latest).pipe(
          Effect.flatMap(
            Option.match({
              onNone: () => Effect.fail(new NoPage({ message: "No page has connected yet." })),
              onSome: Effect.succeed,
            }),
          ),
        ),
        publish: (state) => Ref.set(latest, Option.some(state)),
        command,
        acknowledge: (ack) =>
          Effect.gen(function* () {
            // The answer carries the page's newest state, so a read right after a command sees it.
            if ("state" in ack) {
              yield* Ref.set(latest, Option.some(ack.state));
            }
            const answer = HashMap.get(yield* Ref.get(answers), ack.id);

            if (Option.isSome(answer)) {
              yield* Deferred.succeed(answer.value, ack);
            }
          }),
        ask: (instruction, state) =>
          Effect.gen(function* () {
            const ask: Ask = { id: yield* newId, instruction, state, status: "waiting" };
            yield* SubscriptionRef.update(asks, (list) => [...list, ask]);
            yield* announce(ask);

            return ask.id;
          }),
        take: (wait) =>
          claim.pipe(
            Effect.flatMap((taken) =>
              Option.isSome(taken) || Duration.isZero(wait)
                ? Effect.succeed(taken)
                : someWaiting.pipe(
                    Effect.andThen(claim),
                    Effect.timeoutOption(wait),
                    Effect.map(Option.flatten),
                  ),
            ),
          ),
        finish: (id, status, message) =>
          Effect.gen(function* () {
            const finished = yield* SubscriptionRef.modify(
              asks,
              (list): [Option.Option<Ask>, ReadonlyArray<Ask>] => {
                const index = list.findIndex((ask) => ask.id === id);
                const ask = list[index];

                if (ask === undefined) {
                  return [Option.none(), list];
                }
                const done: Ask = { ...ask, status, ...(message !== undefined && { message }) };

                return [Option.some(done), list.with(index, done)];
              },
            );

            if (Option.isNone(finished)) {
              return yield* new NoSuchAsk({ message: `No ask "${id}".` });
            }
            yield* announce(finished.value);
          }),
      });
    }),
  );
}
