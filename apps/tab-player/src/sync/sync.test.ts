import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Component } from "@effect/ui";
import { Story } from "@effect/ui/testing";
import { ToastProvider } from "@effect/ui-kit";
import { Effect } from "effect";
import { textOf } from "tab-sync/core";
import { initialModel, TabPlayerMessage } from "../app/state.ts";
import {
  LoadFonts,
  LoadVariations,
  RestoreSound,
  TabPlayer,
  UndoSynced,
} from "../app/TabPlayer.ts";
import { adopt, docOf, SubmitOps } from "./sync.ts";

const TUNING = "E A D G B E";
const SCORE = "# verse\nq 0/6 2/6 3/6 5/6 | # loud\n\n# chorus\nq 7/6 8/6 10/6 12/6 |\n# fin";

describe("docOf", () => {
  test("keeps comments, and textOf gives the score text back", () => {
    const doc = docOf({ doc: { ...initialModel().doc, score: SCORE }, tuning: TUNING });

    expect(doc?.measures).toEqual([
      "# verse\nq 0/6 2/6 3/6 5/6 | # loud",
      "\n# chorus\nq 7/6 8/6 10/6 12/6 |\n# fin",
    ]);
    expect(doc && textOf(doc)).toBe(SCORE);
  });

  test("waits while the last measure has no beats yet", () => {
    expect(docOf({ doc: { ...initialModel().doc, score: "q 1/1 |\nq" }, tuning: TUNING })).toBe(
      undefined,
    );
    expect(
      docOf({ doc: { ...initialModel().doc, score: "q 1/1 |\nq 2/2" }, tuning: TUNING })?.measures,
    ).toEqual(["q 1/1 |", "q 2/2 |"]);
  });

  test("a doc from the server goes into the page as its text, comments and all", () => {
    const model = {
      ...initialModel(),
      sync: { id: "s", status: "synced" as const, leader: true, shared: null, sent: 0 },
    };
    const doc = docOf({ doc: { ...model.doc, score: SCORE }, tuning: TUNING });
    const next = doc && adopt(model, doc);

    expect(next?.doc.score).toBe(SCORE);
    expect(next?.sync?.shared).toEqual(doc);
  });
});

const press = (shift: boolean) =>
  TabPlayerMessage.PressedKey({ key: "z", shift, ctrl: false, meta: true, alt: false });

describe("synced undo", () => {
  beforeAll(() => {
    Object.defineProperty(globalThis, "location", {
      configurable: true,
      value: { search: "?score=undo-test" },
    });
  });
  afterAll(() => {
    Reflect.deleteProperty(globalThis, "location");
  });

  test("a typing burst is sent as one group, and Cmd+Z asks the sync client, not the page's history", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(TabPlayer, { readOnly: false, preview: null });
      s.resolve(LoadFonts, TabPlayerMessage.CompletedLoadFonts());
      s.resolve(RestoreSound, TabPlayerMessage.RestoredSound({ sound: null }));
      s.resolve(LoadVariations, TabPlayerMessage.LoadedVariations({ sets: [] }));
      const shared = docOf({
        doc: { ...s.model.doc, score: "q 1/1 |\nq 2/2 |" },
        tuning: s.model.tuning,
      });

      if (!shared) {
        throw new Error("the score does not read");
      }
      s.send(TabPlayerMessage.ReceivedSyncedDoc({ doc: shared, made: 0 }));
      s.send(TabPlayerMessage.UpdatedScore({ text: "q 1/1 |\nq 3/2 |" }));
      const group = s.model.history.steps;

      s.send(TabPlayerMessage.ChangedDoc())
        .expectExact(
          SubmitOps.make({
            base: shared,
            ops: [{ _tag: "ReplaceMeasures", from: 1, count: 1, lines: ["q 3/2 |"] }],
            group,
          }),
        )
        .resolve(SubmitOps, Component.noop);
      s.send(TabPlayerMessage.UpdatedScore({ text: "q 1/1 |\nq 4/2 |" }));
      s.send(TabPlayerMessage.ChangedDoc())
        .expectExact(
          SubmitOps.make({
            base: { ...shared, measures: ["q 1/1 |", "q 3/2 |"] },
            ops: [{ _tag: "ReplaceMeasures", from: 1, count: 1, lines: ["q 4/2 |"] }],
            group,
          }),
        )
        .resolve(SubmitOps, Component.noop);
      const score = s.model.doc.score;

      s.send(press(false)).expectExact(UndoSynced.make({ direction: "undo" }));
      expect(s.model.doc.score).toBe(score);
      expect(s.model.history.typing).toBe(false);
      s.resolve(
        UndoSynced,
        TabPlayerMessage.CompletedSyncUndo({ direction: "undo", done: true, skipped: 0 }),
      );
      s.send(press(true)).expectExact(UndoSynced.make({ direction: "redo" }));
      s.resolve(
        UndoSynced,
        TabPlayerMessage.CompletedSyncUndo({ direction: "redo", done: true, skipped: 0 }),
      );
    }).pipe(Effect.scoped, Effect.runPromise));

  test("a step someone else changed is passed over with a notice", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(TabPlayer, { readOnly: false, preview: null });
      s.resolve(LoadFonts, TabPlayerMessage.CompletedLoadFonts());
      s.resolve(RestoreSound, TabPlayerMessage.RestoredSound({ sound: null }));
      s.resolve(LoadVariations, TabPlayerMessage.LoadedVariations({ sets: [] }));
      s.send(press(false));
      s.resolve(
        UndoSynced,
        TabPlayerMessage.CompletedSyncUndo({ direction: "undo", done: false, skipped: 1 }),
      );
      s.sent(ToastProvider, {
        _tag: "RequestedAdd",
        toast: {
          id: "notice",
          title: "Nothing left to undo here: someone else changed it",
          type: "info",
          timeout: 4000,
        },
      });
    }).pipe(Effect.scoped, Effect.runPromise));
});

