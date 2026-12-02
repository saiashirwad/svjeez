import { Command, Component } from "@effect/ui";
import { Html, HtmlSubscription } from "@effect/ui/html";
import { ToastProvider } from "@effect/ui-kit";
import { leadsheet } from "@svjeez/tab";
import { Effect, Layer, Option, Result, Schema } from "effect";
import { notice, TabPlayer } from "../app/TabPlayer.ts";
import { base, call, server } from "./api.ts";
import { Banner, Lead, Missing, Tail } from "./Bar.ts";
import { Changes } from "./Changes.ts";
import { untouchedSeed } from "./bootstrap.ts";
import { Library } from "./Library.ts";
import { LocalFiles, LocalScore } from "./LocalScore.ts";
import { makeScore, readScores, removeScore, BLANK, writeScores } from "./local.ts";
import { Entry, Me, ProductMessage, ProductModel, ScoreItem, Share, Token } from "./model.ts";
import { applyMutation, drain, enqueue, Mutation, requestOf, waiting } from "./queue.ts";
import { LibraryStore } from "./store.ts";
import { Doc, textOf } from "tab-sync/core";
import { initial } from "tab-sync/client";
import { ReplicaStore } from "tab-sync/replica";

/** One request to the Worker: `to` is "METHOD /path". Its answer comes back as `Replied` under `tag` and `key`. */
export const Call = Command.make(
  "Call",
  {
    args: {
      to: Schema.String,
      tag: Schema.String,
      key: Schema.optionalKey(Schema.String),
      body: Schema.optionalKey(Schema.Unknown),
    },
  },
  ({ to, tag, key, body }) =>
    Effect.map(
      call(to.slice(0, to.indexOf(" ")), to.slice(to.indexOf(" ") + 1), body),
      ({ status, data }) => ProductMessage.Replied({ tag, key: key ?? "", status, data }),
    ),
);

/**
 * Signs in to an account. A guest's untouched seeded score (see `untouchedSeed`) is noted first; once the sign-in
 * has worked, and the score has moved into the account, it is deleted rather than kept. `key` of the reply is its id
 * if it was deleted, or empty.
 */
export const SignIn = Command.make(
  "SignIn",
  { args: { email: Schema.String, password: Schema.String } },
  ({ email, password }) =>
    Effect.gen(function* () {
      const seed = yield* untouchedSeed;
      const { status, data } = yield* call("POST", "/auth/sign-in/email", { email, password });
      const signedIn = status >= 200 && status < 300;

      if (seed !== null && signedIn) {
        yield* call("DELETE", `/scores/${seed}`);
      }

      return ProductMessage.Replied({
        tag: "signedin",
        key: seed !== null && signedIn ? seed : "",
        status,
        data,
      });
    }),
);

/** Goes to an address, which loads the page again. */
export const Go = Command.make("Go", { args: { href: Schema.String } }, ({ href }) =>
  Effect.as(
    Effect.sync(() => location.assign(href)),
    Component.noop,
  ),
);

const Copy = Command.make("Copy", { args: { text: Schema.String } }, ({ text }) =>
  Effect.tryPromise(() => navigator.clipboard.writeText(text)).pipe(
    Effect.match({
      onSuccess: () => ProductMessage.CopyDone({ ok: true }),
      onFailure: () => ProductMessage.CopyDone({ ok: false }),
    }),
  ),
);

/** Saves the score's export as a file: a download link cannot carry the session. */
const Download = Command.make(
  "Download",
  { args: { id: Schema.String, name: Schema.String } },
  ({ id, name }) =>
    Effect.tryPromise(async () => {
      const response = await fetch(`${base()}/scores/${encodeURIComponent(id)}/export`, {
        credentials: "include",
      });

      if (!response.ok) {
        throw new Error(String(response.status));
      }
      const link = document.createElement("a");

      link.href = URL.createObjectURL(await response.blob());
      link.download = `${name}.txt`;
      link.click();
      URL.revokeObjectURL(link.href);
    }).pipe(
      Effect.match({
        onSuccess: () => ProductMessage.DownloadDone({ ok: true }),
        onFailure: () => ProductMessage.DownloadDone({ ok: false }),
      }),
    ),
);

