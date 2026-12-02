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
import { PlayVamp } from "../audio/Sound.ts";
import { spanOfBeats } from "../doc/spans.ts";
import { ControlPlayer } from "../stage/playback.ts";
import { TabPlayerMessage } from "./state.ts";
import { LoadFonts, notice, RestoreSound, TabPlayer } from "./TabPlayer.ts";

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

const start = (patch: Partial<View> = {}) =>
  Effect.gen(function* () {
    const s = yield* Story.make(TabPlayer, { pieceId: "p1" });

    s.resolve(LoadFonts, TabPlayerMessage.CompletedLoadFonts());
    s.resolve(RestoreSound, TabPlayerMessage.RestoredSound({ sound: null }));
    s.send(TabPlayerMessage.Synced({ view: view(patch) }));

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

  test("asking with no agent connected says how to connect one", () =>
    Effect.gen(function* () {
      const s = yield* start();

      s.send(TabPlayerMessage.ClickedAsk());
      s.send(TabPlayerMessage.UpdatedAskText({ text: "make it bebop" }));
      s.send(TabPlayerMessage.PressedAskKey({ key: "Enter" }));
      expect(argsOf(s, "connection/SendMessage")).toMatchObject({
        message: { _tag: "Say", text: "make it bebop" },
      });
      expect(s.model.notes[0]?.text).toContain("claude --mcp-config");
      expect(s.model.notes[0]?.text).toContain("http://localhost:5300/mcp");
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
