import { describe, expect, test } from "bun:test";
import { Effect, Fiber, Layer, Stream } from "effect";
import { ReplicaStore } from "tab-sync/replica";
import { BLANK, exportBackup, importFile, makeScore } from "../product/local.ts";
import { LibraryStore } from "../product/store.ts";
import { practiceItem } from "./agent.ts";
import { autoName, loopLabel, loopOf, rampLabel, spanOf } from "./model.ts";
import type { Item, Spans } from "./model.ts";
import { bpmAfter, parseRamp, wrapped } from "./ramp.ts";
import type { Moment, Ramp } from "./ramp.ts";
import { PracticeStore } from "./store.ts";
import { DEFAULT_SOUND } from "../audio/settings.ts";

const ramp: Ramp = { start: 70, step: 4, every: 2, max: 80 };

describe("ramp", () => {
  test("the tempo steps every N passes and holds at the maximum", () => {
    expect([0, 1, 2, 3, 4, 5, 6, 20].map((passes) => bpmAfter(ramp, passes))).toEqual([
      70, 70, 74, 74, 78, 78, 80, 80,
    ]);
  });

  test("every pass when N is 1, and a ramp down holds at its floor", () => {
    expect(
      [0, 1, 2, 3].map((passes) => bpmAfter({ ...ramp, every: 1, max: 100, step: 10 }, passes)),
    ).toEqual([70, 80, 90, 100]);
    expect(
      [0, 1, 2, 3].map((passes) => bpmAfter({ start: 100, step: -10, every: 1, max: 80 }, passes)),
    ).toEqual([100, 90, 80, 80]);
  });

  test("a draft reads when every field is a number and the step reaches the max", () => {
    expect(parseRamp({ start: "70", step: "4", every: "2", max: "100" })).toEqual({
      start: 70,
      step: 4,
      every: 2,
      max: 100,
    });
    expect(parseRamp({ start: "70", step: "4", every: "2", max: "" })).toBeUndefined();
    expect(parseRamp({ start: "70", step: "4", every: "0", max: "100" })).toBeUndefined();
    expect(parseRamp({ start: "70", step: "4", every: "1.5", max: "100" })).toBeUndefined();
    expect(parseRamp({ start: "70", step: "0", every: "2", max: "100" })).toBeUndefined();
    expect(parseRamp({ start: "70", step: "4", every: "2", max: "60" })).toBeUndefined();
    expect(parseRamp({ start: "70", step: "-4", every: "2", max: "60" })).toBeDefined();
    expect(parseRamp({ start: "20", step: "4", every: "2", max: "100" })).toBeUndefined();
  });
});

describe("wrapped", () => {
  const loop = [8, 12] as const;
  const at = (
    time: number,
    playing = true,
    span: readonly [number, number] | null = loop,
  ): Moment => ({
    time,
    playing,
    loop: span,
  });

  test("the cursor jumping from the loop's end to its start is a pass", () => {
    expect(wrapped(at(11.98), at(8.02))).toBe(true);
    expect(wrapped(at(11.7), at(8.1))).toBe(true);
  });

  test("moving along, or stepping on a beat, is not", () => {
    expect(wrapped(at(9), at(9.02))).toBe(false);
    expect(wrapped(at(8.02), at(11.98))).toBe(false);
  });

  test("a seek back from the middle of the loop is not a pass, nor one from outside it", () => {
    expect(wrapped(at(10), at(8.1))).toBe(false);
    expect(wrapped(at(11.9), at(9))).toBe(false);
    expect(wrapped(at(20), at(8.1))).toBe(false);
  });

  test("paused, with no loop, or with the loop changed, nothing wraps", () => {
    expect(wrapped(at(11.98, false), at(8.02))).toBe(false);
    expect(wrapped(at(11.98), at(8.02, false))).toBe(false);
    expect(wrapped(at(11.98, true, null), at(8.02, true, null))).toBe(false);
    expect(wrapped(at(11.98), at(8.02, true, [8, 16]))).toBe(false);
  });

  test("a loop shorter than the window still wraps once", () => {
    const short = [4, 4.6] as const;

    expect(wrapped(at(4.55, true, short), at(4.02, true, short))).toBe(true);
    expect(wrapped(at(4.1, true, short), at(4.02, true, short))).toBe(false);
  });
});

const spans: Spans = {
  measures: [
    { start: 0, end: 2 },
    { start: 2, end: 4 },
    { start: 4, end: 6 },
  ],
  beats: [0, 1, 2, 3, 4, 5].map((n) => ({ start: n, end: n + 1 })),
};

