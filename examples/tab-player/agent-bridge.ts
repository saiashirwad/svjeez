import type { IncomingMessage, ServerResponse } from "node:http";
import { randomUUID } from "node:crypto";
import type { Plugin } from "vite";
import { isJson, text, toJson } from "./json.ts";
import type { Json } from "./json.ts";

interface Ask {
  id: string;
  instruction: string;
  state: Json;
  status: "waiting" | "working" | "done" | "failed";
  message?: string;
}

const COMMANDS = new Set([
  "select",
  "selection",
  "score",
  "tool",
  "highlight",
  "unhighlight",
  "undo",
]);
const ACK_TIMEOUT = 5000;

const bodyOf = async (req: IncomingMessage): Promise<Json> => {
  let raw = "";
  req.setEncoding("utf8");

  for await (const chunk of req) {
    raw += String(chunk);
  }
  const parsed = raw === "" ? {} : toJson(JSON.parse(raw));

  return isJson(parsed) ? parsed : {};
};

const send = (res: ServerResponse, status: number, body: unknown) => {
  res.statusCode = status;
  res.setHeader("content-type", "application/json");
  res.end(body === undefined ? "" : JSON.stringify(body));
};

/**
 * Each endpoint is a thin layer over one pure operation, so an MCP server can wrap the same operations one to one:
 *
 *   GET  /api/tab               snapshotOf()          the page's state
 *   POST /api/tab/select        rangeOfMeasures()     { from, to } beats, or { measures: [a, b] } from 1
 *   POST /api/tab/selection     replaceSelection()    { text } replaces the selected beats
 *   POST /api/tab/score         parse()               { text } replaces the whole score
 *   POST /api/tab/tool          runTool()             { id } runs a registered tool on the selection
 *   POST /api/tab/highlight     shiftLayers()         { id, range?: "all" | "selection", measures?: [a, b] } adds a layer
 *   POST /api/tab/unhighlight                         { index: n | "all" } removes layers, numbered from 1
 *   POST /api/tab/undo                                steps history back
 *   GET  /api/tab/asks/next     long poll for the next ask a user typed; POST /api/tab/asks/:id finishes it
 *
 * The functions live in edits.ts and look.ts; the page applies each command and acknowledges it.
 *
 * A small HTTP bridge between the page and an agent. The page posts its state here; agents read it, send commands that
 * the page applies and acknowledges, and take asks the user typed in the page. Dev server only.
 */
export const agentBridge = (): Plugin => ({
  name: "tab-agent-bridge",
  configureServer(server) {
    let snapshot: Json | undefined;
    const acks = new Map<string, (ack: Json) => void>();
    const asks: Array<Ask> = [];
    const waiters = new Set<() => void>();
    const tell = (event: string, data: unknown) => server.ws.send({ type: "custom", event, data });
    const announce = (ask: Ask) =>
      tell("tab:ask", { id: ask.id, status: ask.status, message: ask.message });

    /** Sends a command to the page and waits for its acknowledgement. */
    const command = (type: string, payload: Json): Promise<Json> =>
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
        tell("tab:command", { id, type, args: payload });
      });

    const handle = async (req: IncomingMessage, res: ServerResponse, next: () => void) => {
      const url = new URL(req.url ?? "/", "http://bridge");
      const path = url.pathname.replace(/\/$/, "");
      const method = req.method ?? "GET";

      try {
        if (method === "GET" && path === "") {
          return snapshot
            ? send(res, 200, snapshot)
            : send(res, 503, { error: "No page has connected yet." });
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
            return send(res, 204, undefined);
          }
          ask.status = "working";
          announce(ask);
          const { selection, selectionText, score, tuning } = ask.state;
          // The page selects what the ask was about, so `write` lands there.
          if (isJson(selection)) {
            command("select", {
              from: selection["from"] ?? null,
              to: selection["to"] ?? null,
            }).catch(() => {});
          }

          return send(res, 200, {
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
        const body = await bodyOf(req);

        if (path === "/state") {
          snapshot = body;

          return send(res, 200, { ok: true });
        }
        if (path === "/ack") {
          const id = text(body["id"]) ?? "";
          acks.get(id)?.(body);
          // The page's answer carries its newest state; reads right after a command see it.
          if (isJson(body["state"])) {
            snapshot = body["state"];
          }
          acks.delete(id);

          return send(res, 200, { ok: true });
        }
        if (path === "/asks") {
          const ask: Ask = {
            id: randomUUID(),
            instruction: text(body["instruction"]) ?? "",
            state: isJson(body["state"]) ? body["state"] : (snapshot ?? {}),
            status: "waiting",
          };
          asks.push(ask);
          announce(ask);
          for (const wake of waiters) {
            wake();
          }

          return send(res, 200, { id: ask.id });
        }
        const finish = /^\/asks\/([^/]+)$/.exec(path);

        if (finish) {
          const ask = asks.find((a) => a.id === finish[1]);

          if (!ask) {
            return send(res, 404, { error: "No such ask." });
          }
          ask.status = body["status"] === "failed" ? "failed" : "done";
          ask.message = text(body["message"]);
          announce(ask);

          return send(res, 200, { ok: true });
        }
        const type = path.slice(1);

        if (COMMANDS.has(type)) {
          const ack = await command(type, body);

          return typeof ack["error"] === "string"
            ? send(res, ack["timeout"] ? 504 : 422, ack)
            : send(res, 200, ack["state"] ?? ack);
        }

        return next();
      } catch (error) {
        return send(res, 400, { error: error instanceof Error ? error.message : String(error) });
      }
    };
    server.middlewares.use("/api/tab", (req, res, next) => {
      handle(req, res, next).catch((error: unknown) =>
        send(res, 500, { error: error instanceof Error ? error.message : String(error) }),
      );
    });
  },
});
