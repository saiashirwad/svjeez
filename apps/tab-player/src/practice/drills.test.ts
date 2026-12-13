import { describe, expect, test } from "bun:test";
import { Component } from "@effect/ui";
import { Story } from "@effect/ui/testing";
import { Effect } from "effect";
import { MeasureId } from "../../model/piece.ts";
import { DEFAULT_SOUND } from "../../model/sound.ts";
import { SendMessage } from "../connection/Connection.ts";
import { ControlPlayer } from "../stage/playback.ts";
import { Drills } from "./Drills.ts";
import { bpmAfter, draftAt, parseRamp, rampLabel, wrapped } from "./ramp.ts";

const span = {
  from: { measure: MeasureId.make("m1"), at: { n: 0, d: 1 } },
  to: { measure: MeasureId.make("m2"), at: "end" as const },
};
const props = {
  drills: [],
  places: [],
  passage: span,
  passageLabel: "m. 1–2",
  bpm: 100,
  sound: DEFAULT_SOUND,
  shown: true,
};

describe("the tempo ramp", () => {
  test("climbs by a step every few passes and holds at the top", () => {
    const ramp = { start: 70, step: 4, every: 2, max: 80 };

    expect([0, 1, 2, 3, 4, 6, 20].map((passes) => bpmAfter(ramp, passes))).toEqual([
      70, 70, 74, 74, 78, 80, 80,
    ]);
    expect(rampLabel(ramp)).toBe("70→80 bpm +4 / 2 passes");
  });

  test("a drill's ramp starts at 70% of the tempo and climbs to it", () => {
    expect(draftAt(100)).toEqual({ start: "70", step: "4", every: "2", max: "100" });
    expect(parseRamp(draftAt(100))).toEqual({ start: 70, step: 4, every: 2, max: 100 });
    expect(parseRamp({ start: "70", step: "0", every: "2", max: "100" })).toBeUndefined();
  });

  test("a pass is the cursor jumping from the loop's end back to its start", () => {
    const loop = [2, 4] as const;

    expect(wrapped({ time: 3.9, playing: true, loop }, { time: 2.05, playing: true, loop })).toBe(
      true,
    );
    expect(wrapped({ time: 3, playing: true, loop }, { time: 2.05, playing: true, loop })).toBe(
      false,
    );
  });
});

describe("drills", () => {
  test("P opens a drill of the passage from the tempo now; saving sends it to the server", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(Drills, props);

      s.send({ _tag: "PressedDrillKey" });
      expect(s.model.open).toBe(true);
      expect(s.model.draft).toEqual(draftAt(100));
      s.send({ _tag: "ClickedSave" });
      const sent = s.pending.find((p) => p.command.name === "connection/SendMessage");

      expect(sent?.command.args).toMatchObject({
        message: {
          _tag: "SaveDrill",
          drill: {
            span,
            name: "m. 1–2",
            tempo: { _tag: "Ramp", start: 70, step: 4, every: 2, max: 100 },
            mix: DEFAULT_SOUND,
          },
        },
      });
      s.resolve(SendMessage, Component.noop);
    }).pipe(Effect.scoped, Effect.runPromise));

  test("resuming one loops its passage at its tempo, with its mix, and starts the ramp", () =>
    Effect.gen(function* () {
      const drill = {
        id: "d1",
        span,
        name: "Bebop line",
        tempo: { _tag: "Ramp" as const, start: 60, step: 4, every: 2, max: 80 },
        mix: { ...DEFAULT_SOUND, muted: true },
        created: 0,
      };
      const s = yield* Story.make(Drills, {
        ...props,
        drills: [drill],
        places: [{ id: "d1", loop: [2, 4] as const, label: "m. 1–2", gone: false }],
      });

      s.send({ _tag: "ClickedResume", id: "d1" });
      s.emitted({ _tag: "Applied", sound: drill.mix });
      expect(s.model.active?.bpm).toBe(60);
      s.resolve(ControlPlayer, Component.noop)
        .resolve(ControlPlayer, Component.noop)
        .resolve(ControlPlayer, Component.noop);
    }).pipe(Effect.scoped, Effect.runPromise));
});
