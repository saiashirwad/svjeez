#!/usr/bin/env bun
// Commands for an agent working with the tab player. See ../AGENTS.md. Prints JSON; exits 1 on an error.
import { Data, Effect, Schema } from "effect";
import { FetchHttpClient } from "effect/http";
import { HttpApiClient } from "effect/http-api";
import { TabApi } from "../src/agent/api.ts";
import { AskTaken, ProposeArgs, Snapshot } from "../src/agent/protocol.ts";
import { PracticeArgs } from "../src/practice/args.ts";

const base = process.env["TAB_URL"] ?? "http://localhost:5190";

class Usage extends Data.TaggedError("Usage")<{ readonly message: string }> {}

const USAGE =
  "Usage: tab.ts state | wait | select <from> <to> | measures <a> <b> | write [file|-] | score <file|-> | tuning [notes...] | tool <id> | highlight <id> [all|selection|measures a b] | highlights | unhighlight <n|all> | undo | practice <file.json|-> | variations <a> <b> <file.json|-> | done <askId> <message> | fail <askId> <message>";

const Highlights = Schema.Struct({
  highlights: Snapshot.fields.highlights,
  highlighters: Snapshot.fields.highlighters,
});
const Done = Schema.Struct({ ok: Schema.Literal(true) });
const Failure = Schema.Struct({ error: Schema.String, kind: Schema.String });

const [command, ...args] = process.argv.slice(2);

const run = Effect.gen(function* () {
  const { agent } = yield* HttpApiClient.make(TabApi, { baseUrl: base });
  let state: Snapshot;

  switch (command) {
    case "state":
      state = yield* agent.state();
      break;
    case "wait": {
      for (;;) {
        const ask = yield* agent.next({ query: { wait: 55 } });

        if (ask !== undefined) {
          return yield* Schema.encodeEffect(Schema.fromJsonString(AskTaken))(ask);
        }
      }
    }
    case "select":
      state = yield* agent.select({ payload: { from: Number(args[0]), to: Number(args[1]) } });
      break;
    case "measures":
      state = yield* agent.select({ payload: { measures: [Number(args[0]), Number(args[1])] } });
      break;
    case "write":
    case "score": {
      const source = args[0];
      const text = yield* Effect.promise(() =>
        source === undefined || source === "-" ? Bun.stdin.text() : Bun.file(source).text(),
      );
      state =
        command === "write"
          ? yield* agent.selection({ payload: { text } })
          : yield* agent.score({ payload: { text } });
      break;
    }
    case "tuning":
      // Without notes, it reads the tuning; the state has it, with the open strings' octaves.
      state =
        args.length === 0
          ? yield* agent.state()
          : yield* agent.tuning({ payload: { notes: args } });
      break;
    case "tool":
      state = yield* agent.tool({ payload: { id: args[0] ?? "" } });
      break;
    case "highlight":
      state = yield* agent.highlight({
        payload:
          args[1] === "measures"
            ? { id: args[0] ?? "", measures: [Number(args[2]), Number(args[3])] }
            : { id: args[0] ?? "", range: args[1] === "all" ? "all" : "selection" },
      });
      break;
    case "highlights":
      return yield* Schema.encodeEffect(Schema.fromJsonString(Highlights))(yield* agent.state());
    case "unhighlight":
      state = yield* agent.unhighlight({
        payload: { index: args[0] === "all" ? "all" : Number(args[0]) },
      });
      break;
    case "undo":
      state = yield* agent.undo();
      break;
    case "practice": {
      // A practice item for the open score, kept in the page's Practice panel: JSON { name?, measures?, bpm?, ramp?, sound? }.
      const source = args[0];
      const json = yield* Effect.promise(() =>
        source === undefined || source === "-" ? Bun.stdin.text() : Bun.file(source).text(),
      );

      state = yield* agent.practice({
        payload: yield* Schema.decodeEffect(Schema.fromJsonString(PracticeArgs))(json),
      });
      break;
    }
    case "variations": {
      // Options for measures a to b, kept in the page's Variations panel: a JSON array of { label?, text }.
      const source = args[2];
      const json = yield* Effect.promise(() =>
        source === undefined || source === "-" ? Bun.stdin.text() : Bun.file(source).text(),
      );
      const variations = yield* Schema.decodeEffect(
        Schema.fromJsonString(ProposeArgs.fields.variations),
      )(json);

      state = yield* agent.propose({
        payload: { measures: [Number(args[0]), Number(args[1])], variations },
      });
      break;
    }
    case "done":
    case "fail":
      yield* agent.finish({
        params: { id: args[0] ?? "" },
        payload: {
          status: command === "done" ? "done" : "failed",
          message: args.slice(1).join(" "),
        },
      });

      return yield* Schema.encodeEffect(Schema.fromJsonString(Done))({ ok: true });
    default:
      return yield* new Usage({ message: USAGE });
  }

  // The other commands answer with the page's new state.
  return yield* Schema.encodeEffect(Schema.fromJsonString(Snapshot))(state);
});

const main = run.pipe(
  Effect.matchEffect({
    onSuccess: (text) => Effect.promise(() => Bun.write(Bun.stdout, `${text}\n`)),
    onFailure: (error) =>
      Schema.encodeEffect(Schema.fromJsonString(Failure))({
        error: error.message,
        kind: error._tag,
      }).pipe(
        Effect.orDie,
        Effect.flatMap((text) => Effect.promise(() => Bun.write(Bun.stdout, `${text}\n`))),
        Effect.andThen(Effect.sync(() => process.exit(1))),
      ),
  }),
  Effect.provide(FetchHttpClient.layer),
);

await Effect.runPromise(main);
