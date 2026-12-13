import { Command, Component } from "@effect/ui";
import { Html, HtmlSubscription } from "@effect/ui/html";
import { ToastProvider } from "@effect/ui-kit";
import { Effect, Option, Schema } from "effect";
import { HttpApiClient } from "effect/http-api";
import { PieceExport, TabPlayerApi } from "../../model/protocol.ts";
import { notice, TabPlayer } from "../app/TabPlayer.ts";
import { Lead, Missing, NewPiece, Tail } from "./Bar.ts";
import { Library } from "./Library.ts";
import { LibraryRequest, PickedFile, ProductMessage, ProductModel } from "./model.ts";

/** Why a request failed, as the server or the network said it. */
const reasonOf = (error: unknown) =>
  typeof error === "object" &&
  error !== null &&
  "message" in error &&
  typeof error.message === "string"
    ? error.message
    : "The server did not answer";

const decodeExport = Schema.decodeUnknownOption(Schema.fromJsonString(PieceExport));

/**
 * One request to the library's HTTP API. A new piece (made or imported) answers `Opened`, a list `Listed`; a new
 * piece's text that doesn't read answers `Refused`, anything else that fails `Failed`.
 */
export class CallLibrary extends Command.Service<CallLibrary>()("product/CallLibrary", {
  args: { request: LibraryRequest },
  success: ProductMessage,
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const { library } = yield* HttpApiClient.make(TabPlayerApi);
      const listed = Effect.map(library.list(), ({ pieces }) => ProductMessage.Listed({ pieces }));

      return ({ request }) =>
        LibraryRequest.match(request, {
          List: () => listed,
          Create: ({ piece }) =>
            library.create({ payload: piece }).pipe(
              Effect.map(({ id }) => ProductMessage.Opened({ id })),
              Effect.catchTag("Invalid", ({ message }) =>
                Effect.succeed(ProductMessage.Refused({ message })),
              ),
            ),
          Rename: ({ id, title }) =>
            Effect.andThen(library.rename({ params: { id }, payload: { title } }), listed),
          Remove: ({ id }) => Effect.andThen(library.remove({ params: { id } }), listed),
          Export: ({ id, title }) =>
            library.export({ params: { id } }).pipe(
              Effect.flatMap((exported) =>
                Effect.sync(() => {
                  const link = document.createElement("a");

                  link.href = URL.createObjectURL(
                    new Blob([JSON.stringify(exported, null, 2)], { type: "application/json" }),
                  );
                  link.download = `${title || "piece"}.json`;
                  link.click();
                  URL.revokeObjectURL(link.href);

                  return ProductMessage.Exported();
                }),
              ),
            ),
          // A piece's export comes back as a new piece; any other file is read as tab text.
          Import: ({ files }) =>
            Effect.forEach(files, (picked) =>
              Option.match(decodeExport(picked.text), {
                onSome: (exported) => library.import({ payload: exported }),
                onNone: () =>
                  library.create({
                    payload: {
                      _tag: "FromText",
                      title: picked.name.replace(/\.[^.]*$/, ""),
                      text: picked.text,
                    },
                  }),
              }),
            ).pipe(
              Effect.map((made) => {
                const last = made.at(-1);

                return last ? ProductMessage.Opened({ id: last.id }) : ProductMessage.Exported();
              }),
            ),
        }).pipe(
          Effect.catch((error) =>
            Effect.succeed(ProductMessage.Failed({ message: reasonOf(error) })),
          ),
        );
    }),
  );
}

/** Goes to an address, which loads the page again. */
export const Go = Command.make("Go", { args: { href: Schema.String } }, ({ href }) =>
  Effect.sync(() => location.assign(href)).pipe(Effect.as(Component.noop)),
);

