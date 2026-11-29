#!/usr/bin/env bun
// Commands for an agent working with the tab player. See ../AGENTS.md. Prints JSON; exits 1 on an error.
import { Data, Effect, Schema } from "effect";
import { FetchHttpClient, HttpClient, HttpClientRequest } from "effect/http";
import { Snapshot } from "../src/agent/protocol.ts";

const base = (process.env["TAB_URL"] ?? "http://localhost:5190").replace(/\/$/, "");

/** The server answered with an error; its reply is printed as it is. */
class Failed extends Data.TaggedError("Failed")<{ readonly reply: string }> {}

class Usage extends Data.TaggedError("Usage")<{ readonly message: string }> {}

/** The server's JSON reply as text; an error status fails with the reply. */
const call = (method: "GET" | "POST", path: string, body?: Schema.Json) =>
  Effect.gen(function* () {
    const client = yield* HttpClient.HttpClient;
    const request = HttpClientRequest.make(method)(`${base}/api/tab${path}`);
    const response = yield* client.execute(
      body === undefined ? request : HttpClientRequest.bodyJsonUnsafe(request, body),
    );
    const reply = yield* response.text;

    if (response.status >= 400) {
      return yield* new Failed({ reply });
    }

    return reply;
  });

const read = (source: string | undefined) =>
  Effect.promise(() =>
    source === undefined || source === "-" ? Bun.stdin.text() : Bun.file(source).text(),
  );

const decodeState = Schema.decodeUnknownEffect(Schema.fromJsonString(Snapshot));

const [command, ...args] = process.argv.slice(2);

const USAGE =
  "Usage: tab.ts state | wait | select <from> <to> | measures <a> <b> | write [file|-] | score <file|-> | tool <id> | highlight <id> [all|selection|measures a b] | highlights | unhighlight <n|all> | undo | done <askId> <message> | fail <askId> <message>";

const run = Effect.gen(function* () {
  switch (command) {
    case "state":
      return yield* call("GET", "");
    case "wait": {
      for (;;) {
        const ask = yield* call("GET", "/asks/next?wait=55");

        if (ask !== "") {
          return ask;
        }
      }
    }
    case "select":
      return yield* call("POST", "/select", { from: Number(args[0]), to: Number(args[1]) });
    case "measures":
      return yield* call("POST", "/select", { measures: [Number(args[0]), Number(args[1])] });
    case "write":
      return yield* call("POST", "/selection", { text: yield* read(args[0]) });
    case "score":
      return yield* call("POST", "/score", { text: yield* read(args[0]) });
    case "tool":
      return yield* call("POST", "/tool", { id: args[0] ?? "" });
    case "highlight":
      return yield* call(
        "POST",
        "/highlight",
        args[1] === "measures"
          ? { id: args[0] ?? "", measures: [Number(args[2]), Number(args[3])] }
          : { id: args[0] ?? "", range: args[1] === "all" ? "all" : "selection" },
      );
    case "highlights": {
      const state = yield* decodeState(yield* call("GET", ""));

      return JSON.stringify(
        { highlights: state.highlights, highlighters: state.highlighters },
        null,
        2,
      );
    }
    case "unhighlight":
      return yield* call("POST", "/unhighlight", {
        index: args[0] === "all" ? "all" : Number(args[0]),
      });
    case "undo":
      return yield* call("POST", "/undo", {});
    case "done":
    case "fail":
      return yield* call("POST", `/asks/${args[0]}`, {
        status: command === "done" ? "done" : "failed",
        message: args.slice(1).join(" "),
      });
    default:
      return yield* new Usage({ message: USAGE });
  }
});

const printed = (text: string) => Effect.promise(() => Bun.write(Bun.stdout, `${text}\n`));

const exit = Effect.sync(() => process.exit(1));

const main = run.pipe(
  Effect.matchEffect({
    onSuccess: printed,
    onFailure: (error) =>
      printed(
        error._tag === "Failed" ? error.reply : JSON.stringify({ error: error.message }),
      ).pipe(Effect.andThen(exit)),
  }),
  Effect.provide(FetchHttpClient.layer),
);

await Effect.runPromise(main);
