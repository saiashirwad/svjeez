import { describe, expect, test } from "bun:test";
import { arrow, center, group, rect, ref, scene, shape, stack } from "svjeez";
import type { SceneElement } from "svjeez";
import { emitSvg } from "svjeez/render";
import { slot } from "../src/author/slot";
import type { Model } from "svjeez/render";

const made = (build: () => SceneElement): Model.Scene =>
  scene({ size: [200, 160], duration: 2, title: "Test" }, build);

/** The SVG on one line, without the indents. */
const flat = (out: string): string => out.replaceAll(/\n\s*/g, "");

const emitted = (build: () => SceneElement): string => flat(emitSvg(made(build)));

const fallback = shape({ geometry: rect(60, 40), fill: "#00ff00" });

const pair = [
  shape({ geometry: rect(60, 40), fill: "#00ff00" }),
  shape({ geometry: rect(20, 20), fill: "#0000ff", stroke: { paint: "#000000", width: 2 } }),
];

describe("slot()", () => {
  test("takes its width by height in a layout, and marks its group with its name and box", () => {
    const model = made(() =>
      stack({ key: "column", at: [10, 20], anchor: "top-left", gap: 5 }, [
        shape({ key: "bar", geometry: rect(30, 10), fill: "#ff0000" }),
        slot({ key: "fx", name: "fx", width: 80, height: 50 }, fallback),
      ]),
    );

    const [column] = model.root.children;
    const slotNode = column!.kind === "group" ? column!.children[1] : undefined;

    expect(slotNode?.slot).toBe("fx");
    expect([slotNode?.box.width, slotNode?.box.height]).toEqual([80, 50]);
    expect(column?.box.height).toBe(65);

    expect(flat(emitSvg(model))).toContain(
      '<g data-slot="fx" data-slot-box="10 35 80 50"><rect x="20" y="40" width="60" height="40" fill="#00FF00"/></g>',
    );
  });

  test("draws its fallback centered, and keeps its box when moved by its own at", () => {
    const out = emitted(() =>
      slot({ name: "fx", width: 100, height: 60, at: [50, 50], anchor: "center" }, fallback),
    );

    expect(out).toMatch(/<g[^>]* data-slot="fx" data-slot-box="0 20 100 60"/);
    expect(out).toContain('<rect x="20" y="30" width="60" height="40" fill="#00FF00"/>');
  });

  test("an arrow meets its edge, as at any node", () => {
    const box = ref();

    const model = made(() =>
      group([
        slot(
          {
            ref: box,
            key: "fx",
            name: "fx",
            width: 80,
            height: 40,
            at: [100, 60],
            anchor: "top-left",
          },
          fallback,
        ),
        arrow({ key: "arrow", from: [10, 80], to: box.left, stroke: { paint: "#000000" } }),
      ]),
    );

    expect(emitSvg(model)).toContain('<line x1="10" y1="80" x2="100" y2="80"');
  });

  test("is not written once and copied, even when another group draws the same", () => {
    const out = emitted(() =>
      stack({ direction: "row" }, [
        center({ width: 60, height: 40, rotate: 10 }, pair),
        slot({ name: "fx", width: 60, height: 40, rotate: 10 }, pair),
      ]),
    );

    expect(out).toMatch(/<g [^>]*data-slot="fx"[^>]*><rect /);
  });

  test("needs a name of letters, digits, - and _ that starts with a letter", () => {
    for (const name of ["", "1st", "a b", 'a"b']) {
      expect(() => emitted(() => slot({ name, width: 10, height: 10 }))).toThrow(
        "slot() needs a name of letters, digits, - and _ that starts with a letter",
      );
    }
  });

  test("needs a size above 0", () => {
    expect(() => emitted(() => slot({ name: "fx", width: 0, height: 10 }))).toThrow(
      'slot() named "fx" needs a width and a height above 0, got 0 by 10.',
    );
  });

  test("needs a name of its own", () => {
    expect(() =>
      emitted(() =>
        stack([
          slot({ name: "fx", width: 10, height: 10 }),
          group([slot({ name: "fx", width: 10, height: 10 })]),
        ]),
      ),
    ).toThrow('Two slot()s are both named "fx".');
  });

  test("a fallback larger than the box is an error", () => {
    expect(() => emitted(() => slot({ name: "fx", width: 40, height: 40 }, fallback))).toThrow(
      "is 40 wide, but its children and padding need 60.",
    );
  });
});