/** Opens the file picker; the files come back as text, none if it was dismissed. */
const PickFiles = Command.make("PickFiles", { args: { accept: Schema.String } }, ({ accept }) =>
  Effect.callback<ProductMessage>((resume) => {
    const input = document.createElement("input");

    input.type = "file";
    input.accept = accept;
    input.multiple = true;
    input.onchange = () =>
      void Promise.all(
        [...(input.files ?? [])].map(async (file) => ({
          name: file.name,
          text: await file.text(),
        })),
      ).then((files) => resume(Effect.succeed(ProductMessage.GotFiles({ files }))));
    input.oncancel = () => resume(Effect.succeed(ProductMessage.GotFiles({ files: [] })));
    input.click();
  }),
);

/** What `main.ts` sends when files are dropped on the page. */
const Dropped = Schema.Struct({ name: Schema.String, text: Schema.String });

const Shares = Schema.Struct({ shares: Schema.Array(Share) });
const Tokens = Schema.Struct({ tokens: Schema.Array(Token) });
const Entries = Schema.Struct({ entries: Schema.Array(Entry) });
const Minted = Schema.Struct({ token: Schema.String });
const Version = Schema.Struct({ seq: Schema.Finite, doc: Doc });

const CachedMe = Schema.fromJsonString(Me);
const CachedScores = Schema.fromJsonString(Schema.Array(ScoreItem));

/**
 * The library, kept for offline use. With `mutation`: it is queued (and the cached list changes at once), then the
 * queue is sent in order, then the server's `me` and scores are fetched, with the changes still queued laid over them.
 * A server that does not answer leaves the cached ones. `cached` reads the cache and nothing else. `create` is a new
 * score under an id made here: its replica starts as the empty score the server's room starts as, so it opens (and
 * can be edited) at once, offline too. `go` is where to go once the queue has had its turn, if the server answers
 * soon; the library is not fetched first.
 */