describe("loops", () => {
  test("whole measures are stored as measures, anything else as beats", () => {
    expect(loopOf([2, 6], spans)).toEqual({ unit: "measures", from: 1, to: 2 });
    expect(loopOf([1, 4], spans)).toEqual({ unit: "beats", from: 1, to: 3 });
    expect(loopOf([2.4, 3.6], spans)).toEqual({ unit: "beats", from: 2, to: 3 });
  });

  test("a loop turns back into seconds, unless the score lost those measures", () => {
    expect(spanOf({ unit: "measures", from: 1, to: 2 }, spans)).toEqual([2, 6]);
    expect(spanOf({ unit: "beats", from: 1, to: 3 }, spans)).toEqual([1, 4]);
    expect(spanOf({ unit: "measures", from: 2, to: 3 }, spans)).toBeUndefined();
  });

  test("labels read as people say them", () => {
    expect(loopLabel({ unit: "measures", from: 8, to: 9 })).toBe("m. 9–10");
    expect(loopLabel({ unit: "measures", from: 0, to: 0 })).toBe("m. 1");
    expect(loopLabel({ unit: "beats", from: 4, to: 11 })).toBe("beats 5–12");
    expect(rampLabel(ramp)).toBe("70→80 bpm +4 / 2 passes");
    expect(autoName({ unit: "measures", from: 8, to: 9 })).toBe("m. 9–10");
    expect(autoName(null)).toBe("Whole score");
  });
});

const item = (id: string): Item => ({
  id,
  name: id,
  loop: { unit: "measures", from: 8, to: 9 },
  bpm: 70,
  sound: DEFAULT_SOUND,
  ramp,
  created: 1,
});

describe("PracticeStore", () => {
  test("items are kept per score, and an empty list forgets the score", async () => {
    const seen = await Effect.runPromise(
      Effect.gen(function* () {
        const store = yield* PracticeStore;

        yield* store.put("a", [item("x"), item("y")]);
        yield* store.put("b", [item("z")]);
        yield* store.put("b", []);

        return { a: yield* store.items("a"), b: yield* store.items("b"), all: yield* store.all };
      }).pipe(Effect.provide(PracticeStore.layer)),
    );

    expect(seen.a.map((each) => each.id)).toEqual(["x", "y"]);
    expect(seen.b).toEqual([]);
    expect(Object.keys(seen.all)).toEqual(["a"]);
  });

  test("a watcher hears the score's items now and after each change, and only that score's", async () => {
    const heard = await Effect.runPromise(
      Effect.gen(function* () {
        const store = yield* PracticeStore;
        const collected = yield* store
          .watch("a")
          .pipe(Stream.take(3), Stream.runCollect, Effect.forkChild);

        yield* Effect.yieldNow;
        yield* store.put("b", [item("other")]);
        yield* store.put("a", [item("one")]);
        yield* store.put("a", [item("one"), item("two")]);

        return (yield* Fiber.join(collected)).map((items) => items.map((each) => each.id));
      }).pipe(Effect.provide(PracticeStore.layer)),
    );

    expect(heard).toEqual([[], ["one"], ["one", "two"]]);
  });
});

const browser = Layer.mergeAll(LibraryStore.layer, ReplicaStore.layer, PracticeStore.layer);

describe("backup", () => {
  test("carries the items of the scores it holds, and restores them in another browser", async () => {
    const { id, json } = await Effect.runPromise(
      Effect.gen(function* () {
        const store = yield* PracticeStore;
        const made = yield* makeScore("One", BLANK);

        yield* store.put(made, [item("x")]);
        yield* store.put("deleted-score", [item("orphan")]);

        return { id: made, json: yield* exportBackup };
      }).pipe(Effect.provide(browser)),
    );
    const restored = await Effect.runPromise(
      Effect.gen(function* () {
        const done = yield* importFile("backup.json", json);

        return { done, items: yield* (yield* PracticeStore).all };
      }).pipe(Effect.provide(browser)),
    );

    expect(restored.done.ok).toBe(true);
    expect(Object.keys(restored.items)).toEqual([id]);
    expect(restored.items[id]?.[0]?.ramp).toEqual(ramp);
  });
});

describe("an agent's practice command", () => {
  const page = {
    doc: { score: "q 5/6 5/6 | q 5/6 5/6 | q 5/6 5/6 |" },
    sound: DEFAULT_SOUND,
    rate: 0.8,
  };
  const made = (args: Parameters<typeof practiceItem>[1]) => practiceItem(page, args);

  test("loops measures 1-based, ramps from its start and takes the preset's sound", () => {
    const result = made({
      measures: [2, 3],
      ramp: { start: 70, step: 4, every: 2, max: 100 },
      sound: "backing",
    });

    expect(result._tag).toBe("Success");
    if (result._tag === "Success") {
      expect(result.success.loop).toEqual({ unit: "measures", from: 1, to: 2 });
      expect(result.success.bpm).toBe(70);
      expect(result.success.name).toBe("m. 2–3");
      expect(result.success.sound.backing.on).toBe(true);
      expect(result.success.sound.tab.on).toBe(false);
    }
  });

  test("with nothing said it loops the whole score at the page's tempo and sound", () => {
    const result = made({});

    expect(
      result._tag === "Success" && [result.success.loop, result.success.bpm, result.success.sound],
    ).toEqual([null, 80, DEFAULT_SOUND]);
  });

  test("refuses measures the score lacks, a ramp that never gets there, and a tempo out of range", () => {
    expect(made({ measures: [2, 4] })._tag).toBe("Failure");
    expect(made({ measures: [3, 2] })._tag).toBe("Failure");
    expect(made({ ramp: { start: 70, step: 4, every: 2, max: 60 } })._tag).toBe("Failure");
    expect(made({ bpm: 400 })._tag).toBe("Failure");
  });
});