describe("a view from the server never rolls back the page's text", () => {
  beforeAll(() => {
    Object.defineProperty(globalThis, "location", {
      configurable: true,
      value: { search: "?score=view-test" },
    });
  });
  afterAll(() => {
    Reflect.deleteProperty(globalThis, "location");
  });

  test("a late view, from before the client took the page's last edit, is passed over", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(TabPlayer, { readOnly: false, preview: null });
      s.resolve(LoadFonts, TabPlayerMessage.CompletedLoadFonts());
      s.resolve(RestoreSound, TabPlayerMessage.RestoredSound({ sound: null }));
      s.resolve(LoadVariations, TabPlayerMessage.LoadedVariations({ sets: [] }));
      const read = (score: string) => {
        const doc = docOf({ doc: { ...s.model.doc, score }, tuning: s.model.tuning });

        if (!doc) {
          throw new Error("the score does not read");
        }
        return doc;
      };
      s.send(TabPlayerMessage.ReceivedSyncedDoc({ doc: read("q 1/1 |\nq 2/2 |"), made: 0 }));
      s.send(TabPlayerMessage.UpdatedScore({ text: "q 1/1 |\nq 3/2 |" }));
      s.send(TabPlayerMessage.ChangedDoc())
        .expectExact(
          SubmitOps.make({
            base: read("q 1/1 |\nq 2/2 |"),
            ops: [{ _tag: "ReplaceMeasures", from: 1, count: 1, lines: ["q 3/2 |"] }],
            group: s.model.history.steps,
          }),
        )
        .resolve(SubmitOps, Component.noop);
      // Someone else's edit, in a view the client made before it took this page's edit.
      s.send(
        TabPlayerMessage.ReceivedSyncedDoc({ doc: read("q 5/5 |\nq 1/1 |\nq 2/2 |"), made: 0 }),
      );
      expect(s.model.doc.score).toBe("q 1/1 |\nq 3/2 |");
      // The view with the page's edit rebased over theirs.
      s.send(
        TabPlayerMessage.ReceivedSyncedDoc({ doc: read("q 5/5 |\nq 1/1 |\nq 3/2 |"), made: 1 }),
      );
      expect(s.model.doc.score).toBe("q 5/5 |\nq 1/1 |\nq 3/2 |");
    }).pipe(Effect.scoped, Effect.runPromise));

  test("a measure still being typed, which does not read yet, is not replaced", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(TabPlayer, { readOnly: false, preview: null });
      s.resolve(LoadFonts, TabPlayerMessage.CompletedLoadFonts());
      s.resolve(RestoreSound, TabPlayerMessage.RestoredSound({ sound: null }));
      s.resolve(LoadVariations, TabPlayerMessage.LoadedVariations({ sets: [] }));
      const read = (score: string) => {
        const doc = docOf({ doc: { ...s.model.doc, score }, tuning: s.model.tuning });

        if (!doc) {
          throw new Error("the score does not read");
        }
        return doc;
      };
      s.send(TabPlayerMessage.ReceivedSyncedDoc({ doc: read("q 1/1 |\nq 2/2 |"), made: 0 }));
      s.send(TabPlayerMessage.UpdatedScore({ text: "q 1/1 |\nq 2/2 |\nq" }));
      s.send(
        TabPlayerMessage.ReceivedSyncedDoc({ doc: read("q 5/5 |\nq 1/1 |\nq 2/2 |"), made: 0 }),
      );
      expect(s.model.doc.score).toBe("q 1/1 |\nq 2/2 |\nq");
    }).pipe(Effect.scoped, Effect.runPromise));
});
