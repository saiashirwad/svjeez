#!/usr/bin/env bun
// Commands for an agent working with the tab player. See ../AGENTS.md. Prints JSON; exits 1 on an error.
import { jsonObject } from "../json.ts";
import type { Json } from "../json.ts";

const base = (process.env["TAB_URL"] ?? "http://localhost:5190").replace(/\/$/, "");

const out = (json: string) => Bun.write(Bun.stdout, `${json}\n`);

/** The server's JSON reply as text; an error status prints it and exits 1. */
const call = async (method: string, path: string, body?: Json): Promise<string> => {
  const res = await fetch(`${base}/api/tab${path}`, {
    method,
    headers: { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const reply = await res.text();

  if (!res.ok) {
    await out(reply);
    process.exit(1);
  }

  return reply;
};

const read = (source: string | undefined): Promise<string> =>
  source === undefined || source === "-" ? Bun.stdin.text() : Bun.file(source).text();

const [command, ...args] = process.argv.slice(2);

const run = async (): Promise<string> => {
  switch (command) {
    case "state":
      return call("GET", "");
    case "wait": {
      for (;;) {
        const ask = await call("GET", "/asks/next?wait=55");

        if (ask !== "") {
          return ask;
        }
      }
    }
    case "select":
      return call("POST", "/select", { from: Number(args[0]), to: Number(args[1]) });
    case "measures":
      return call("POST", "/select", { measures: [Number(args[0]), Number(args[1])] });
    case "write":
      return call("POST", "/selection", { text: await read(args[0]) });
    case "score":
      return call("POST", "/score", { text: await read(args[0]) });
    case "tool":
      return call("POST", "/tool", { id: args[0] ?? "" });
    case "highlight":
      return call(
        "POST",
        "/highlight",
        args[1] === "measures"
          ? { id: args[0] ?? "", measures: [Number(args[2]), Number(args[3])] }
          : { id: args[0] ?? "", range: args[1] === "all" ? "all" : "selection" },
      );
    case "highlights": {
      const state = jsonObject(JSON.parse(await call("GET", "")));

      return JSON.stringify(
        { highlights: state["highlights"], highlighters: state["highlighters"] },
        null,
        2,
      );
    }
    case "unhighlight":
      return call("POST", "/unhighlight", { index: args[0] === "all" ? "all" : Number(args[0]) });
    case "undo":
      return call("POST", "/undo", {});
    case "done":
    case "fail":
      return call("POST", `/asks/${args[0]}`, {
        status: command === "done" ? "done" : "failed",
        message: args.slice(1).join(" "),
      });
    default:
      throw new Error(
        "Usage: tab.ts state | wait | select <from> <to> | measures <a> <b> | write [file|-] | score <file|-> | tool <id> | highlight <id> [all|selection|measures a b] | highlights | unhighlight <n|all> | undo | done <askId> <message> | fail <askId> <message>",
      );
  }
};

try {
  await out(await run());
} catch (error) {
  await out(JSON.stringify({ error: error instanceof Error ? error.message : String(error) }));
  process.exit(1);
}
