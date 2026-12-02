import { describe, expect, test } from "bun:test";
import { Component } from "@effect/ui";
import { Story } from "@effect/ui/testing";
import { ToastProvider } from "@effect/ui-kit";
import { Effect } from "effect";
import { TakeId } from "../../model/passage.ts";
import { ok } from "../../model/testing.ts";
import { formatText, pieceFromText, readText } from "../../model/text.ts";
import type { View } from "../connection/Connection.ts";
import { SendMessage, SubmitOps } from "../connection/Connection.ts";
import { PlayPhrase, PlayVamp } from "../audio/Sound.ts";
import { spanOfBeats } from "../doc/spans.ts";
import { ControlPlayer } from "../stage/playback.ts";
import { TabPlayerMessage } from "./state.ts";
import {
  keyMessage,
  LoadFonts,
  notice,
  ReadStudyAddress,
  RestoreSidebar,
  RestoreSound,
  TabPlayer,
  WriteStudyAddress,
} from "./TabPlayer.ts";

const piece = ok(
  pieceFromText("q @C 0/5 2/5 3/5 5/5 |\nq @G7 7/6 8/6 10/6 12/6 |", { id: "p1", title: "Riff" }),
);
const [first, second] = piece.measures;
const secondSpan = spanOfBeats(piece, { from: 4, to: 7 });

const view = (patch: Partial<View> = {}): View => ({
  piece,
  seq: 2,
  log: [],
  takes: [],
  drills: [],
  messages: [],
  agents: [],
  online: true,
  waiting: 0,
  ...patch,
});

const key = (k: string, mods: { shift?: boolean; meta?: boolean } = {}) =>
  TabPlayerMessage.PressedKey({
    key: k,
    shift: mods.shift ?? false,
    ctrl: false,
    meta: mods.meta ?? false,
    alt: false,
  });

/** A ⌘Z or ⇧⌘Z press as the page hears it, with whether a field has focus. */
const undoPress = (shift: boolean, editable: boolean) => ({
  key: "z",
  shift,
  ctrl: false,
  meta: true,
  alt: false,
  editable,
  defaultPrevented: false,
});

const start = (patch: Partial<View> = {}) =>
  Effect.gen(function* () {
    const s = yield* Story.make(TabPlayer, { pieceId: "p1" });

    s.resolve(LoadFonts, TabPlayerMessage.CompletedLoadFonts());
    s.resolve(RestoreSound, TabPlayerMessage.RestoredSound({ sound: null }));
    s.resolve(RestoreSidebar, TabPlayerMessage.RestoredSidebar({ side: null }));
    s.send(TabPlayerMessage.Synced({ view: view(patch) }));
    s.resolve(ReadStudyAddress, Component.noop);

    return s;
  });

/** The one pending Command's args, after checking its name. */
const argsOf = (
  s: {
    readonly pending: ReadonlyArray<{
      readonly command: { readonly name: string; readonly args: unknown };
    }>;
  },
  name: string,
) => {
  const found = s.pending.find((p) => p.command.name === name);

  expect(found).toBeDefined();

  return found?.command.args;
};

/** Settles what a study step asked of the player and the address, and says what the address was set to. */
const settle = (s: Effect.Success<ReturnType<typeof start>>) => {
  const asked = s.pending.map((p) => ({ name: p.command.name, args: p.command.args }));

  while (s.pending.length > 0) {
    s.resolve(
      s.pending[0]?.command.name === "playback/ControlPlayer" ? ControlPlayer : WriteStudyAddress,
      Component.noop,
    );
  }

  return asked;
};

