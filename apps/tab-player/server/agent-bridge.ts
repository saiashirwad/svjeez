import type { IncomingMessage, ServerResponse } from "node:http";
import { randomUUID } from "node:crypto";
import { Data, Predicate, Result, Schema } from "effect";
import type { Plugin } from "vite";
import {
  Ack,
  AgentCommand,
  AskCreated,
  AskFinish,
  AskRequest,
  AskTaken,
  AskUpdate,
  BridgeError,
  COMMANDS,
  CommandEnvelope,
  Ok,
  Snapshot,
} from "../src/agent/protocol.ts";

interface Ask {
  readonly id: string;
  readonly instruction: string;
  readonly state: Snapshot;
  status: AskUpdate["status"];
  message?: string;
}

const ACK_TIMEOUT = 5000;

/** A request's body as JSON, or `{}` when it has none. */
const Body = Schema.fromJsonString(Schema.Json);

const bodyOf = async (req: IncomingMessage): Promise<string> => {
  let raw = "";
  req.setEncoding("utf8");

  for await (const chunk of req) {
    raw += String(chunk);
  }

  return raw === "" ? "{}" : raw;
};

/** Decodes `value` with `schema`, or throws an error whose message says what is wrong with it. */
const decode = <S extends Schema.Top & { readonly DecodingServices: never }>(
  schema: S,
  value: unknown,
): S["Type"] => {
  const result = Schema.decodeUnknownResult(schema)(value);

  if (Result.isFailure(result)) {
    throw new BadRequest({ message: result.failure.message });
  }

  return result.success;
};

class BadRequest extends Data.TaggedError("BadRequest")<{ readonly message: string }> {}

const send = <S extends Schema.Top & { readonly EncodingServices: never }>(
  res: ServerResponse,
  status: number,
  schema: S,
  body: S["Type"],
) => {
  res.statusCode = status;
  res.setHeader("content-type", "application/json");
  res.end(JSON.stringify(Schema.encodeSync(schema)(body)));
};

const fail = (res: ServerResponse, status: number, error: BridgeError) =>
  send(res, status, BridgeError, error);

type BridgeError = typeof BridgeError.Type;

const messageOf = (error: unknown) =>
  Predicate.hasProperty(error, "message") && typeof error.message === "string"
    ? error.message
    : String(error);

/**
 * Each endpoint is a thin layer over one pure operation, so an MCP server can wrap the same operations one to one:
 *
 *   GET  /api/tab               snapshot()            the page's state
 *   POST /api/tab/select        rangeOfMeasures()     { from, to } beats, or { measures: [a, b] } from 1
 *   POST /api/tab/selection     replaceSelection()    { text } replaces the selected beats
 *   POST /api/tab/score         parse()               { text } replaces the whole score
 *   POST /api/tab/tool          runTool()             { id } runs a registered tool on the selection
 *   POST /api/tab/highlight     shiftLayers()         { id, range?: "all" | "selection", measures?: [a, b] } adds a layer
 *   POST /api/tab/unhighlight                         { index: n | "all" } removes layers, numbered from 1
 *   POST /api/tab/undo                                steps history back
 *   GET  /api/tab/asks/next     long poll for the next ask a user typed; POST /api/tab/asks/:id finishes it
 *
 * Bodies are decoded with the Schemas in src/agent/protocol.ts, so a malformed one is answered with what is wrong with
 * it. The functions live in src/doc and src/agent; the page applies each command and acknowledges it.
 *
 * A small HTTP bridge between the page and an agent. The page posts its state here; agents read it, send commands that
 * the page applies and acknowledges, and take asks the user typed in the page. Dev server only.
 */
