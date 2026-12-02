import { D1, Worker } from "@alchemy.run/cloudflare";
import { Config, Effect, Redacted, Schema } from "effect";
import { Headers as HttpHeaders, HttpServerRequest, HttpServerResponse } from "effect/http";
import { ShareRole, verdict } from "./access.ts";
import { hashPassword, hashToken, makeAuth, newToken } from "./auth.ts";
import type { Auth } from "./auth.ts";
import { makeLibrary, transfer, viewOf } from "./library.ts";
import ScoreRoom from "./room.ts";

/** Any localhost origin, so the Vite apps can call a deployed or local worker. */
const LOCAL_ORIGIN = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

/** The Host header of a worker run by `alchemy dev`. */
const LOCAL_HOST = /^(localhost|127\.0\.0\.1)(:\d+)?$/;

const Title = Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(200));
const NewScore = Schema.Struct({ title: Schema.optional(Title) });
const Tags = Schema.Array(Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(40))).check(
  Schema.isMaxLength(20),
);
const ScorePatch = Schema.Struct({ title: Schema.optional(Title), tags: Schema.optional(Tags) });
/** The body of `PUT /scores/:id`: a score under an id the client made, as when it was created offline. */
const PutScore = Schema.Struct({ title: Schema.optional(Title), tags: Schema.optional(Tags) });
/** The ids `create` makes are 12 hex digits; a client may make its own up to 32. */
const ClientId = /^[0-9a-f]{12,32}$/;
const NewShare = Schema.Struct({ role: ShareRole });
const NewToken = Schema.Struct({ name: Schema.optional(Title) });
const Upgrade = Schema.Struct({
  email: Schema.String.check(Schema.isPattern(/^[^@\s]+@[^@\s]+\.[^@\s]+$/)),
  password: Schema.String.check(Schema.isMinLength(8), Schema.isMaxLength(128)),
  name: Schema.optional(Title),
});