describe("vamping", () => {
  test("a chord starts it, another takes over, and the same chord, Esc or Space stop it", () =>
    Effect.gen(function* () {
      const s = yield* start();

      s.send(TabPlayerMessage.ClickedChord({ beat: 1 }));
      expect(s.model.vamp).toEqual({ symbol: "C", beat: 0 });
      expect(argsOf(s, "sound/PlayVamp")).toMatchObject({ symbol: "C" });
      // The tab's own notes stop.
      expect(argsOf(s, "playback/ControlPlayer")).toMatchObject({ control: { _tag: "Pause" } });
      s.resolve(PlayVamp, Component.noop).resolve(ControlPlayer, Component.noop);

      s.send(TabPlayerMessage.ClickedChord({ beat: 5 }));
      expect(s.model.vamp).toEqual({ symbol: "G7", beat: 4 });
      expect(argsOf(s, "sound/PlayVamp")).toMatchObject({ symbol: "G7" });
      s.resolve(PlayVamp, Component.noop).resolve(ControlPlayer, Component.noop);

      s.send(TabPlayerMessage.ClickedChord({ beat: 4 }));
      expect(s.model.vamp).toBeNull();
      expect(argsOf(s, "sound/PlayVamp")).toMatchObject({ symbol: null });
      s.resolve(PlayVamp, Component.noop);

      for (const stop of [key("Escape"), key(" ")]) {
        s.send(TabPlayerMessage.ClickedChord({ beat: 0 }));
        s.resolve(PlayVamp, Component.noop).resolve(ControlPlayer, Component.noop);
        s.send(stop);
        expect(s.model.vamp).toBeNull();
        s.resolve(PlayVamp, Component.noop);
      }
    }).pipe(Effect.scoped, Effect.runPromise));

  test("the player starting stops it", () =>
    Effect.gen(function* () {
      const s = yield* start();

      s.send(TabPlayerMessage.ClickedChord({ beat: 0 }));
      s.resolve(PlayVamp, Component.noop).resolve(ControlPlayer, Component.noop);
      s.send(TabPlayerMessage.StartedPlayer());
      expect(s.model.vamp).toBeNull();
      s.resolve(PlayVamp, Component.noop);
    }).pipe(Effect.scoped, Effect.runPromise));

  test("a chord clicked in the map is the mark the map counts, N.C. being no chord", () =>
    Effect.gen(function* () {
      const s = yield* start({
        piece: ok(pieceFromText("q @Am7 0/5 @N.C. 0/5 @G7 0/5 |", { id: "p1", title: "Riff" })),
      });

      // The map's list counts the N.C. mark too, so the third mark is G7, not the first chord.
      s.send(TabPlayerMessage.ClickedMapChord({ measure: 0, mark: 1 }));
      s.sent(ToastProvider, notice("No chord here"));
      expect(s.model.vamp).toBeNull();

      s.send(TabPlayerMessage.ClickedMapChord({ measure: 0, mark: 2 }));
      expect(s.model.vamp).toEqual({ symbol: "G7", beat: 2 });
      expect(argsOf(s, "sound/PlayVamp")).toMatchObject({ symbol: "G7" });
      s.resolve(PlayVamp, Component.noop).resolve(ControlPlayer, Component.noop);
    }).pipe(Effect.scoped, Effect.runPromise));
});

