import { describe, expect, test } from "bun:test";
import { Story } from "@effect/ui/testing";
import { Effect } from "effect";
import { edited, initialModel, redone, TabPlayerMessage, undone } from "./state.ts";
import { LoadFonts, LoadVariations, RestoreSound, TabPlayer } from "./TabPlayer.ts";

const SCORE = "q 0/6 2/6 3/6 5/6 |\nq 7/6 8/6 10/6 12/6 |\n";

describe("history", () => {
  test("keystrokes merge into one step until typing pauses", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(TabPlayer, { readOnly: false, preview: null });
      s.resolve(LoadFonts, TabPlayerMessage.CompletedLoadFonts());
      s.resolve(RestoreSound, TabPlayerMessage.RestoredSound({ sound: null }));
      s.resolve(LoadVariations, TabPlayerMessage.LoadedVariations({ sets: [] }));
      s.send(TabPlayerMessage.UpdatedScore({ text: "a" }));
      s.send(TabPlayerMessage.UpdatedScore({ text: "ab" }));
      expect(s.model.history.past.length).toBe(1);
      expect(s.subscriptions).toContain("typing:2");
      s.send(TabPlayerMessage.PausedTyping());
      s.send(TabPlayerMessage.UpdatedScore({ text: "abc" }));
      expect(s.model.history.past.length).toBe(2);
      s.send(
        TabPlayerMessage.PressedKey({
          key: "z",
          shift: false,
          ctrl: false,
          meta: true,
          alt: false,
        }),
      );
      expect(s.model.doc.score).toBe("ab");
      s.send(
        TabPlayerMessage.PressedKey({ key: "z", shift: true, ctrl: false, meta: true, alt: false }),
      );
      expect(s.model.doc.score).toBe("abc");
    }).pipe(Effect.scoped, Effect.runPromise));

  test("an edit moves the layers after it, and undo and redo restore them", () => {
    const start = {
      ...initialModel(),
      doc: {
        score: SCORE,
        selected: { from: 0, to: 1 },
        layers: [{ id: "roots", range: { from: 4, to: 7 } }],
      },
    };
    const after = edited(
      start,
      { score: "q 0/6 |\nq 7/6 8/6 10/6 12/6 |\n", range: { from: 0, to: 0 } },
      { from: 0, to: 3 },
    );
    expect(after.doc.layers).toEqual([{ id: "roots", range: { from: 1, to: 4 } }]);
    const back = undone(after);
    expect(back?.doc).toEqual(start.doc);
    expect(back && redone(back)?.doc).toEqual(after.doc);
  });
});