export class SyncLibrary extends Command.Service<SyncLibrary>()("product/SyncLibrary", {
  args: {
    mutation: Schema.optionalKey(Mutation),
    create: Schema.optionalKey(Schema.String),
    cached: Schema.optionalKey(Schema.Boolean),
    go: Schema.optionalKey(Schema.String),
  },
  success: ProductMessage,
  mode: "queue",
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const store = yield* LibraryStore;
      const replicas = yield* ReplicaStore;
      const cachedMe = Effect.map(store.read("me"), (json) =>
        json === undefined ? null : Option.getOrNull(Schema.decodeOption(CachedMe)(json)),
      );
      const cachedScores = Effect.map(store.read("scores"), (json) =>
        json === undefined ? null : Option.getOrNull(Schema.decodeOption(CachedScores)(json)),
      );

      // With no server the library is the list in the store: changes are made at once, and nothing is queued.
      const onDevice = ({
        mutation,
        create,
        go,
      }: {
        mutation: Mutation | undefined;
        create: string | undefined;
        go: string | undefined;
      }) =>
        Effect.gen(function* () {
          let target = go;

          if (create !== undefined) {
            target = `/?score=${yield* makeScore(create, BLANK)}`;
          } else if (mutation?._tag === "Delete") {
            yield* removeScore(mutation.id);
          } else if (mutation !== undefined) {
            yield* writeScores(applyMutation(yield* readScores, mutation, Date.now()));
          }
          if (target !== undefined) {
            yield* Effect.sync(() => location.assign(target));
          }

          return ProductMessage.Loaded({ me: null, scores: yield* readScores, waiting: 0 });
        }).pipe(
          Effect.provideService(LibraryStore, store),
          Effect.provideService(ReplicaStore, replicas),
        );

      return ({ mutation, create, cached, go }) =>
        server() === undefined
          ? onDevice({ mutation, create, go })
          : Effect.gen(function* () {
              const id = crypto.randomUUID().replaceAll("-", "").slice(0, 12);
              const change: Mutation | undefined =
                create === undefined ? mutation : { _tag: "Create", id, title: create };

              if (change !== undefined) {
                yield* enqueue(change);
                yield* store.write(
                  "scores",
                  JSON.stringify(applyMutation((yield* cachedScores) ?? [], change, Date.now())),
                );
              }
              if (change?._tag === "Create") {
                // The room's first doc, so the new score opens and takes edits before the server has it.
                yield* replicas.save(change.id, {
                  client: crypto.randomUUID(),
                  state: {
                    ...initial(),
                    seq: 0,
                    confirmed: { measures: ["q r |"], tuning: ["E", "B", "G", "D", "A", "E"] },
                  },
                });
              }
              const target =
                go ??
                (change?._tag === "Create" && create !== undefined
                  ? `/?score=${change.id}`
                  : undefined);

              if (cached !== true) {
                const sending = drain((next) => {
                  const { method, path, body } = requestOf(next);

                  return call(method, path, body);
                });

                yield* target === undefined ? sending : Effect.timeoutOption(sending, "3 seconds");
              }
              const left = (yield* waiting).map(({ mutation: queued }) => queued);
              const offline = target !== undefined || cached === true;
              const [me, list] = offline
                ? [undefined, undefined]
                : yield* Effect.all([call("GET", "/me"), call("GET", "/scores")], {
                    concurrency: 2,
                  });
              const fresh = Option.filter(
                Schema.decodeUnknownOption(Me)(me?.data),
                () => me?.status === 200,
              );
              const listed = Option.filter(
                Schema.decodeUnknownOption(Schema.Struct({ scores: Schema.Array(ScoreItem) }))(
                  list?.data,
                ),
                () => list?.status === 200,
              );
              const scores = Option.match(listed, {
                onSome: ({ scores: all }) =>
                  left.reduce((now, queued) => applyMutation(now, queued, Date.now()), all),
                onNone: () => undefined,
              });

              if (Option.isSome(fresh)) {
                yield* store.write("me", JSON.stringify(fresh.value));
              }
              if (scores !== undefined) {
                yield* store.write("scores", JSON.stringify(scores));
              }
              if (target !== undefined) {
                yield* Effect.sync(() => location.assign(target));
              }

              return ProductMessage.Loaded({
                me: Option.getOrNull(fresh) ?? (yield* cachedMe),
                scores: scores ?? (yield* cachedScores),
                waiting: left.length,
              });
            }).pipe(Effect.provideService(LibraryStore, store));
    }),
  );
}

/** The commands that keep the library offline: provide with what they need. */
export const LibraryLive = SyncLibrary.layer.pipe(
  Layer.provide(Layer.mergeAll(LibraryStore.layer, ReplicaStore.layer)),
);

/** The library with `mutation` made on it, before the server has heard of it. */
const change = (model: ProductModel, mutation: Mutation) =>
  model.scores && applyMutation(model.scores, mutation, Date.now());

const fromUrl = (): ProductModel => {
  const query = new URLSearchParams(location.search);
  const scoreId = query.get("score");
  const local = server() === undefined;

  return {
    scoreId: scoreId === "" ? null : scoreId,
    local,
    badLink: query.get("link") === "bad",
    me: null,
    scores: null,
    waiting: 0,
    // With no score in the address the library is the first thing there is.
    drawer: scoreId === null || scoreId === "",
    query: "",
    rename: null,
    deleting: null,
    tagging: null,
    changes: null,
    panel: null,
    mode: "menu",
    email: "",
    password: "",
    problem: null,
    busy: false,
    tokens: [],
    minted: null,
    shares: [],
    entries: [],
    preview: null,
  };
};