describe("the player", () => {
  test("shows the piece the connection sends, and a drag selects a passage", () =>
    Effect.gen(function* () {
      const s = yield* start();

      expect(s.model.piece?.title).toBe("Riff");
      s.send(TabPlayerMessage.DraggedSelection({ range: { from: 4, to: 7 } }));
      expect(s.model.selected).toEqual(secondSpan ?? null);
      expect(s.subscriptions.some((name) => name.startsWith("focus"))).toBe(true);
      s.send(TabPlayerMessage.ClickedTab());
      expect(s.model.selected).toBeNull();
    }).pipe(Effect.scoped, Effect.runPromise));

  test("a selection whose measures were deleted goes", () =>
    Effect.gen(function* () {
      const s = yield* start();

      s.send(TabPlayerMessage.DraggedSelection({ range: { from: 4, to: 7 } }));
      s.send(
        TabPlayerMessage.Synced({
          view: view({ piece: { ...piece, measures: [first!] } }),
        }),
      );
      expect(s.model.selected).toBeNull();
    }).pipe(Effect.scoped, Effect.runPromise));

  test("a tool key runs the tool on the passage and submits its ops", () =>
    Effect.gen(function* () {
      const s = yield* start();

      s.send(TabPlayerMessage.DraggedSelection({ range: { from: 4, to: 7 } }));
      s.send(key("="));
      const args = argsOf(s, "connection/SubmitOps");

      expect(args).toMatchObject({ label: "Transpose +1, m. 2" });
      expect(args).toMatchObject({ ops: [{ _tag: "ReplaceBeats", measure: second!.id }] });
      s.resolve(SubmitOps, Component.noop);
    }).pipe(Effect.scoped, Effect.runPromise));

  test("undo goes to the server, and offline says it can't", () =>
    Effect.gen(function* () {
      const s = yield* start();

      s.send(key("z", { meta: true }));
      expect(argsOf(s, "connection/SendMessage")).toMatchObject({ message: { _tag: "Undo" } });
      s.resolve(SendMessage, Component.noop);
      s.send(key("z", { meta: true, shift: true }));
      expect(argsOf(s, "connection/SendMessage")).toMatchObject({ message: { _tag: "Redo" } });
      s.resolve(SendMessage, Component.noop);
      s.send(TabPlayerMessage.Synced({ view: view({ online: false }) }));
      s.send(key("z", { meta: true }));
      s.sent(ToastProvider, notice("Offline: that needs the server", true));
    }).pipe(Effect.scoped, Effect.runPromise));

  test("a step in the history is a jump, sent to the server", () =>
    Effect.gen(function* () {
      const s = yield* start();

      s.send(key("h", { meta: true, shift: true }));
      expect(s.model.popup).toBe("history");
      s.send(TabPlayerMessage.ClickedLogEntry({ seq: 1 }));
      expect(argsOf(s, "connection/SendMessage")).toMatchObject({
        message: { _tag: "JumpTo", seq: 1 },
      });
      s.resolve(SendMessage, Component.noop);
    }).pipe(Effect.scoped, Effect.runPromise));

  test("edit as text: the passage's text, applied as ops, or why it doesn't read", () =>
    Effect.gen(function* () {
      const s = yield* start();

      s.send(TabPlayerMessage.DraggedSelection({ range: { from: 4, to: 7 } }));
      s.send(TabPlayerMessage.RequestedOpenTextPopover());
      expect(s.model.text.text).toBe(secondSpan ? (formatText(piece, secondSpan) ?? "") : "");
      s.send(TabPlayerMessage.UpdatedText({ text: "3/6 r r r |" }));
      s.send(TabPlayerMessage.ClickedApplyText());
      expect(s.model.text.error).toContain("note value");
      s.send(TabPlayerMessage.UpdatedText({ text: "q @G7 3/6 r r r |" }));
      s.send(TabPlayerMessage.ClickedApplyText());
      expect(argsOf(s, "connection/SubmitOps")).toMatchObject({
        label: "Edited m. 2 as text",
        ops: [{ _tag: "ReplaceBeats", measure: second!.id }],
      });
      expect(s.model.popup).toBeNull();
      s.resolve(SubmitOps, Component.noop);
    }).pipe(Effect.scoped, Effect.runPromise));

  test("a tuning preset is a SetProps op: the pitches stay", () =>
    Effect.gen(function* () {
      const s = yield* start();

      s.send(TabPlayerMessage.ClickedTuningPreset({ notes: "E B G D A D" }));
      expect(argsOf(s, "connection/SubmitOps")).toEqual({
        label: "Tuned to E B G D A D",
        ops: [{ _tag: "SetProps", tuning: [64, 59, 55, 50, 45, 38] }],
      });
      s.resolve(SubmitOps, Component.noop);
    }).pipe(Effect.scoped, Effect.runPromise));

  test("asking with no agent connected opens the Agent tab, on how to connect one", () =>
    Effect.gen(function* () {
      const s = yield* start();

      s.send(TabPlayerMessage.ClickedAsk());
      s.send(TabPlayerMessage.UpdatedAskText({ text: "make it bebop" }));
      s.send(TabPlayerMessage.PressedAskKey({ key: "Enter" }));
      expect(argsOf(s, "connection/SendMessage")).toMatchObject({
        message: { _tag: "Say", text: "make it bebop" },
      });
      expect(s.model.side).toMatchObject({ open: true, tab: "agent" });
      expect(s.model.notes).toEqual([]);
      s.resolve(SendMessage, Component.noop);
    }).pipe(Effect.scoped, Effect.runPromise));

  test("takes: → auditions the passage's take in place, Enter keeps it", () =>
    Effect.gen(function* () {
      const take = {
        id: TakeId.make("t1"),
        span: secondSpan ?? {
          from: { measure: second!.id, at: "end" as const },
          to: { measure: second!.id, at: "end" as const },
        },
        measures: ok(readText("q @G7 5/4 r r r |", piece.tuning)),
        label: "Bebop",
        author: "agent",
        created: 0,
      };
      const s = yield* start({ takes: [take] });

      s.send(TabPlayerMessage.DraggedSelection({ range: { from: 5, to: 5 } }));
      s.send(key("ArrowRight"));
      expect(s.model.audition).toBe(take.id);
      s.resolve(ControlPlayer, Component.noop).resolve(ControlPlayer, Component.noop);
      // Editing waits while a take is on audition.
      s.send(key("="));
      s.sent(ToastProvider, notice("Keep the take or press Esc, then edit"));
      s.send(key("Enter"));
      expect(argsOf(s, "connection/SendMessage")).toMatchObject({
        message: { _tag: "KeepTake", take: "t1" },
      });
      expect(s.model.audition).toBeNull();
      s.resolve(SendMessage, Component.noop);
    }).pipe(Effect.scoped, Effect.runPromise));
});