export const agentBridge = (): Plugin => ({
  name: "tab-agent-bridge",
  configureServer(server) {
    let snapshot: Snapshot | undefined;
    const acks = new Map<string, (ack: Ack | BridgeError) => void>();
    const asks: Array<Ask> = [];
    const waiters = new Set<() => void>();
    const announce = (ask: Ask) =>
      server.ws.send({
        type: "custom",
        event: "tab:ask",
        data: Schema.encodeSync(AskUpdate)({
          id: ask.id,
          status: ask.status,
          ...(ask.message !== undefined && { message: ask.message }),
        }),
      });

    /** Sends a command to the page and waits for its acknowledgement. */
    const command = (sent: AgentCommand): Promise<Ack | BridgeError> =>
      new Promise((resolve) => {
        const id = randomUUID();
        const timer = setTimeout(() => {
          acks.delete(id);
          resolve({ error: "The page did not answer. Is it open on this server?", timeout: true });
        }, ACK_TIMEOUT);
        acks.set(id, (ack) => {
          clearTimeout(timer);
          resolve(ack);
        });
        server.ws.send({
          type: "custom",
          event: "tab:command",
          data: Schema.encodeSync(CommandEnvelope)({ id, command: sent }),
        });
      });

    const handle = async (req: IncomingMessage, res: ServerResponse, next: () => void) => {
      const url = new URL(req.url ?? "/", "http://bridge");
      const path = url.pathname.replace(/\/$/, "");
      const method = req.method ?? "GET";

      try {
        if (method === "GET" && path === "") {
          return snapshot
            ? send(res, 200, Snapshot, snapshot)
            : fail(res, 503, { error: "No page has connected yet." });
        }
        if (method === "GET" && path === "/asks/next") {
          const wait = Math.min(Number(url.searchParams.get("wait") ?? 0), 60) * 1000;
          const take = () => asks.find((a) => a.status === "waiting");
          let ask = take();

          if (!ask && wait > 0) {
            await new Promise<void>((resolve) => {
              const wake = () => {
                clearTimeout(timer);
                waiters.delete(wake);
                resolve();
              };
              const timer = setTimeout(wake, wait);
              waiters.add(wake);
              req.on("close", wake);
            });
            ask = take();
          }
          if (!ask) {
            res.statusCode = 204;

            return send(res, 200, Ok, { ok: true });
          }
          ask.status = "working";
          announce(ask);
          const { selection, selectionText, score, tuning } = ask.state;
          // The page selects what the ask was about, so `write` lands there.
          if (selection) {
            command({ type: "select", args: selection }).catch(() => {});
          }

          return send(res, 200, AskTaken, {
            id: ask.id,
            instruction: ask.instruction,
            selection,
            selectionText,
            score,
            tuning,
          });
        }
        if (method !== "POST") {
          return next();
        }
        const body = decode(Body, await bodyOf(req));

        if (path === "/state") {
          snapshot = decode(Snapshot, body);

          return send(res, 200, Ok, { ok: true });
        }
        if (path === "/ack") {
          const ack = decode(Ack, body);
          acks.get(ack.id)?.(ack);
          // The page's answer carries its newest state; reads right after a command see it.
          if ("state" in ack) {
            snapshot = ack.state;
          }
          acks.delete(ack.id);

          return send(res, 200, Ok, { ok: true });
        }
        if (path === "/asks") {
          const { instruction, state } = decode(AskRequest, body);
          const ask: Ask = { id: randomUUID(), instruction, state, status: "waiting" };
          asks.push(ask);
          announce(ask);
          for (const wake of waiters) {
            wake();
          }

          return send(res, 200, AskCreated, { id: ask.id });
        }
        const finish = /^\/asks\/([^/]+)$/.exec(path);

        if (finish) {
          const ask = asks.find((a) => a.id === finish[1]);

          if (!ask) {
            return fail(res, 404, { error: "No such ask." });
          }
          const { status, message } = decode(AskFinish, body);
          ask.status = status === "failed" ? "failed" : "done";

          if (message !== undefined) {
            ask.message = message;
          }
          announce(ask);

          return send(res, 200, Ok, { ok: true });
        }
        const type = path.slice(1);

        if (!COMMANDS.has(type)) {
          return next();
        }
        const ack = await command(decode(AgentCommand, { type, args: body }));

        return "state" in ack
          ? send(res, 200, Snapshot, ack.state)
          : fail(res, "timeout" in ack ? 504 : 422, ack);
      } catch (error_) {
        return fail(res, Predicate.isTagged(error_, "BadRequest") ? 400 : 500, {
          error: messageOf(error_),
        });
      }
    };
    server.middlewares.use("/api/tab", (req, res, next) => {
      handle(req, res, next).catch((error_: unknown) =>
        fail(res, 500, { error: messageOf(error_) }),
      );
    });
  },
});
