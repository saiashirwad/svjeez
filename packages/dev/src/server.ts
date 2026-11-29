import { BunHttpServer } from "@effect/platform-bun";
import { Data, Duration, Effect, Layer, Stream } from "effect";
import type { Scope } from "effect";
import { HttpRouter, HttpServer, HttpServerResponse } from "effect/http";
import { HttpApiBuilder } from "effect/http-api";
import { Api } from "./api.ts";
import { BunImport } from "./loader.ts";
import { page } from "./page.ts";
import { Workspace } from "./workspace.ts";
import type { WorkspaceOptions, WorkspaceShape } from "./workspace.ts";

const NO_STORE = { "cache-control": "no-store" };

/** The page script would not bundle. */
class Unbundled extends Data.TaggedError("Unbundled")<{ readonly message: string }> {}

/** The page script. Published, it is compiled JavaScript; run from this repo, it is TypeScript. */
const CLIENT = new URL("./client/main.ts", import.meta.url).pathname;

/** The page script, bundled for the browser each time the server starts: from svjeez's sources when run from them. */
const bundle = Effect.gen(function* () {
  const result = yield* Effect.tryPromise({
    try: () =>
      Bun.build({
        entrypoints: [CLIENT],
        target: "browser",
        conditions: CLIENT.endsWith(".ts") ? ["@svjeez/source"] : [],
        sourcemap: "inline",
      }),
    catch: (why) =>
      new Unbundled({
        message: why instanceof AggregateError ? why.errors.map(String).join("\n") : String(why),
      }),
  });
  const [output] = result.outputs;

  if (!result.success || !output) {
    return yield* new Unbundled({ message: result.logs.map(String).join("\n") });
  }

  return yield* Effect.promise(() => output.text());
});

/** Every endpoint of the API, answered by the workspace. */
const handlers = HttpApiBuilder.group(Api, "dev", (handlers) =>
  Effect.map(Workspace, (workspace) =>
    handlers
      .handle("state", () => workspace.state)
      .handle("open", ({ payload }) => workspace.open(payload.file))
      .handle("preview", ({ payload }) => workspace.preview(payload.key, payload.value))
      .handle("commit", ({ payload }) => workspace.commit(payload.key, payload.value))
      .handle("extract", ({ payload }) => workspace.extract(payload.key, payload.name))
      .handle("variants", ({ payload }) => workspace.variants(payload.key))
      .handle("undo", () => workspace.undo)
      .handle("redo", () => workspace.redo),
  ),
);

/** Server-sent events: the whole state each time it changes, with a comment every 15 seconds to keep it open. */
const events = (workspace: WorkspaceShape) =>
  HttpServerResponse.stream(
    Stream.encodeText(
      Stream.merge(
        workspace.views.pipe(Stream.map((view) => "data: " + JSON.stringify(view) + "\n\n")),
        Stream.tick(Duration.seconds(15)).pipe(Stream.map(() => ": ping\n\n")),
      ),
    ),
    { contentType: "text/event-stream", headers: { ...NO_STORE, connection: "keep-alive" } },
  );

/** What is not the API: the page, its script, the picture to download, and the event stream. */
const routes = (html: string, client: string) =>
  Layer.mergeAll(
    HttpRouter.add("GET", "/", HttpServerResponse.html(html)),
    HttpRouter.add(
      "GET",
      "/client.js",
      HttpServerResponse.text(client, { contentType: "text/javascript", headers: NO_STORE }),
    ),
    HttpRouter.add(
      "GET",
      "/api/svg",
      Workspace.use((workspace) =>
        Effect.map(workspace.svg, (svg) =>
          HttpServerResponse.text(svg, { contentType: "image/svg+xml", headers: NO_STORE }),
        ),
      ),
    ),
    HttpRouter.add("GET", "/api/events", Workspace.useSync(events)),
  );

type Server = Effect.Success<ReturnType<typeof BunHttpServer.make>>;

/** A server on `port`, or on the next free one of the 20 after it. */
const bind = (port: number, tries = 20): Effect.Effect<Server, never, Scope.Scope> =>
  BunHttpServer.make({ port }).pipe(
    Effect.catch((error) =>
      tries > 0 && port !== 0 ? bind(port + 1, tries - 1) : Effect.die(error),
    ),
  );

export interface ServeOptions extends WorkspaceOptions {
  readonly port: number;
  /** What the browser tab says. */
  readonly title: string;
}

/** The dev server: the workspace, its API and page, on the first free port from `port`. */
export const serve = (options: ServeOptions) =>
  Layer.unwrap(
    Effect.map(bundle, (client) =>
      HttpRouter.serve(
        Layer.merge(HttpApiBuilder.layer(Api), routes(page(options.title), client)).pipe(
          Layer.provide(handlers),
        ),
        {
          disableListenLog: true,
          disableLogger: true,
        },
      ).pipe(
        Layer.merge(
          Layer.effectDiscard(
            Effect.flatMap(HttpServer.HttpServer, (server) =>
              Effect.log(
                "svjeez dev: " +
                  options.root +
                  " at " +
                  ("port" in server.address
                    ? "http://localhost:" + server.address.port
                    : HttpServer.formatAddress(server.address)),
              ),
            ),
          ),
        ),
        Layer.provide(Workspace.layer(options)),
        Layer.provide(BunImport(options.root)),
        Layer.provide(
          Layer.merge(
            Layer.effect(HttpServer.HttpServer, bind(options.port)),
            BunHttpServer.layerHttpServices,
          ),
        ),
      ),
    ),
  );