describe("the study view", () => {
  test("opening a measure loops it and jumps into it, and closing gives back the loop from before", () =>
    Effect.gen(function* () {
      const s = yield* start();

      s.send(TabPlayerMessage.ToggledLoop({ measure: 0 }));
      settle(s);
      const before = s.model.loop;
      expect(before).not.toBeNull();

      s.send(TabPlayerMessage.ClickedStudyMeasure({ measure: 1 }));
      const asked = settle(s);
      expect(s.model.study).not.toBeNull();
      expect(s.model.studyLoop).toEqual(before);
      expect(s.model.loop).toEqual(s.model.study);
      expect(asked.map(({ name, args }) => [name, args])).toMatchObject([
        ["playback/ControlPlayer", { control: { _tag: "SetLoop" } }],
        ["playback/ControlPlayer", { control: { _tag: "Seek" } }],
        ["WriteStudyAddress", { hash: "#m2" }],
      ]);

      s.send(TabPlayerMessage.ClosedStudy());
      settle(s);
      expect(s.model.study).toBeNull();
      expect(s.model.loop).toEqual(before);
    }).pipe(Effect.scoped, Effect.runPromise));

  test("stepping moves the loop with it and keeps the loop to give back", () =>
    Effect.gen(function* () {
      const s = yield* start();

      s.send(TabPlayerMessage.ClickedStudyMeasure({ measure: 0 }));
      settle(s);
      s.send(TabPlayerMessage.ClickedStudyNote({ beat: 1, string: 5 }));
      expect(s.model.studyNote).toEqual({ beat: 1, string: 5 });
      s.send(
        TabPlayerMessage.PressedKey({
          key: "ArrowRight",
          shift: false,
          ctrl: false,
          meta: false,
          alt: false,
        }),
      );
      settle(s);
      expect(s.model.study).toEqual(secondSpan ?? null);
      expect(s.model.loop).toEqual(s.model.study);
      expect(s.model.studyNote).toBeNull();
      expect(s.model.studyLoop).toBeNull();
      // There is no measure after the last.
      s.send(TabPlayerMessage.SteppedStudy({ by: 1 }));
      expect(s.pending).toHaveLength(0);

      s.send(key("Escape"));
      settle(s);
      expect(s.model.study).toBeNull();
      expect(s.model.loop).toBeNull();
    }).pipe(Effect.scoped, Effect.runPromise));

  test("Enter opens the selection, and the address reopens it after a reload", () =>
    Effect.gen(function* () {
      const s = yield* start();

      s.send(TabPlayerMessage.DraggedSelection({ range: { from: 4, to: 7 } }));
      s.send(key("Enter"));
      const asked = settle(s);
      expect(s.model.study).toEqual(secondSpan ?? null);
      expect(asked.at(-1)?.args).toMatchObject({ hash: "#m2" });

      s.send(TabPlayerMessage.ClosedStudy());
      settle(s);
      s.send(TabPlayerMessage.ReadStudyAddress({ from: 0, to: 1 }));
      expect(settle(s).at(-1)?.args).toMatchObject({ hash: "#m1-2" });
      expect(s.model.study).not.toBeNull();
    }).pipe(Effect.scoped, Effect.runPromise));
});

