import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Component } from "@effect/ui";
import { HtmlScene } from "@effect/ui/html/testing";
import { Locator, Story } from "@effect/ui/testing";
import { Effect } from "effect";
import { FocusField, FocusSelect } from "../ui/IconButton.ts";
import { CallLibrary, Go, Product } from "./Product.ts";
import { LibraryRequest, ProductMessage } from "./model.ts";

const summary = (id: string, title: string, updated: number) => ({
  id,
  title,
  measures: 4,
  seq: 0,
  updated,
});

const at = (search: string) =>
  Object.defineProperty(globalThis, "location", {
    configurable: true,
    value: { search, href: `http://localhost:5195/${search}`, origin: "http://localhost:5195" },
  });

describe("the library", () => {
  afterAll(() => {
    Reflect.deleteProperty(globalThis, "location");
  });

  describe("with no piece in the address", () => {
    beforeAll(() => at(""));

    test("opens the piece changed last", () =>
      Effect.gen(function* () {
        const s = yield* Story.make(Product, {});

        s.resolve(
          CallLibrary,
          ProductMessage.Listed({ pieces: [summary("a", "Old", 1), summary("b", "New", 2)] }),
        );
        s.expectExact(Go.make({ href: "/?piece=b" }));
        s.resolve(Go, Component.noop);
      }).pipe(Effect.scoped, Effect.runPromise));

    test("makes a blank piece when there is none", () =>
      Effect.gen(function* () {
        const s = yield* Story.make(Product, {});

        s.resolve(CallLibrary, ProductMessage.Listed({ pieces: [] }));
        s.expectExact(
          CallLibrary.make({ request: LibraryRequest.Create({ piece: { _tag: "Blank" } }) }),
        );
        s.resolve(CallLibrary, ProductMessage.Opened({ id: "c" }));
        s.expectExact(Go.make({ href: "/?piece=c" }));
        s.resolve(Go, Component.noop);
      }).pipe(Effect.scoped, Effect.runPromise));
  });

  describe("with a piece open", () => {
    beforeAll(() => at("?piece=a"));

    const start = Effect.gen(function* () {
      const s = yield* Story.make(Product, {});

      s.resolve(
        CallLibrary,
        ProductMessage.Listed({ pieces: [summary("a", "Riff", 1), summary("b", "Blues", 2)] }),
      );

      return s;
    });

    test("renames a piece, shown at once", () =>
      Effect.gen(function* () {
        const s = yield* start;

        expect(s.model.pieceId).toBe("a");
        s.send(ProductMessage.StartedRename({ id: "a", title: "Riff" }));
        s.send(ProductMessage.TypedRename({ text: "Solo" }));
        s.send(ProductMessage.CommittedRename()).expectExact(
          CallLibrary.make({ request: LibraryRequest.Rename({ id: "a", title: "Solo" }) }),
        );
        expect(s.model.pieces?.[0]?.title).toBe("Solo");
        s.resolve(CallLibrary, ProductMessage.Listed({ pieces: [summary("a", "Solo", 3)] }));
      }).pipe(Effect.scoped, Effect.runPromise));

    test("one New: a piece from changes, or why its text doesn't read", () =>
      Effect.gen(function* () {
        const s = yield* start;

        s.send(ProductMessage.ClickedNew());
        s.send(ProductMessage.ChoseNewMode({ mode: "changes" }));
        s.send(ProductMessage.TypedNew({ field: "title", text: "Autumn" }));
        s.send(ProductMessage.SubmittedNew());
        expect(s.model.creating?.problem).toBe("Paste something to start from.");
        s.send(ProductMessage.TypedNew({ field: "text", text: "| Dm7 G7 | Cmaj7 |" }));
        s.send(ProductMessage.SubmittedNew()).expectExact(
          CallLibrary.make({
            request: LibraryRequest.Create({
              piece: { _tag: "FromChanges", title: "Autumn", text: "| Dm7 G7 | Cmaj7 |" },
            }),
          }),
        );
        s.resolve(CallLibrary, ProductMessage.Refused({ message: "bad bar" }));
        expect(s.model.creating?.problem).toBe("bad bar");
      }).pipe(Effect.scoped, Effect.runPromise));

    test("deleting the piece on show opens another", () =>
      Effect.gen(function* () {
        const s = yield* start;

        s.send(ProductMessage.AskedDelete({ id: "a" }));
        s.send(ProductMessage.ConfirmedDelete()).expectExact(
          CallLibrary.make({ request: LibraryRequest.Remove({ id: "a" }) }),
          Go.make({ href: "/" }),
        );
        expect(s.model.pieces?.map((piece) => piece.id)).toEqual(["b"]);
        s.resolve(Go, Component.noop);
        s.resolve(CallLibrary, ProductMessage.Listed({ pieces: [summary("b", "Blues", 2)] }));
      }).pipe(Effect.scoped, Effect.runPromise));

    test("Escape only intercepts when Product has something open to dismiss", () =>
      Effect.gen(function* () {
        const s = yield* HtmlScene.make(Product, {});

        s.resolve(
          CallLibrary,
          ProductMessage.Listed({ pieces: [summary("a", "Riff", 1), summary("b", "Blues", 2)] }),
        );

        s.fireDocument("keydown", { key: "Escape" }).expectIgnored().expectDefaultPrevented(false);

        s.fireDocument("keydown", { key: "o", meta: true })
          .expectDefaultPrevented()
          .resolve(CallLibrary, ProductMessage.Listed({ pieces: [summary("a", "Riff", 1)] }))
          .expect(Locator.tag("aside"))
          .toExist();

        s.click("New")
          .expectMount(FocusField())
          .expect(Locator.attr("aria-label", "New piece"))
          .toExist();
        s.fireDocument("keydown", { key: "Escape" })
          .expectDefaultPrevented()
          .expect(Locator.attr("aria-label", "New piece"))
          .toBeAbsent();

        s.click(Locator.attr("aria-label", "Rename"))
          .expectMount(FocusSelect())
          .expect(Locator.attr("aria-label", "Title"))
          .toExist();
        s.fireDocument("keydown", { key: "Escape" })
          .expectDefaultPrevented()
          .expect(Locator.attr("aria-label", "Title"))
          .toBeAbsent()
          .expect(Locator.tag("aside"))
          .toExist();

        s.fireDocument("keydown", { key: "Escape" })
          .expectDefaultPrevented()
          .expect(Locator.tag("aside"))
          .toBeAbsent();

        s.fireDocument("keydown", { key: "Escape" }).expectIgnored().expectDefaultPrevented(false);
      }).pipe(Effect.scoped, Effect.runPromise));
  });
});
