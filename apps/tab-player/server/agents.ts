/**
 * The agents connected over MCP, for the page's presence dots, and the person's messages waiting for one. An agent
 * counts as connected while it has called a tool in the last 30 seconds or is waiting for a message.
 */
import { Context, Effect, Layer, PubSub, Queue, Schedule } from "effect";
import type { Duration, Option } from "effect";
import type { Message } from "../model/passage.ts";
import type { Span } from "../model/piece.ts";
import type { Agent } from "../model/protocol.ts";
import { Rooms } from "./rooms.ts";

const RECENT_MS = 30_000;

interface Seen {
  readonly agent: Agent;
  readonly last: number;
  readonly waiting: number;
}

export class Agents extends Context.Service<
  Agents,
  {
    /** An agent called a tool, about a passage or not. */
    readonly seen: (id: string, name: string, span?: Span) => Effect.Effect<void>;
    readonly list: Effect.Effect<ReadonlyArray<Agent>>;
    /** Queues a message from the person for the next agent that asks. */
    readonly ask: (message: Message) => Effect.Effect<void>;
    /** The oldest message no agent has taken, waiting up to `wait` for one; the agent counts as connected meanwhile. */
    readonly next: (
      id: string,
      name: string,
      wait: Duration.Input,
    ) => Effect.Effect<Option.Option<Message>>;
    /** A message an agent took with `next`, by its id. */
    readonly asked: (id: string) => Effect.Effect<Message | undefined>;
  }
>()("tab-player/Agents") {
  static readonly layer = Layer.effect(
    Agents,
    Effect.gen(function* () {
      const { events } = yield* Rooms;
      const asks = yield* Queue.unbounded<Message>();
      const agents = new Map<string, Seen>();
      const taken = new Map<string, Message>();
      let shown = "[]";

      const listed = () => {
        const now = Date.now();

        return [...agents.values()].flatMap(({ agent, last, waiting }) =>
          waiting > 0 || now - last < RECENT_MS ? [agent] : [],
        );
      };
      // Tells every page when the agents connected (or what they look at) change.
      const announce = Effect.suspend(() => {
        const list = listed();
        const now = JSON.stringify(list);

        if (now === shown) {
          return Effect.void;
        }
        shown = now;
        return PubSub.publish(events, {
          piece: undefined,
          message: { _tag: "Presence", agents: list },
        });
      });
      const touch = (id: string, name: string, change: (seen: Seen) => Seen) =>
        Effect.suspend(() => {
          const now = Date.now();
          const was = agents.get(id) ?? { agent: { id, name, since: now }, last: now, waiting: 0 };
          agents.set(id, change({ ...was, last: now }));

          return announce;
        });

      yield* Effect.forkScoped(announce.pipe(Effect.repeat(Schedule.spaced("5 seconds"))));

      return Agents.of({
        seen: (id, name, span) =>
          touch(id, name, (seen) =>
            span === undefined ? seen : { ...seen, agent: { ...seen.agent, span } },
          ),
        list: Effect.sync(listed),
        ask: (message) => Queue.offer(asks, message).pipe(Effect.asVoid),
        next: (id, name, wait) =>
          Effect.acquireUseRelease(
            touch(id, name, (seen) => ({ ...seen, waiting: seen.waiting + 1 })),
            () =>
              Queue.take(asks).pipe(
                Effect.tap((message) => Effect.sync(() => taken.set(message.id, message))),
                Effect.timeoutOption(wait),
              ),
            () => touch(id, name, (seen) => ({ ...seen, waiting: seen.waiting - 1 })),
          ),
        asked: (id) => Effect.sync(() => taken.get(id)),
      });
    }),
  );
}