describe("the sidebar", () => {
  test("a tab opens it, the fold button folds it, and its tab is kept", () =>
    Effect.gen(function* () {
      const s = yield* start();

      expect(s.model.side).toMatchObject({ open: true, tab: "harmony" });
      s.send(TabPlayerMessage.ClickedCollapseSide());
      expect(s.model.side.open).toBe(false);
      s.send(TabPlayerMessage.ClickedSideTab({ tab: "practice" }));
      expect(s.model.side).toMatchObject({ open: true, tab: "practice" });
    }).pipe(Effect.scoped, Effect.runPromise));

  test("in a narrow window it starts closed, and Esc closes the sheet", () =>
    Effect.gen(function* () {
      const s = yield* start();
      const win = globalThis as { innerWidth?: number };

      win.innerWidth = 800;
      try {
        s.send(
          TabPlayerMessage.RestoredSidebar({
            side: { open: true, width: 340, tab: "harmony", shapes: false },
          }),
        );
        expect(s.model.side.open).toBe(false);
        s.send(TabPlayerMessage.ClickedSideTab({ tab: "practice" }));
        expect(s.model.side.open).toBe(true);
        s.send(key("Escape"));
        expect(s.model.side.open).toBe(false);
      } finally {
        delete win.innerWidth;
      }
    }).pipe(Effect.scoped, Effect.runPromise));

  test("dragging its edge sets the width between 280 and 520, and what was kept comes back", () =>
    Effect.gen(function* () {
      const s = yield* start();

      s.send(TabPlayerMessage.DraggedSideEdge({ width: 400.4 }));
      expect(s.model.side.width).toBe(400);
      s.send(TabPlayerMessage.DraggedSideEdge({ width: 90 }));
      expect(s.model.side.width).toBe(280);
      s.send(TabPlayerMessage.DraggedSideEdge({ width: 900 }));
      expect(s.model.side.width).toBe(520);

      s.send(
        TabPlayerMessage.RestoredSidebar({
          side: { open: false, width: 300, tab: "agent", shapes: false },
        }),
      );
      expect(s.model.side).toEqual({ open: false, width: 300, tab: "agent", shapes: false });
      expect(s.model.restored).toBe(true);
    }).pipe(Effect.scoped, Effect.runPromise));

  test("the chord shapes fold away, and stay folded", () =>
    Effect.gen(function* () {
      const s = yield* start();

      expect(s.model.side.shapes).toBe(false);
      s.send(TabPlayerMessage.ToggledSideShapes());
      expect(s.model.side.shapes).toBe(true);
      s.send(TabPlayerMessage.ToggledSideShapes());
      expect(s.model.side.shapes).toBe(false);

      s.send(
        TabPlayerMessage.RestoredSidebar({
          side: { open: true, width: 340, tab: "harmony", shapes: true },
        }),
      );
      expect(s.model.side.shapes).toBe(true);
    }).pipe(Effect.scoped, Effect.runPromise));

  test("S opens the study view on the measure the Harmony tab follows: the one playing, else the cursor's, else the first", () =>
    Effect.gen(function* () {
      const s = yield* start();

      s.send(key("s"));
      settle(s);
      expect(s.model.study).not.toBeNull();
      s.send(key("s"));
      settle(s);
      expect(s.model.study).toBeNull();

      // Playing in the second measure (beats 4 to 7).
      s.send(TabPlayerMessage.MovedStudyBeat({ beat: 5, cursor: 5 }));
      s.send(key("s"));
      settle(s);
      expect(s.model.study).toEqual(secondSpan ?? null);
      s.send(key("Escape"));
      settle(s);

      // Stopped with the cursor in it.
      s.send(TabPlayerMessage.MovedStudyBeat({ beat: null, cursor: 6 }));
      s.send(key("s"));
      settle(s);
      expect(s.model.study).toEqual(secondSpan ?? null);
    }).pipe(Effect.scoped, Effect.runPromise));
});

