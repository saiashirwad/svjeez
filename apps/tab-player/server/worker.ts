// The subprocess that tab_run runs a snippet in: reads a Request as JSON on stdin and prints one JSON line, a Reply.
import { Schema } from "effect";
import { answerSnippet, Reply, Request, SnippetError } from "./snippet.ts";

const { code, ...input } = Schema.decodeSync(Schema.fromJsonString(Request))(
  await Bun.stdin.text(),
);
const reply = await answerSnippet(code, input).catch((error: unknown) =>
  error instanceof SnippetError
    ? { error: error.message, logs: error.logs }
    : { error: String(error), logs: [] },
);

process.stdout.write(`\n${Schema.encodeSync(Schema.fromJsonString(Reply))(reply)}\n`);
