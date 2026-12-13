/** The one server's routes: the library under `/api`, the page's socket at `/ws` and agents' MCP at `/mcp`. */
import { Layer } from "effect";
import { McpProtocol, McpServer } from "effect/ai";
import { HttpRouter } from "effect/http";
import { HttpApiBuilder } from "effect/http-api";
import { BunHttpServer } from "@effect/platform-bun";
import { TabPlayerApi } from "../model/protocol.ts";
import { Agents } from "./agents.ts";
import { INSTRUCTIONS } from "./instructions.ts";
import { LibraryHandlers } from "./library.ts";
import { TabToolHandlers, TabTools } from "./mcp.ts";
import { Rooms } from "./rooms.ts";
import { SocketRoute } from "./socket.ts";
import { Store } from "./store.ts";

/** Every route, on the store in the SQLite file at `db`. */
export const routes = (db: string) =>
  Layer.mergeAll(
    HttpApiBuilder.layer(TabPlayerApi).pipe(Layer.provide(LibraryHandlers)),
    SocketRoute,
    McpServer.layerHttp({
      name: "tab",
      version: "0.2.0",
      instructions: INSTRUCTIONS,
      path: "/mcp",
      protocols: [McpProtocol.v2025_11_25, McpProtocol.v2025_06_18, McpProtocol.v2025_03_26],
      registrations: McpServer.toolkit(TabTools).pipe(Layer.provide(TabToolHandlers)),
    }),
  ).pipe(Layer.provide(Agents.layer), Layer.provide(Rooms.layer), Layer.provide(Store.layer(db)));

/** The server on `port` (0 for any free one); it provides the `HttpServer`, for its address. */
export const serve = (options: { readonly port: number; readonly db: string }) =>
  HttpRouter.serve(routes(options.db), { disableLogger: true }).pipe(
    Layer.provideMerge(
      BunHttpServer.layer({ port: options.port, gracefulShutdownTimeout: "1 second" }),
    ),
  );