describe("the Practice tab", () => {
  test("a note label replaces the label highlights and leaves the others", () =>
    Effect.gen(function* () {
      const s = yield* start();

      s.send(TabPlayerMessage.ClickedAddLayer({ id: "chord-tones" }));
      s.send(TabPlayerMessage.ChoseNoteLabels({ labels: "degrees" }));
      expect(s.model.layers.map(({ id }) => id)).toEqual(["chord-tones", "degrees"]);
      s.send(TabPlayerMessage.ChoseNoteLabels({ labels: "positions" }));
      expect(s.model.layers.map(({ id }) => id)).toEqual(["chord-tones", "positions"]);
      s.send(TabPlayerMessage.ChoseNoteLabels({ labels: "frets" }));
      expect(s.model.layers.map(({ id }) => id)).toEqual(["chord-tones"]);
    }).pipe(Effect.scoped, Effect.runPromise));

  test("the speed slider sets the player's rate", () =>
    Effect.gen(function* () {
      const s = yield* start();

      s.send(TabPlayerMessage.MovedRateSlider({ rate: 0.75 }));
      expect(argsOf(s, "playback/ControlPlayer")).toMatchObject({
        control: { _tag: "SetRate", rate: 0.75 },
      });
      s.resolve(ControlPlayer, Component.noop);
    }).pipe(Effect.scoped, Effect.runPromise));

  test("P shows the Practice tab first, where the drills open", () =>
    Effect.gen(function* () {
      const s = yield* start();

      s.send(TabPlayerMessage.ClickedCollapseSide());
      s.send(key("p"));
      expect(s.model.side).toMatchObject({ open: true, tab: "practice" });
      s.send(key("p"));
      expect(s.model.side).toMatchObject({ open: true, tab: "practice" });
    }).pipe(Effect.scoped, Effect.runPromise));

  test("the history key opens the history beside the Practice tab", () =>
    Effect.gen(function* () {
      const s = yield* start();

      s.send(TabPlayerMessage.ClickedSideTab({ tab: "agent" }));
      s.send(key("h", { meta: true, shift: true }));
      expect(s.model).toMatchObject({ popup: "history", side: { open: true, tab: "practice" } });
    }).pipe(Effect.scoped, Effect.runPromise));
});

describe("the score driving the Harmony tab", () => {
  test("hovering a note follows it, clicking keeps it, and a click elsewhere or a new selection lets it go", () =>
    Effect.gen(function* () {
      const s = yield* start();

      s.send(TabPlayerMessage.HoveredScoreNote({ note: { beat: 5, string: 6 } }));
      expect(s.model.scoreHover).toEqual({ beat: 5, string: 6 });
      s.send(TabPlayerMessage.ClickedScoreNote({ beat: 5, string: 6 }));
      expect(s.model.studyNote).toEqual({ beat: 5, string: 6 });
      s.send(TabPlayerMessage.HoveredScoreNote({ note: null }));
      expect(s.model.scoreHover).toBeNull();

      // The measure of the note clicked is the one S opens.
      s.send(key("s"));
      settle(s);
      expect(s.model.study).toEqual(secondSpan ?? null);
      s.send(key("Escape"));
      settle(s);

      s.send(TabPlayerMessage.ClickedTab());
      expect(s.model.studyNote).toBeNull();
      s.send(TabPlayerMessage.ClickedScoreNote({ beat: 1, string: 5 }));
      s.send(TabPlayerMessage.DraggedSelection({ range: { from: 4, to: 7 } }));
      expect(s.model.studyNote).toBeNull();
    }).pipe(Effect.scoped, Effect.runPromise));
});

