import { describe, expect, test } from "bun:test";
import { emitSvg } from "svjeez/render";
import { heirloom, CARD_SIZE, patternOf } from "./card.ts";
import { wearOf } from "./heirloom.ts";
import type { Patch, Pt } from "./phulkari.ts";

const patches: Array<Patch> = [...patternOf("peafowl").hero, ...patternOf("peafowl").fine];
const wear = (seed: number) => wearOf({ patches, size: CARD_SIZE, seed });

/** Whether a point is in a patch, worked out afresh. */
const covered = ([x, y]: Pt, patch: Patch) =>
  patch.rings.reduce(
    (inside, ring) =>
      ring.reduce((flip, [ax, ay], i) => {
        const [bx, by] = ring[(i + 1) % ring.length]!;
        return ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax ? !flip : flip;
      }, inside),
    false,
  );

describe("heirloom", () => {
  test("a hand ages a card the same way every time, and another hand differently", () => {
    expect(wear(3)).toEqual(wear(3));
    expect(wear(3)).not.toEqual(wear(11));
  });

  test("everything is born after the cloth is new, and by its oldest", () => {
    for (const seed of [1, 3, 11, 20]) {
      const events = wear(seed);
      expect(events.length).toBeGreaterThan(40);
      expect(events.length).toBeLessThan(400);
      for (const { born } of events) {
        expect(born).toBeGreaterThan(0);
        expect(born).toBeLessThanOrEqual(1);
      }
    }
  });

  test("moth holes are in the cloth, never in the embroidery, and a darn is born after its hole", () => {
    for (const seed of [1, 3, 11, 20]) {
      const events = wear(seed);
      const holes = events.filter((e) => e.kind === "hole");
      expect(holes.length).toBeGreaterThan(0);
      for (const hole of holes) {
        const [x, y] = [hole.outline.map((p) => p[0]), hole.outline.map((p) => p[1])];
        const at: Pt = [
          (Math.min(...x) + Math.max(...x)) / 2,
          (Math.min(...y) + Math.max(...y)) / 2,
        ];
        expect(patches.some((patch) => covered(at, patch))).toBe(false);
      }
      for (const darn of events.filter((e) => e.kind === "darn")) {
        expect(holes.some((hole) => hole.born < darn.born)).toBe(true);
      }
    }
  });

  test("the layers draw, with a birth on every event", () => {
    expect(emitSvg(heirloom("fade", "peafowl", 3), { prefix: "t-" })).toStartWith("<svg");
    const svg = emitSvg(heirloom("wear", "bagh", 3), { prefix: "t-", ids: true });
    expect(svg.match(/data-svz-id="e\d+~[\d.]+~[\d.]+~[\d.]+"/g)?.length).toBeGreaterThan(40);
  });
});
