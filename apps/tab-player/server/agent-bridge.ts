import type { ServerResponse } from "node:http";
import { text } from "node:stream/consumers";
import { Duration, Effect, Layer, Number as Num, Option } from "effect";
import { HttpRouter, HttpServer } from "effect/http";
import { HttpApiBuilder } from "effect/http-api";
import type { Connect, Plugin } from "vite";
import { TabApi } from "../src/agent/api.ts";
import { Bridge, PageSocket } from "./bridge.ts";

/**
 * Serves the bridge's API (src/agent/api.ts) from the dev server. The page posts its state here; agents read it, send
 * commands that the page applies and acknowledges, and take asks the user typed in the page. The work is in ./bridge.ts;
 * these handlers only map endpoints onto it.
 */

const PageHandlers = HttpApiBuilder.group(
  TabApi,
  "page",
  Effect.fn(function* (handlers) {
    const bridge = yield* Bridge;

    return handlers.handleAll({
      publish: ({ payload }) => bridge.publish(payload),
      acknowledge: ({ payload }) => bridge.acknowledge(payload),
      ask: ({ payload }) =>
        bridge
          .ask(payload.id, payload.instruction, payload.state)
          .pipe(Effect.as({ id: payload.id })),
    });
  }),
);

const AgentHandlers = HttpApiBuilder.group(
  TabApi,
  "agent",
  Effect.fn(function* (handlers) {
    const bridge = yield* Bridge;

    return handlers.handleAll({
      state: () => bridge.snapshot,
      select: ({ payload }) => bridge.command({ type: "select", args: payload }),
      selection: ({ payload }) => bridge.command({ type: "selection", args: payload }),
      score: ({ payload }) => bridge.command({ type: "score", args: payload }),
      tool: ({ payload }) => bridge.command({ type: "tool", args: payload }),
      highlight: ({ payload }) => bridge.command({ type: "highlight", args: payload }),
      unhighlight: ({ payload }) => bridge.command({ type: "unhighlight", args: payload }),
      tuning: ({ payload }) => bridge.command({ type: "tuning", args: payload }),
      undo: () => bridge.command({ type: "undo", args: {} }),
      practice: ({ payload }) => bridge.command({ type: "practice", args: payload }),
      propose: ({ payload }) => bridge.command({ type: "propose", args: payload }),
      newScore: ({ payload }) => bridge.command({ type: "newscore", args: payload }),
      next: ({ query }) =>
        bridge.take(Duration.seconds(Num.clamp(query.wait ?? 0, { minimum: 0, maximum: 60 }))).pipe(
          Effect.map(
            Option.match({
              onNone: () => undefined,
              onSome: ({
                id,
                instruction,
                state: { selection, selectionText, score, tuning, open },
              }) => ({
                id,
                instruction,
                selection,
                selectionText,
                score,
                tuning,
                open,
              }),
            }),
          ),
        ),
      finish: ({ params, payload }) =>
        bridge.finish(params.id, payload.status === "failed" ? "failed" : "done", payload.message),
    });
  }),
);

/** A Node request as a web one. Hanging up aborts it, which interrupts a long poll. */
const toRequest = async (req: Connect.IncomingMessage, res: ServerResponse) => {
  const hangUp = new AbortController();
  res.on("close", () => {
    if (!res.writableFinished) {
      hangUp.abort();
    }
  });
  const method = req.method ?? "GET";
  const headers = new Headers();

  for (const [name, value] of Object.entries(req.headers)) {
    for (const item of [value ?? []].flat()) {
      headers.append(name, item);
    }
  }

  return new Request(new URL(req.originalUrl ?? req.url ?? "/", "http://bridge"), {
    method,
    headers,
    signal: hangUp.signal,
    ...(method !== "GET" && method !== "HEAD" && { body: await text(req) }),
  });
};

export const agentBridge = (): Plugin => ({
  name: "tab-agent-bridge",
  configureServer(server) {
    const socket = Layer.succeed(PageSocket)({
      send: (event, data) => Effect.sync(() => server.ws.send({ type: "custom", event, data })),
    });
    const { handler, dispose } = HttpRouter.toWebHandler(
      HttpApiBuilder.layer(TabApi).pipe(
        Layer.provide(
          Layer.mergeAll(PageHandlers, AgentHandlers).pipe(
            Layer.provide(Bridge.layer),
            Layer.provide(socket),
          ),
        ),
        Layer.provide(HttpServer.layerServices),
      ),
      { disableLogger: true },
    );
    server.httpServer?.on("close", () => {
      dispose().catch(() => {});
    });
    server.middlewares.use("/api/tab", (req, res, next) => {
      toRequest(req, res)
        .then((request) => handler(request))
        .then(async (response) => {
          res.statusCode = response.status;
          response.headers.forEach((value, name) => res.setHeader(name, value));
          res.end(Buffer.from(await response.arrayBuffer()));
        })
        .catch(next);
    });
  },
});