describe("reloading on the study view's address", () => {
  test("the first drawing seeks the player into the measures, and later ones leave it", () =>
    Effect.gen(function* () {
      const s = yield* start();

      s.send(TabPlayerMessage.ReadStudyAddress({ from: 1, to: 1 }));
      settle(s);
      s.send(TabPlayerMessage.DrewTab());
      expect(settle(s).map(({ args }) => args)).toMatchObject([
        { control: { _tag: "SetLoop" } },
        { control: { _tag: "Seek" } },
      ]);

      s.send(TabPlayerMessage.DrewTab());
      expect(settle(s).map(({ args }) => args)).toMatchObject([{ control: { _tag: "SetLoop" } }]);
    }).pipe(Effect.scoped, Effect.runPromise));
});

describe("the page's keys", () => {
  test("undo and redo are the field's while one has focus, and the piece's otherwise", () => {
    const keys = keyMessage(false, false);

    // Typing ⌘Z in a chip, the ask field or the look config takes back the typing, not the last edit.
    expect(keys(undoPress(false, true))).toBeUndefined();
    expect(keys(undoPress(true, true))).toBeUndefined();
    expect(keys(undoPress(false, false))).toEqual(key("z", { meta: true }));
    expect(keys(undoPress(true, false))).toEqual(key("z", { meta: true, shift: true }));
  });
});

describe("the study view's harmony bar", () => {
  test("a degree chip's hover is passing, its click stays and a second click lets go", () =>
    Effect.gen(function* () {
      const s = yield* start();

      s.send(TabPlayerMessage.ClickedStudyMeasure({ measure: 0 }));
      settle(s);
      s.send(TabPlayerMessage.HoveredStudyDegree({ degree: "b3" }));
      expect(s.model.studyLook.hover).toBe("b3");
      s.send(TabPlayerMessage.HoveredStudyDegree({ degree: null }));
      s.send(TabPlayerMessage.ClickedStudyDegree({ degree: "b3" }));
      s.send(TabPlayerMessage.ClickedStudyDegree({ degree: "5" }));
      expect(s.model.studyLook).toMatchObject({ hover: null, degrees: ["b3", "5"] });
      s.send(TabPlayerMessage.ClickedStudyDegree({ degree: "b3" }));
      expect(s.model.studyLook.degrees).toEqual(["5"]);
    }).pipe(Effect.scoped, Effect.runPromise));

  test("another chord starts with its own scale and degrees, and opening a measure clears them", () =>
    Effect.gen(function* () {
      const s = yield* start();

      s.send(TabPlayerMessage.ClickedStudyMeasure({ measure: 0 }));
      settle(s);
      s.send(TabPlayerMessage.ClickedStudyScale({ name: "Aeolian" }));
      s.send(TabPlayerMessage.ClickedStudyDegree({ degree: "5" }));
      s.send(TabPlayerMessage.ClickedStudyChord({ index: 1 }));
      expect(s.model.studyLook).toMatchObject({ chord: 1, scale: null, degrees: [] });
      s.send(TabPlayerMessage.ClickedStudyScale({ name: "Lydian" }));
      s.send(TabPlayerMessage.ClickedStudyMeasure({ measure: 1 }));
      settle(s);
      expect(s.model.studyLook).toMatchObject({ chord: null, scale: null, degrees: [] });
    }).pipe(Effect.scoped, Effect.runPromise));

  test("listening plays the phrase and pauses the tab", () =>
    Effect.gen(function* () {
      const s = yield* start();
      const phrase = [{ at: 0, pitches: [50, 57] }];

      s.send(TabPlayerMessage.ClickedStudyListen({ phrase }));
      expect(argsOf(s, "sound/PlayPhrase")).toMatchObject({ phrase });
      expect(argsOf(s, "playback/ControlPlayer")).toMatchObject({ control: { _tag: "Pause" } });
      s.resolve(PlayPhrase, Component.noop).resolve(ControlPlayer, Component.noop);
    }).pipe(Effect.scoped, Effect.runPromise));
});