/** Opens the file picker; the files come back as text, none if it was dismissed. */
const PickFiles = Command.make("PickFiles", {}, () =>
  Effect.callback<ProductMessage>((resume) => {
    const input = document.createElement("input");

    input.type = "file";
    input.accept = ".json,.txt,.tab,application/json,text/plain";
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

const ProductDef = Html.component({
  name: "Product",
  model: ProductModel,
  message: ProductMessage,
});

/**
 * The page around the player: the library (list, new, rename, delete, export, import) over the server's HTTP API.
 * With no piece in the address it opens the latest, or makes one.
 */
export const Product = ProductDef.make({
  init: ($) => {
    const id = new URLSearchParams(globalThis.location?.search).get("piece");

    return $.set({
      pieceId: id === "" ? null : id,
      pieces: null,
      drawer: false,
      query: "",
      rename: null,
      deleting: null,
      creating: null,
      menu: false,
    }).run(CallLibrary.make({ request: LibraryRequest.List() }));
  },
  update: ($, message) => {
    const { model } = $;
    const current = model.pieces?.find((piece) => piece.id === model.pieceId);
    const call = (request: LibraryRequest) => $.run(CallLibrary.make({ request }));

    return ProductMessage.match(message, {
      Listed: ({ pieces }) => {
        const listed = $.evolve({ pieces });
        const latest = pieces.toSorted((a, b) => b.updated - a.updated)[0];

        if (model.pieceId !== null) {
          return listed;
        }
        return latest
          ? listed.run(Go.make({ href: `/?piece=${encodeURIComponent(latest.id)}` }))
          : listed.run(
              CallLibrary.make({ request: LibraryRequest.Create({ piece: { _tag: "Blank" } }) }),
            );
      },
      Opened: ({ id }) => $.run(Go.make({ href: `/?piece=${encodeURIComponent(id)}` })),
      Refused: ({ message: why }) =>
        model.creating
          ? $.evolve({ creating: { ...model.creating, problem: why } })
          : $.send(ToastProvider, notice(why, true)),
      Failed: ({ message: why }) => $.send(ToastProvider, notice(why, true)),
      Exported: () => $,
      ToggledDrawer: () =>
        model.drawer
          ? $.evolve({ drawer: false, rename: null, deleting: null })
          : $.evolve({ drawer: true, menu: false }).run(
              CallLibrary.make({ request: LibraryRequest.List() }),
            ),
      TypedQuery: ({ text }) => $.evolve({ query: text }),
      ClickedPiece: ({ id }) =>
        id === model.pieceId
          ? $.evolve({ drawer: false })
          : $.run(Go.make({ href: `/?piece=${encodeURIComponent(id)}` })),
      ClickedNew: () =>
        $.evolve({ creating: { mode: "blank", title: "", text: "", problem: null }, menu: false }),
      ChoseNewMode: ({ mode }) =>
        model.creating ? $.evolve({ creating: { ...model.creating, mode, problem: null } }) : $,
      TypedNew: ({ field, text }) =>
        model.creating
          ? $.evolve({ creating: { ...model.creating, [field]: text, problem: null } })
          : $,
      SubmittedNew: () => {
        const { creating } = model;

        if (creating === null) {
          return $;
        }
        const title = creating.title.trim() || "Untitled";

        return creating.mode !== "blank" && creating.text.trim() === ""
          ? $.evolve({ creating: { ...creating, problem: "Paste something to start from." } })
          : call(
              LibraryRequest.Create({
                piece:
                  creating.mode === "blank"
                    ? { _tag: "Blank", title }
                    : creating.mode === "changes"
                      ? { _tag: "FromChanges", title, text: creating.text }
                      : { _tag: "FromText", title, text: creating.text },
              }),
            );
      },
      CancelledNew: () => $.evolve({ creating: null }),
      StartedRename: ({ id, title }) => $.evolve({ rename: { id, title }, deleting: null }),
      TypedRename: ({ text }) =>
        model.rename ? $.evolve({ rename: { ...model.rename, title: text } }) : $,
      CommittedRename: () => {
        const { rename } = model;
        const title = rename?.title.trim() ?? "";
        const was = model.pieces?.find((piece) => piece.id === rename?.id)?.title;

        return rename === null || title === "" || title === was
          ? $.evolve({ rename: null })
          : $.evolve({
              rename: null,
              pieces:
                model.pieces?.map((piece) =>
                  piece.id === rename.id ? { ...piece, title } : piece,
                ) ?? null,
            }).run(CallLibrary.make({ request: LibraryRequest.Rename({ id: rename.id, title }) }));
      },
      CancelledRename: () => $.evolve({ rename: null }),
      AskedDelete: ({ id }) => $.evolve({ deleting: id, rename: null }),
      ConfirmedDelete: () => {
        const gone = model.deleting;

        if (gone === null) {
          return $;
        }
        const left = $.evolve({
          deleting: null,
          pieces: model.pieces?.filter((piece) => piece.id !== gone) ?? null,
        }).run(CallLibrary.make({ request: LibraryRequest.Remove({ id: gone }) }));

        // The piece on show was deleted: the page opens another.
        return gone === model.pieceId ? left.run(Go.make({ href: "/" })) : left;
      },
      CancelledDelete: () => $.evolve({ deleting: null }),
      ToggledMenu: () => $.evolve({ menu: !model.menu }),
      ClickedExport: () =>
        model.pieceId === null
          ? $
          : $.evolve({ menu: false }).run(
              CallLibrary.make({
                request: LibraryRequest.Export({ id: model.pieceId, title: current?.title ?? "" }),
              }),
            ),
      ClickedImport: () => $.evolve({ menu: false }).run(PickFiles.make()),
      GotFiles: ({ files }) => (files.length === 0 ? $ : call(LibraryRequest.Import({ files }))),
      PressedEscape: () =>
        model.creating !== null
          ? $.evolve({ creating: null })
          : model.menu
            ? $.evolve({ menu: false })
            : model.rename !== null || model.deleting !== null
              ? $.evolve({ rename: null, deleting: null })
              : model.drawer && model.pieceId !== null
                ? $.evolve({ drawer: false })
                : $,
    });
  },
  subscriptions: ({ model }) => [
    HtmlSubscription.onCustomEvent("tab-player:dropped", ({ detail }) =>
      Option.match(Schema.decodeUnknownOption(Schema.Array(PickedFile))(detail), {
        onSome: (files) => ProductMessage.GotFiles({ files }),
        onNone: () => undefined,
      }),
    ),
    HtmlSubscription.onDocument(
      "keydown",
      ({ key, shift, meta, ctrl }) =>
        (meta || ctrl) && !shift && key.toLowerCase() === "o"
          ? ProductMessage.ToggledDrawer()
          : key === "Escape" &&
              (model.creating !== null ||
                model.menu ||
                model.rename !== null ||
                model.deleting !== null ||
                (model.drawer && model.pieceId !== null))
            ? ProductMessage.PressedEscape()
            : undefined,
      { preventDefault: true },
    ),
  ],
  view: (h, model) =>
    h.div.class("product").children(
      model.pieceId !== null &&
        TabPlayer(h, {
          key: model.pieceId,
          props: { pieceId: model.pieceId },
          slots: { lead: Lead(h, model), tail: Tail(h, model) },
        }),
      Library(h, model),
      NewPiece(h, model),
      !model.drawer && Missing(h, model),
    ),
});
