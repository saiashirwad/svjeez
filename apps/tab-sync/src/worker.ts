import { Worker } from "@alchemy.run/cloudflare";
import { Effect } from "effect";
import { HttpServerRequest, HttpServerResponse } from "effect/http";
import ScoreRoom from "./room.ts";

/** Any localhost origin, so the Vite apps can call a deployed or local worker. Prototype: no auth. */
const LOCAL_ORIGIN = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

export default class SyncWorker extends Worker<SyncWorker>()(
  "SyncWorker",
  { main: import.meta.url },
  Effect.gen(function* () {
    const rooms = yield* ScoreRoom;

    return {
      fetch: Effect.gen(function* () {
        const request = yield* HttpServerRequest.HttpServerRequest;
        const origin = request.headers["origin"];
        const cors = {
          ...(origin !== undefined &&
            LOCAL_ORIGIN.test(origin) && { "access-control-allow-origin": origin }),
          "access-control-allow-methods": "GET, POST, OPTIONS",
          "access-control-allow-headers": "content-type",
        };
        if (request.method === "OPTIONS") {
          return HttpServerResponse.empty({ status: 204, headers: cors });
        }

        const route = /^\/scores\/([^/]+)(\/ws|\/ops)?$/.exec(
          new URL(request.url, "http://worker").pathname,
        );
        if (!route?.[1]) {
          return HttpServerResponse.text("not found", { status: 404, headers: cors });
        }
        const room = rooms.getByName(decodeURIComponent(route[1]));
        const response = yield* room.fetch(request);
        // A 101 upgrade response must reach the client untouched.
        return route[2] === "/ws" ? response : HttpServerResponse.setHeaders(response, cors);
      }).pipe(Effect.orDie),
    };
  }),
) {}
