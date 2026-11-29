#!/usr/bin/env bun
// Commands for an agent working with the tab player. See ../AGENTS.md. Prints JSON; exits 1 on an error.
import { Data, Effect, Schema } from "effect";
import { FetchHttpClient } from "effect/http";
import { HttpApiClient } from "effect/http-api";
import { TabApi } from "../src/agent/api.ts";
import { AskTaken, Snapshot } from "../src/agent/protocol.ts";

const base = process.env["TAB_URL"] ?? "http://localhost:5190";

class Usage extends Data.TaggedError("Usage")<{ readonly message: string }> {}

const USAGE =
  "Usage: tab.ts state | wait | select <from> <to> | measures <a> <b> | write [file|-] | score <file|-> | tool <id> | highlight <id> [all|selection|measures a b] | highlights | unhighlight <n|all> | undo | done <askId> <message> | fail <askId> <message>";

const read = (source: string | undefined) =>
  Effect.promise(() =>
    source === undefined || source === "-" ? Bun.stdin.text() : Bun.file(source).text(),
  );

/** A value as the JSON the CLI prints. */
const json = <S extends Schema.Top & { readonly EncodingServices: never }>(schema: S) =>
  Schema.encodeEffect(Schema.fromJsonString(schema));

const Highlights = Schema.Struct({
  highlights: Snapshot.fields.highlights,
  highlighters: Snapshot.fields.highlighters,
});
const Done = Schema.Struct({ ok: Schema.Literal(true) });
const Failure = Schema.Struct({ error: Schema.String, kind: Schema.String });

/** A command's answer, the page's new state, as JSON. */
const state = <E, R>(sent: Effect.Effect<Snapshot, E, R>) => Effect.flatMap(sent, json(Snapshot));

const [command, ...args] = process.argv.slice(2);

const run = Effect.gen(function* () {
  const { agent } = yield* HttpApiClient.make(TabApi, { baseUrl: base });
  switch (command) {
    case "state":
      return yield* state(agent.state());
    case "wait": {
      for (;;) {
        const ask = yield* agent.next({ query: { wait: 55 } });

        if (ask !== undefined) {
          return yield* json(AskTaken)(ask);
        }
      }
    }
    case "select":
      return yield* state(
        agent.select({ payload: { from: Number(args[0]), to: Number(args[1]) } }),
      );
    case "measures":
      return yield* state(
        agent.select({ payload: { measures: [Number(args[0]), Number(args[1])] } }),
      );
    case "write":
      return yield* state(agent.selection({ payload: { text: yield* read(args[0]) } }));
    case "score":
      return yield* state(agent.score({ payload: { text: yield* read(args[0]) } }));
    case "tool":
      return yield* state(agent.tool({ payload: { id: args[0] ?? "" } }));
    case "highlight":
      return yield* state(
        agent.highlight({
          payload:
            args[1] === "measures"
              ? { id: args[0] ?? "", measures: [Number(args[2]), Number(args[3])] }
              : { id: args[0] ?? "", range: args[1] === "all" ? "all" : "selection" },
        }),
      );
    case "highlights":
      return yield* json(Highlights)(yield* agent.state());
    case "unhighlight":
      return yield* state(
        agent.unhighlight({ payload: { index: args[0] === "all" ? "all" : Number(args[0]) } }),
      );
    case "undo":
      return yield* state(agent.undo());
    case "done":
    case "fail":
      yield* agent.finish({
        params: { id: args[0] ?? "" },
        payload: {
          status: command === "done" ? "done" : "failed",
          message: args.slice(1).join(" "),
        },
      });

      return yield* json(Done)({ ok: true });
    default:
      return yield* new Usage({ message: USAGE });
  }
});

const printed = (text: string) => Effect.promise(() => Bun.write(Bun.stdout, `${text}\n`));

const main = run.pipe(
  Effect.matchEffect({
    onSuccess: printed,
    onFailure: (error) =>
      json(Failure)({ error: error.message, kind: error._tag }).pipe(
        Effect.orDie,
        Effect.flatMap(printed),
        Effect.andThen(Effect.sync(() => process.exit(1))),
      ),
  }),
  Effect.provide(FetchHttpClient.layer),
);

await Effect.runPromise(main);
