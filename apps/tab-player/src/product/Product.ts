import { Command, Component } from "@effect/ui";
import { Html, HtmlSubscription } from "@effect/ui/html";
import { ToastProvider } from "@effect/ui-kit";
import { Effect, Option, Schema } from "effect";
import { notice, TabPlayer } from "../app/TabPlayer.ts";
import { base, call } from "./api.ts";
import { Banner, Lead, Missing, Tail } from "./Bar.ts";
import { untouchedSeed } from "./bootstrap.ts";
import { Library } from "./Library.ts";
import { Entry, Me, ProductMessage, ProductModel, ScoreItem, Share, Token } from "./model.ts";
import { Doc, textOf } from "tab-sync/core";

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
      const response = await fetch(`${base}/scores/${encodeURIComponent(id)}/export`, {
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

const Scores = Schema.Struct({ scores: Schema.Array(ScoreItem) });
const Shares = Schema.Struct({ shares: Schema.Array(Share) });
const Tokens = Schema.Struct({ tokens: Schema.Array(Token) });
const Entries = Schema.Struct({ entries: Schema.Array(Entry) });
const Minted = Schema.Struct({ token: Schema.String });
const Made = Schema.Struct({ id: Schema.String });
const Version = Schema.Struct({ seq: Schema.Finite, doc: Doc });

const fromUrl = (): ProductModel => {
  const query = new URLSearchParams(location.search);
  const scoreId = query.get("score");
  const local = query.has("local");

  return {
    scoreId: scoreId === "" ? null : scoreId,
    local,
    badLink: query.get("link") === "bad",
    me: null,
    scores: null,
    // With no score in the address the library is the first thing there is.
    drawer: !local && (scoreId === null || scoreId === ""),
    query: "",
    rename: null,
    deleting: null,
    tagging: null,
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
      ? $.set(model)
      : $.set(model)
          .run(Call.make({ to: "GET /me", tag: "me" }))
          .run(Call.make({ to: "GET /scores", tag: "scores" }));
  },
  update: ($, message) => {
    const { model } = $;
    const current = model.scores?.find((score) => score.id === model.scoreId);
    const toast = (title: string, error = false) => $.send(ToastProvider, notice(title, error));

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

        if (!ok && tag !== "me" && tag !== "scores") {
          // The sign-in forms say it themselves.
          return tag === "upgraded" || tag === "signedin"
            ? $.evolve({ busy: false, problem: said })
            : toast(said, true);
        }
        switch (tag) {
          case "me":
            return Option.match(Schema.decodeUnknownOption(Me)(data), {
              onSome: (me) => $.evolve({ me }),
              onNone: () => $,
            });
          case "scores":
            return Option.match(Schema.decodeUnknownOption(Scores)(data), {
              onSome: ({ scores }) => $.evolve({ scores }),
              onNone: () => $.evolve({ scores: model.scores ?? [] }),
            });
          case "created":
            return Option.match(Schema.decodeUnknownOption(Made)(data), {
              onSome: ({ id }) => $.run(Go.make({ href: `/?score=${encodeURIComponent(id)}` })),
              onNone: () => $,
            });
          case "patched":
            return $.run(Call.make({ to: "GET /scores", tag: "scores" }));
          case "deleted":
            return key === model.scoreId
              ? $.run(Go.make({ href: "/" }))
              : $.run(Call.make({ to: "GET /scores", tag: "scores" }));
          case "upgraded":
            return $.evolve({ busy: false, mode: "menu", panel: null, password: "" })
              .run(Call.make({ to: "GET /me", tag: "me" }))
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
            return $.evolve({ preview: null })
              .run(Call.make({ to: `GET /scores/${model.scoreId}/history`, tag: "history" }))
              .send(ToastProvider, notice(`Restored version ${key}`));
          default:
            return $;
        }
      },
      ToggledDrawer: () =>
        model.drawer
          ? $.evolve({ drawer: false, badLink: false, rename: null, deleting: null, tagging: null })
          : $.evolve({ drawer: true, badLink: false, panel: null }).run(
              Call.make({ to: "GET /scores", tag: "scores" }),
            ),
      TypedQuery: ({ text }) => $.evolve({ query: text }),
      ClickedNewScore: () =>
        $.run(Call.make({ to: "POST /scores", tag: "created", body: { title: "Untitled" } })),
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
          : $.evolve({ rename: null }).run(
              Call.make({ to: `PATCH /scores/${rename.id}`, tag: "patched", body: { title } }),
            );
      },
      CancelledRename: () => $.evolve({ rename: null }),
      AskedDelete: ({ id }) => $.evolve({ deleting: id, rename: null }),
      ConfirmedDelete: () =>
        model.deleting === null
          ? $
          : $.evolve({ deleting: null }).run(
              Call.make({
                to: `DELETE /scores/${model.deleting}`,
                tag: "deleted",
                key: model.deleting,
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
          ? $.evolve({ tagging: null }).run(
              Call.make({
                to: `PATCH /scores/${tagging.id}`,
                tag: "patched",
                body: { tags: [...score.tags, tag] },
              }),
            )
          : $.evolve({ tagging: null });
      },
      CancelledTag: () => $.evolve({ tagging: null }),
      ClickedRemoveTag: ({ id, tag }) => {
        const score = model.scores?.find((item) => item.id === id);

        return score
          ? $.run(
              Call.make({
                to: `PATCH /scores/${id}`,
                tag: "patched",
                body: { tags: score.tags.filter((other) => other !== tag) },
              }),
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
          : panel === "history" && model.scoreId !== null
            ? opened.run(Call.make({ to: `GET /scores/${model.scoreId}/history`, tag: "history" }))
            : opened;
      },
      OpenedHistory: () =>
        model.scoreId === null
          ? $
          : $.evolve({ panel: "history", drawer: false }).run(
              Call.make({ to: `GET /scores/${model.scoreId}/history`, tag: "history" }),
            ),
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
        $.run(Call.make({ to: `GET /scores/${model.scoreId}/at/${seq}`, tag: "version" })),
      ClickedRestore: () =>
        model.preview === null
          ? $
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
              Download.make({ id: model.scoreId, name: current?.title || "score" }),
            ),
      PressedEscape: () =>
        model.panel !== null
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
        props: { readOnly: role === "viewer", preview: model.preview },
        slots: {
          lead: !model.local && Lead(h, model),
          tail: !model.local && Tail(h, model, role),
        },
      }),
      !model.local && Library(h, model),
      !model.local && Banner(h, model, role),
      !model.local && !model.drawer && Missing(h, model),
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