const ProductDef = Html.component({
  name: "Product",
  model: ProductModel,
  message: ProductMessage,
});

/**
 * The page around the player: the session, the library, sharing, history and export. It wraps the player, tells it
 * when the score is view-only or a past version is on show, and puts its controls in the bar's two slots.
 */
export const Product = ProductDef.make({
  init: ($) => {
    const model = fromUrl();

    return model.local
      ? $.set(model).run(SyncLibrary.make({}))
      : $.set(model)
          .run(SyncLibrary.make({ cached: true }))
          .run(SyncLibrary.make({}));
  },
  update: ($, message) => {
    const { model } = $;
    const current = model.scores?.find((score) => score.id === model.scoreId);
    const toast = (title: string, error = false) => $.send(ToastProvider, notice(title, error));
    // The score's edits: from the Worker's log, or this device's.
    const entries =
      model.scoreId === null
        ? undefined
        : model.local
          ? LocalScore.make({ what: "history", id: model.scoreId })
          : Call.make({ to: `GET /scores/${model.scoreId}/history`, tag: "history" });

    return ProductMessage.match(message, {
      Replied: ({ tag, key, status, data }) => {
        const ok = status >= 200 && status < 300;
        const said =
          typeof data === "object" &&
          data !== null &&
          "error" in data &&
          typeof data.error === "string"
            ? data.error
            : `That did not work (${status === 0 ? "offline" : status})`;

        if (!ok) {
          // The sign-in forms say it themselves.
          return tag === "upgraded" || tag === "signedin"
            ? $.evolve({ busy: false, problem: said })
            : toast(said, true);
        }
        switch (tag) {
          case "upgraded":
            return $.evolve({ busy: false, mode: "menu", panel: null, password: "" })
              .run(SyncLibrary.make({}))
              .send(ToastProvider, notice("Saved. Your scores are now on your account"));
          case "signedin":
            // The score in the address may be the one that was discarded.
            return $.run(Go.make({ href: key === "" ? location.href : "/" }));
          case "signedout":
            return $.run(Go.make({ href: "/" }));
          case "tokens":
            return Option.match(Schema.decodeUnknownOption(Tokens)(data), {
              onSome: ({ tokens }) => $.evolve({ tokens }),
              onNone: () => $,
            });
          case "minted":
            return Option.match(Schema.decodeUnknownOption(Minted)(data), {
              onSome: ({ token }) =>
                $.evolve({ minted: token }).run(Call.make({ to: "GET /me/tokens", tag: "tokens" })),
              onNone: () => $,
            });
          case "shares":
            return Option.match(Schema.decodeUnknownOption(Shares)(data), {
              onSome: ({ shares }) => $.evolve({ shares }),
              onNone: () => $,
            });
          case "shared":
            return $.run(
              Call.make({ to: `GET /scores/${model.scoreId}/shares`, tag: "shares" }),
            ).send(ToastProvider, notice("Link made: copy it from the list"));
          case "history":
            return Option.match(Schema.decodeUnknownOption(Entries)(data), {
              onSome: ({ entries }) => $.evolve({ entries }),
              onNone: () => $,
            });
          case "version":
            return Option.match(Schema.decodeUnknownOption(Version)(data), {
              onSome: ({ seq, doc }) =>
                $.evolve({ preview: { seq, score: textOf(doc), tuning: doc.tuning.join(" ") } }),
              onNone: () => $,
            });
          case "restored":
            return (
              entries === undefined
                ? $.evolve({ preview: null })
                : $.evolve({ preview: null }).run(entries)
            ).send(ToastProvider, notice(`Restored version ${key}`));
          default:
            return $;
        }
      },
      Loaded: ({ me, scores, waiting: left }) =>
        $.evolve({ me: me ?? model.me, scores: scores ?? model.scores, waiting: left }),
      CameOnline: () => $.run(SyncLibrary.make({})),
      ToggledDrawer: () =>
        model.drawer
          ? $.evolve({ drawer: false, badLink: false, rename: null, deleting: null, tagging: null })
          : $.evolve({ drawer: true, badLink: false, panel: null }).run(SyncLibrary.make({})),
      TypedQuery: ({ text }) => $.evolve({ query: text }),
      ClickedNewScore: () => $.run(SyncLibrary.make({ create: "Untitled" })),
      OpenedChanges: () =>
        $.evolve({ changes: { title: "", text: "", perLine: "4", problem: null }, panel: null }),
      TypedChanges: ({ field, text }) =>
        model.changes
          ? $.evolve({ changes: { ...model.changes, [field]: text, problem: null } })
          : $,
      CancelledChanges: () => $.evolve({ changes: null }),
      SubmittedChanges: () => {
        const { changes } = model;

        if (changes === null) {
          return $;
        }
        const read = Result.try({ try: () => leadsheet(changes.text), catch: (cause) => cause });

        return Result.isFailure(read)
          ? $.evolve({
              changes: {
                ...changes,
                problem: read.failure instanceof Error ? read.failure.message : "Not a lead sheet",
              },
            })
          : $.evolve({ changes: null }).run(
              LocalFiles.make({
                what: "changes",
                files: [{ name: changes.title.trim() || "Changes", text: changes.text }],
              }),
            );
      },
      ReceivedChanges: ({ title, text }) =>
        $.run(LocalFiles.make({ what: "changes", files: [{ name: title || "Changes", text }] })),
      ClickedScore: ({ id }) =>
        id === model.scoreId
          ? $.evolve({ drawer: false })
          : $.run(Go.make({ href: `/?score=${encodeURIComponent(id)}` })),
      StartedRename: ({ id, title }) => $.evolve({ rename: { id, title }, deleting: null }),
      TypedRename: ({ text }) =>
        model.rename ? $.evolve({ rename: { ...model.rename, title: text } }) : $,
      CommittedRename: () => {
        const { rename } = model;

        if (rename === null) {
          return $;
        }
        const title = rename.title.trim();

        return title === "" || title === current?.title
          ? $.evolve({ rename: null })
          : $.evolve({
              rename: null,
              scores: change(model, { _tag: "Patch", id: rename.id, title }),
            }).run(SyncLibrary.make({ mutation: { _tag: "Patch", id: rename.id, title } }));
      },
      CancelledRename: () => $.evolve({ rename: null }),
      AskedDelete: ({ id }) => $.evolve({ deleting: id, rename: null }),
      ConfirmedDelete: () =>
        model.deleting === null
          ? $
          : $.evolve({
              deleting: null,
              scores: change(model, { _tag: "Delete", id: model.deleting }),
            }).run(
              SyncLibrary.make({
                mutation: { _tag: "Delete", id: model.deleting },
                ...(model.deleting === model.scoreId && { go: "/" }),
              }),
            ),
      CancelledDelete: () => $.evolve({ deleting: null }),
      StartedTag: ({ id }) => $.evolve({ tagging: { id, text: "" } }),
      TypedTag: ({ text }) =>
        model.tagging ? $.evolve({ tagging: { ...model.tagging, text } }) : $,
      CommittedTag: () => {
        const { tagging } = model;
        const score = tagging && model.scores?.find((item) => item.id === tagging.id);
        const tag = tagging?.text.trim().toLowerCase() ?? "";

        return tagging && score && tag !== "" && !score.tags.includes(tag)
          ? $.evolve({
              tagging: null,
              scores: change(model, { _tag: "Patch", id: tagging.id, tags: [...score.tags, tag] }),
            }).run(
              SyncLibrary.make({
                mutation: { _tag: "Patch", id: tagging.id, tags: [...score.tags, tag] },
              }),
            )
          : $.evolve({ tagging: null });
      },
      CancelledTag: () => $.evolve({ tagging: null }),
      ClickedRemoveTag: ({ id, tag }) => {
        const score = model.scores?.find((item) => item.id === id);

        const tags = score?.tags.filter((other) => other !== tag) ?? [];

        return score
          ? $.evolve({ scores: change(model, { _tag: "Patch", id, tags }) }).run(
              SyncLibrary.make({ mutation: { _tag: "Patch", id, tags } }),
            )
          : $;
      },
      TogglePanel: ({ panel }) => {
        if (model.panel === panel) {
          return $.evolve({ panel: null });
        }
        const opened = $.evolve({
          panel,
          drawer: false,
          mode: "menu",
          problem: null,
          minted: null,
          email: "",
          password: "",
        });

        return panel === "share" && model.scoreId !== null
          ? opened.run(Call.make({ to: `GET /scores/${model.scoreId}/shares`, tag: "shares" }))
          : panel === "history" && entries !== undefined
            ? opened.run(entries)
            : opened;
      },
      OpenedHistory: () =>
        entries === undefined ? $ : $.evolve({ panel: "history", drawer: false }).run(entries),
      ClosedPanel: () => $.evolve({ panel: null }),
      ChoseMode: ({ mode }) =>
        mode === "tokens"
          ? $.evolve({ mode, problem: null, minted: null }).run(
              Call.make({ to: "GET /me/tokens", tag: "tokens" }),
            )
          : $.evolve({ mode, problem: null }),
      TypedEmail: ({ text }) => $.evolve({ email: text }),
      TypedPassword: ({ text }) => $.evolve({ password: text }),
      SubmittedAuth: () => {
        const { email, password } = model;

        if (model.busy) {
          return $;
        }
        if (!email.includes("@") || password.length < 8) {
          return $.evolve({ problem: "Enter an email and a password of 8 or more characters." });
        }

        return $.evolve({ busy: true, problem: null }).run(
          model.mode === "upgrade"
            ? Call.make({ to: "POST /me/upgrade", tag: "upgraded", body: { email, password } })
            : SignIn.make({ email, password }),
        );
      },
      ClickedSignOut: () =>
        $.run(Call.make({ to: "POST /auth/sign-out", tag: "signedout", body: {} })),
      ClickedMint: () =>
        $.run(Call.make({ to: "POST /me/tokens", tag: "minted", body: { name: "agent" } })),
      ClickedRevokeToken: ({ id }) =>
        $.run(Call.make({ to: `DELETE /me/tokens/${id}`, tag: "revokedToken" })).run(
          Call.make({ to: "GET /me/tokens", tag: "tokens" }),
        ),
      ClickedCreateShare: ({ role }) =>
        model.scoreId === null
          ? $
          : $.run(
              Call.make({
                to: `POST /scores/${model.scoreId}/shares`,
                tag: "shared",
                body: { role },
              }),
            ),
      ClickedRevokeShare: ({ token }) =>
        $.evolve({ shares: model.shares.filter((share) => share.token !== token) }).run(
          Call.make({ to: `DELETE /scores/${model.scoreId}/shares/${token}`, tag: "revokedShare" }),
        ),
      ClickedCopy: ({ text }) => $.run(Copy.make({ text })),
      ClickedVersion: ({ seq }) =>
        model.scoreId !== null && model.local
          ? $.run(LocalScore.make({ what: "version", id: model.scoreId, seq }))
          : $.run(Call.make({ to: `GET /scores/${model.scoreId}/at/${seq}`, tag: "version" })),
      ClickedRestore: () =>
        model.preview === null
          ? $
          : model.scoreId !== null && model.local
            ? $.run(LocalScore.make({ what: "restore", id: model.scoreId, seq: model.preview.seq }))
            : $.run(
                Call.make({
                  to: `POST /scores/${model.scoreId}/restore`,
                  tag: "restored",
                  key: String(model.preview.seq),
                  body: { seq: model.preview.seq },
                }),
              ),
      ClickedBackToLatest: () => $.evolve({ preview: null }),
      ClickedDownload: () =>
        model.scoreId === null
          ? $
          : $.evolve({ panel: null }).run(
              model.local
                ? LocalFiles.make({ what: "download", id: model.scoreId })
                : Download.make({ id: model.scoreId, name: current?.title || "score" }),
            ),
      ClickedExportAll: () => $.evolve({ panel: null }).run(LocalFiles.make({ what: "backup" })),
      ClickedImport: ({ accept }) => $.evolve({ panel: null }).run(PickFiles.make({ accept })),
      GotFiles: ({ files }) =>
        files.length === 0
          ? $
          : $.evolve({ panel: null }).run(LocalFiles.make({ what: "import", files })),
      ImportDone: ({ ok, message, open }) =>
        ok && open !== null
          ? $.run(Go.make({ href: `/?score=${encodeURIComponent(open)}` }))
          : toast(message, !ok),
      PressedEscape: () =>
        model.changes !== null
          ? $.evolve({ changes: null })
          : model.panel !== null
            ? $.evolve({ panel: null })
            : model.rename !== null || model.tagging !== null || model.deleting !== null
              ? $.evolve({ rename: null, tagging: null, deleting: null })
              : model.drawer && model.scoreId !== null
                ? $.evolve({ drawer: false })
                : $,
      CopyDone: ({ ok }) => (ok ? toast("Copied") : toast("Could not copy", true)),
      DownloadDone: ({ ok }) => (ok ? $ : toast("Could not download", true)),
    });
  },
  subscriptions: ({ model }) => [
    !model.local &&
      HtmlSubscription.onCustomEvent("tab-player:online", () => ProductMessage.CameOnline()),
    model.local &&
      HtmlSubscription.onCustomEvent("tab-player:new-from-changes", ({ detail }) =>
        Option.match(
          Schema.decodeUnknownOption(Schema.Struct({ title: Schema.String, text: Schema.String }))(
            detail,
          ),
          {
            onSome: ({ title, text }) => ProductMessage.ReceivedChanges({ title, text }),
            onNone: () => undefined,
          },
        ),
      ),
    model.local &&
      HtmlSubscription.onCustomEvent("tab-player:dropped", ({ detail }) =>
        Option.match(Schema.decodeUnknownOption(Schema.Array(Dropped))(detail), {
          onSome: (files) => ProductMessage.GotFiles({ files }),
          onNone: () => undefined,
        }),
      ),
    HtmlSubscription.onDocument(
      "keydown",
      ({ key, shift, meta, ctrl }) =>
        (meta || ctrl) && !shift && key.toLowerCase() === "o"
          ? ProductMessage.ToggledDrawer()
          : (meta || ctrl) && shift && key.toLowerCase() === "h"
            ? ProductMessage.OpenedHistory()
            : key === "Escape"
              ? ProductMessage.PressedEscape()
              : undefined,
      { preventDefault: true },
    ),
  ],
  view: (h, model) => {
    const role = model.scores?.find((score) => score.id === model.scoreId)?.role;

    return h.div.class("product").children(
      TabPlayer(h, {
        props: { readOnly: role === "viewer", scoreId: model.scoreId, preview: model.preview },
        slots: {
          lead: Lead(h, model),
          tail: Tail(h, model, role),
        },
      }),
      Library(h, model),
      Changes(h, model),
      Banner(h, model, role),
      !model.drawer && Missing(h, model),
      model.badLink &&
        !model.drawer &&
        h.div
          .class("missing")
          .attrs({ role: "alert" })
          .children(
            h.div
              .class("panel")
              .children(
                h.b.children("That share link is not valid"),
                h.button
                  .class("btn", "primary")
                  .attrs({ type: "button" })
                  .on("click", ProductMessage.ToggledDrawer())
                  .children("Open the library"),
              ),
          ),
    );
  },
});
