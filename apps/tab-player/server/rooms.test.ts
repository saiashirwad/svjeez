import { afterAll, describe, expect, test } from "bun:test";
import { Effect, Layer, ManagedRuntime, Result } from "effect";
import { MeasureId, ZERO } from "../model/piece.ts";
import { Rooms } from "./rooms.ts";
import { Store } from "./store.ts";

const runtime = ManagedRuntime.make(Rooms.layer.pipe(Layer.provideMerge(Store.layer(":memory:"))));
const run = <A, E>(effect: Effect.Effect<A, E, Rooms | Store>) => runtime.runPromise(effect);

afterAll(() => runtime.dispose());

const you = { author: "you", tab: "t1" };

describe("rooms", () => {
  test("an empty library starts with the demo piece", async () => {
    const pieces = await run(
      Effect.gen(function* () {
        return yield* (yield* Rooms).list;
      }),
    );
    expect(pieces.map((p) => p.title).toSorted()).toEqual([
      "Fusion study",
      "Triad pairs",
      "Upper structures",
    ]);
    expect(pieces[0]?.measures).toBe(9);
  });

  test("a write is logged, stored, and a resent opId gets its entries again", async () => {
    const outcome = await run(
      Effect.gen(function* () {
        const rooms = yield* Rooms;
        const store = yield* Store;
        const [demo] = yield* rooms.list;
        const id = demo?.id ?? "";
        const { piece } = yield* rooms.open(id);
        const measure = piece.measures[0]?.id;

        if (measure === undefined) {
          return yield* Effect.die("no measure");
        }
        const plan = () =>
          Result.succeed({
            ops: [{ _tag: "SetHarmony" as const, measure, at: ZERO, chord: "Dm7" }],
            group: "g1",
          });
        const first = yield* rooms.write(id, "op-1", you, plan);
        const again = yield* rooms.write(id, "op-1", you, plan);
        const stored = yield* store.load(id);

        return { first, again, stored };
      }),
    );
    expect(outcome.first.fresh).toBe(true);
    expect(outcome.first.entries.map((e) => e.seq)).toEqual([1]);
    expect(outcome.first.entries[0]?.label).toBe("Dm7 in m. 1");
    expect(outcome.again).toEqual({ entries: outcome.first.entries, fresh: false });
    expect(outcome.stored?.seq).toBe(1);
    expect(outcome.stored?.log).toEqual([...outcome.first.entries]);
    expect(outcome.stored?.piece.measures[0]?.harmony[0]?.chord).toBe("Dm7");
  });

  test("a refused op logs nothing", async () => {
    const outcome = await run(
      Effect.gen(function* () {
        const rooms = yield* Rooms;
        const [demo] = yield* rooms.list;
        const id = demo?.id ?? "";
        const error = yield* Effect.flip(
          rooms.write(id, "op-2", you, () =>
            Result.succeed({
              ops: [{ _tag: "DeleteMeasures" as const, ids: [MeasureId.make("nope")] }],
              group: "g2",
            }),
          ),
        );

        return { error, seq: (yield* rooms.open(id)).seq };
      }),
    );
    expect(outcome.error._tag).toBe("OpRejected");
    expect(outcome.seq).toBe(1);
  });
});