export default class SyncWorker extends Worker<SyncWorker>()(
  "SyncWorker",
  { main: import.meta.url },
  Effect.gen(function* () {
    const rooms = yield* ScoreRoom;
    const library = yield* makeLibrary();
    const secret = Redacted.value(yield* Config.Redacted("TAB_SYNC_AUTH_SECRET"));
    /** One Better Auth per origin the worker is reached on: it builds its URLs from it. */
    const auths = new Map<string, Auth>();

    return {
      fetch: Effect.gen(function* () {
        const request = yield* HttpServerRequest.HttpServerRequest;
        const origin = request.headers["origin"];
        const known = origin !== undefined && LOCAL_ORIGIN.test(origin);
        const cors = {
          ...(known && {
            "access-control-allow-origin": origin,
            "access-control-allow-credentials": "true",
            vary: "origin",
          }),
          "access-control-allow-methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
          "access-control-allow-headers": "content-type, authorization",
        };
        if (request.method === "OPTIONS") {
          return HttpServerResponse.empty({ status: 204, headers: cors });
        }

        const url = new URL(request.url, "http://worker");
        const host = request.headers["host"] ?? "";
        const local = LOCAL_HOST.test(host);
        const d1 = yield* library.raw;
        const baseURL = `${local ? "http" : "https"}://${host}`;
        const auth =
          auths.get(baseURL) ??
          makeAuth(d1, {
            secret,
            baseURL,
            local,
            onLinkAccount: ({ anonymous, account }) =>
              transfer(d1, anonymous, account).then(() => undefined),
          });
        auths.set(baseURL, auth);

        const route = Effect.gen(function* () {
          const missing = HttpServerResponse.jsonUnsafe({ error: "not found" }, { status: 404 });
          const send = request.method;

          if (url.pathname.startsWith("/auth/")) {
            const web = yield* HttpServerRequest.toWeb(request);
            return HttpServerResponse.fromWeb(yield* Effect.promise(() => auth.handler(web)));
          }

          // Who is calling: a personal access token (agents), or the session cookie (the page).
          const bearer = /^Bearer\s+(tab_[0-9a-f]+)$/i.exec(
            request.headers["authorization"] ?? "",
          )?.[1];
          const fromToken = bearer
            ? yield* library.userOfToken(yield* Effect.promise(() => hashToken(bearer)))
            : undefined;
          const session = bearer
            ? null
            : yield* Effect.promise(() =>
                auth.api.getSession({ headers: new Headers(request.headers) }),
              );
          const user = fromToken ?? session?.user.id;

          // A share link works for a visitor with no account: they get a guest one on the spot.
          const link = send === "GET" ? /^\/share\/([0-9a-f]+)$/.exec(url.pathname) : null;
          if (link?.[1]) {
            const guest =
              user === undefined
                ? yield* Effect.promise(() =>
                    auth.api.signInAnonymous({
                      headers: new Headers(request.headers),
                      returnHeaders: true,
                    }),
                  )
                : undefined;
            const visitor = user ?? guest?.response?.user.id;
            const score = visitor ? yield* library.accept(link[1], visitor) : undefined;
            if (!score) {
              return missing;
            }
            const response = HttpServerResponse.jsonUnsafe(score);
            return guest
              ? HttpServerResponse.setHeaders(response, Object.fromEntries(guest.headers.entries()))
              : response;
          }

          if (user === undefined) {
            return HttpServerResponse.jsonUnsafe(
              { error: "sign in: POST /auth/sign-in/anonymous, or send a bearer token" },
              { status: 401 },
            );
          }

          if (url.pathname === "/me" && send === "GET") {
            const me = yield* library.userById(user);
            return me
              ? HttpServerResponse.jsonUnsafe({
                  id: me.id,
                  name: me.name,
                  email: me.isAnonymous ? null : me.email,
                  anonymous: me.isAnonymous === 1,
                  via: fromToken ? "token" : "session",
                })
              : missing;
          }

          // Upgrade in place: the guest keeps their id, session and library, and gains an email and a password.
          if (url.pathname === "/me/upgrade" && send === "POST") {
            const me = yield* library.userById(user);
            const asked = yield* HttpServerRequest.schemaBodyJson(Upgrade).pipe(Effect.option);
            if (asked._tag === "None") {
              return HttpServerResponse.jsonUnsafe(
                { error: 'send {"email", "password" (8+), "name"?}' },
                { status: 400 },
              );
            }
            if (me?.isAnonymous !== 1) {
              return HttpServerResponse.jsonUnsafe(
                { error: "this account already has an email" },
                { status: 409 },
              );
            }
            const email = asked.value.email.toLowerCase();
            const context = yield* Effect.promise(() => auth.$context);
            if (yield* Effect.promise(() => context.internalAdapter.findUserByEmail(email))) {
              return HttpServerResponse.jsonUnsafe(
                {
                  error:
                    "that email has an account: sign in to it, and this guest's scores move over",
                },
                { status: 409 },
              );
            }
            const password = yield* Effect.promise(() => hashPassword(asked.value.password));
            yield* Effect.promise(async () => {
              await context.internalAdapter.updateUser(user, {
                email,
                name: asked.value.name ?? email.slice(0, email.indexOf("@")),
                isAnonymous: false,
              });
              await context.internalAdapter.linkAccount({
                userId: user,
                providerId: "credential",
                accountId: user,
                password,
              });
            });
            return HttpServerResponse.jsonUnsafe({ id: user, email, anonymous: false });
          }

          if (url.pathname === "/me/tokens") {
            if (send === "GET") {
              return HttpServerResponse.jsonUnsafe({ tokens: yield* library.tokens(user) });
            }
            // A token cannot mint more tokens: only a signed-in session can.
            if (send === "POST" && fromToken !== undefined) {
              return HttpServerResponse.jsonUnsafe(
                { error: "sign in to mint tokens; a token cannot" },
                { status: 403 },
              );
            }
            if (send === "POST") {
              const asked = yield* HttpServerRequest.schemaBodyJson(NewToken).pipe(Effect.option);
              const token = newToken();
              const minted = yield* library.mintToken(
                user,
                (asked._tag === "Some" && asked.value.name) || "agent",
                yield* Effect.promise(() => hashToken(token)),
              );
              return HttpServerResponse.jsonUnsafe({ ...minted, token }, { status: 201 });
            }
          }
          const revoke = send === "DELETE" ? /^\/me\/tokens\/([^/]+)$/.exec(url.pathname) : null;
          if (revoke?.[1]) {
            return (yield* library.revokeToken(user, decodeURIComponent(revoke[1])))
              ? HttpServerResponse.jsonUnsafe({ revoked: true })
              : missing;
          }

          if (url.pathname === "/scores" && send === "GET") {
            return HttpServerResponse.jsonUnsafe({ scores: yield* library.list(user) });
          }
          if (url.pathname === "/scores" && send === "POST") {
            const asked = yield* HttpServerRequest.schemaBodyJson(NewScore).pipe(Effect.option);
            if (asked._tag === "None") {
              return HttpServerResponse.jsonUnsafe(
                { error: 'send {"title"?: string}' },
                { status: 400 },
              );
            }
            const score = yield* library.create(user, asked.value.title ?? "Untitled score");
            // Touching the object makes it exist, with its empty score and its id.
            yield* rooms
              .getByName(score.id)
              .fetch(
                HttpServerRequest.fromWeb(new Request(`http://worker/scores/${score.id}/init`)),
              );
            return HttpServerResponse.jsonUnsafe(score, { status: 201 });
          }

          // Create-if-absent under a client's id: replaying it after a lost answer, or twice, changes nothing.
          const put = send === "PUT" ? /^\/scores\/([^/]+)$/.exec(url.pathname) : null;
          if (put?.[1]) {
            const wanted = decodeURIComponent(put[1]);
            const asked = yield* HttpServerRequest.schemaBodyJson(PutScore).pipe(Effect.option);
            if (asked._tag === "None" || !ClientId.test(wanted)) {
              return HttpServerResponse.jsonUnsafe(
                {
                  error:
                    'PUT /scores/<12 to 32 hex digits> with {"title"?: string, "tags"?: string[]}',
                },
                { status: 400 },
              );
            }
            const claimed = yield* library.claim(
              user,
              wanted,
              asked.value.title ?? "Untitled score",
              asked.value.tags ?? [],
            );
            if (claimed === undefined) {
              return HttpServerResponse.jsonUnsafe({ error: "that id is taken" }, { status: 409 });
            }
            yield* rooms
              .getByName(wanted)
              .fetch(HttpServerRequest.fromWeb(new Request(`http://worker/scores/${wanted}/init`)));
            return HttpServerResponse.jsonUnsafe(claimed.score, {
              status: claimed.created ? 201 : 200,
            });
          }

          const scoreRoute = /^\/scores\/([^/]+)(\/.*)?$/.exec(url.pathname);
          if (!scoreRoute?.[1]) {
            return missing;
          }
          const id = decodeURIComponent(scoreRoute[1]);
          const path = scoreRoute[2] ?? "";
          const found = yield* library.find(id, user);
          const access = found?.access;
          // Evicting a room is for tests: only a local worker takes it.
          if (path === "/evict" && !local) {
            return missing;
          }
          const decided = verdict(access, send);
          if (decided === "missing" || found === undefined || access === undefined) {
            return missing;
          }
          if (decided === "forbidden") {
            return HttpServerResponse.jsonUnsafe(
              { error: "this score is shared with you as a viewer" },
              { status: 403 },
            );
          }

          // The library's own routes on a score. Only the owner changes what the library says about it.
          const ownerOnly = HttpServerResponse.jsonUnsafe(
            { error: "only the owner can do that" },
            { status: 403 },
          );
          if (path === "" && send === "PATCH") {
            const asked = yield* HttpServerRequest.schemaBodyJson(ScorePatch).pipe(Effect.option);
            if (asked._tag === "None") {
              return HttpServerResponse.jsonUnsafe(
                { error: 'send {"title"?: string, "tags"?: string[]}' },
                { status: 400 },
              );
            }
            if (access !== "owner") {
              return ownerOnly;
            }
            yield* library.update(id, asked.value);
            const next = yield* library.find(id, user);
            return HttpServerResponse.jsonUnsafe(next ? viewOf(next.score, access) : null);
          }
          if (path === "" && send === "DELETE") {
            if (access !== "owner") {
              return ownerOnly;
            }
            yield* rooms.getByName(id).fetch(
              request.modify({
                url: `/scores/${id}/wipe`,
                headers: HttpHeaders.fromInput({
                  ...request.headers,
                  "x-tab-user": user,
                  "x-tab-role": access,
                }),
              }),
            );
            yield* library.remove(id);
            return HttpServerResponse.jsonUnsafe({ deleted: id });
          }
          if (path === "/shares") {
            if (access !== "owner") {
              return ownerOnly;
            }
            if (send === "GET") {
              return HttpServerResponse.jsonUnsafe({ shares: yield* library.shares(id) });
            }
            if (send === "POST") {
              const asked = yield* HttpServerRequest.schemaBodyJson(NewShare).pipe(Effect.option);
              if (asked._tag === "None") {
                return HttpServerResponse.jsonUnsafe(
                  { error: 'send {"role": "viewer" | "editor"}' },
                  { status: 400 },
                );
              }
              const token = yield* library.share(id, asked.value.role);
              return HttpServerResponse.jsonUnsafe(
                { token, role: asked.value.role, url: `${baseURL}/share/${token}` },
                { status: 201 },
              );
            }
          }
          const unshare = send === "DELETE" ? /^\/shares\/([0-9a-f]+)$/.exec(path) : null;
          if (unshare?.[1]) {
            if (access !== "owner") {
              return ownerOnly;
            }
            return (yield* library.unshare(id, unshare[1]))
              ? HttpServerResponse.jsonUnsafe({ revoked: true })
              : missing;
          }

          // The room trusts the headers below, so the ones a client sent are dropped.
          const forwarded = request.modify({
            headers: HttpHeaders.fromInput({
              ...Object.fromEntries(
                Object.entries(request.headers).filter(([name]) => !name.startsWith("x-tab-")),
              ),
              "x-tab-user": user,
              "x-tab-role": access,
            }),
          });
          if (path === "/ws") {
            const room = rooms.getByName(id);
            if (request.headers["upgrade"] === "websocket" && origin !== undefined && !known) {
              return HttpServerResponse.jsonUnsafe(
                { error: "origin not allowed" },
                { status: 403 },
              );
            }
            return yield* room.fetch(forwarded);
          }
          const response = yield* rooms.getByName(id).fetch(forwarded);
          if (send === "POST" && response.status < 300) {
            yield* library.touch(id);
          }
          return response;
        });

        // Cookies prove who you are, so a page on an unknown origin may not act with them. Bearer tokens carry no ambient authority.
        if (
          origin !== undefined &&
          !known &&
          request.method !== "GET" &&
          !request.headers["authorization"]
        ) {
          return HttpServerResponse.jsonUnsafe(
            { error: "origin not allowed" },
            { status: 403, headers: cors },
          );
        }
        const response = yield* route;
        // A 101 upgrade response must reach the client untouched.
        return url.pathname.endsWith("/ws")
          ? response
          : HttpServerResponse.setHeaders(response, cors);
      }).pipe(Effect.orDie),
    };
  }).pipe(Effect.provide(D1.QueryDatabaseBinding)),
) {}
