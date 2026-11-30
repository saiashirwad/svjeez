import { describe, expect, test } from "bun:test";
import {
  blur,
  circle,
  ease,
  font,
  group,
  line,
  linear,
  pattern,
  radial,
  rect,
  scene,
  shape,
  span,
  text,
  tokens,
  track,
} from "svjeez";
import type { SceneElement, Vec } from "svjeez";
import { drawList, placements } from "svjeez/render";
import type { DrawOp, Model } from "svjeez/render";
import { fontFixture } from "../../../fixtures/fonts";

const made = (build: () => SceneElement, duration = 4): Model.Scene =>
  scene({ size: [100, 100], duration, title: "Draw list" }, build);

const only = <K extends DrawOp["kind"]>(ops: ReadonlyArray<DrawOp>, kind: K) =>
  ops.filter((op): op is Extract<DrawOp, { kind: K }> => op.kind === kind);

const close = (actual: ReadonlyArray<number>, expected: ReadonlyArray<number>) => {
  expect(actual).toHaveLength(expected.length);
  actual.forEach((value, i) => expect(value).toBeCloseTo(expected[i] ?? Number.NaN, 6));
};

/** The stroke of a 100-long line trimmed to `trim`. */
const stroked = (trim: Vec, dash?: ReadonlyArray<number>) =>
  only(
    drawList(
      made(() =>
        shape({
          geometry: line([0, 0], [100, 0]),
          stroke: { paint: "#000000", width: 2, ...(dash && { dash }) },
          trim,
        }),
      ),
      0,
    ).ops,
    "path",
  )[0]?.stroke;

describe("drawList", () => {
  test("composes each op's matrix from its parents, its offset and its layers about the origin", () => {
    const drawn = made(() =>
      group({ offset: [0, 5] }, [
        shape({
          key: "box",
          geometry: rect(4, 4),
          fill: "#000000",
          offset: [10, 0],
          origin: "center",
          rotate: track(0).to(180, span(0, 2), { curve: ease.linear }),
        }),
      ]),
    );
    const [box] = only(drawList(drawn, 1).ops, "path");

    close(box?.matrix ?? [], [0, 1, -1, 0, 14, 5]);
    close(
      box?.matrix ?? [],
      placements(drawn, 1).find((placed) => placed.key === box?.key)?.matrix ?? [],
    );
  });

  test("wraps a faded group's children in one layer, in paint order", () => {
    const list = drawList(
      made(() =>
        group({ key: "pair", opacity: track(1).to(0, span(0, 2), { curve: ease.linear }) }, [
          shape({ key: "a", geometry: rect(4, 4), fill: "#ff0000" }),
          shape({ key: "b", geometry: circle(2), fill: "#0000ff" }),
        ]),
      ),
      1,
    );

    expect(list.ops.map((op) => [op.kind, op.key.split("/").at(-1)])).toEqual([
      ["push", "pair"],
      ["path", "a"],
      ["path", "b"],
      ["pop", "pair"],
    ]);
    expect(only(list.ops, "push")[0]?.opacity).toBeCloseTo(0.5);
  });

  test("samples a looping lane within its period", () => {
    const drawn = made(
      () =>
        shape({
          geometry: rect(4, 4),
          fill: "#000000",
          offset: track<Vec>([0, 0]).to([10, 0], span(0, 1), { curve: ease.linear }).loop(2),
        }),
      8,
    );
    const at = (t: number) => only(drawList(drawn, t).ops, "path")[0]?.matrix[4];

    expect(at(0.5)).toBeCloseTo(5);
    expect(at(4.5)).toBeCloseTo(5);
    expect(at(2.25)).toBeCloseTo(at(0.25) ?? Number.NaN);
  });

  test("reads tokens in the scheme asked for", () => {
    const theme = tokens({ light: { ink: "#ff0000" }, dark: { ink: "#00ff00" } });
    const drawn = made(() => shape({ geometry: rect(4, 4), fill: theme.ink }));
    const fill = (scheme: "light" | "dark") =>
      only(drawList(drawn, 0, { scheme }).ops, "path")[0]?.fill;

    expect(fill("light")).toEqual({ kind: "color", rgba: [1, 0, 0, 1] });
    expect(fill("dark")).toEqual({ kind: "color", rgba: [0, 1, 0, 1] });
    expect(drawList(drawn, 0).scheme).toBe("light");
  });

  test("leaves out nodes shown only in the other scheme", () => {
    const drawn = made(() =>
      group([
        shape({ key: "day", geometry: rect(4, 4), fill: "#ffffff", scheme: "light" }),
        shape({ key: "night", geometry: rect(4, 4), fill: "#000000", scheme: "dark" }),
      ]),
    );

    expect(
      drawList(drawn, 0, { scheme: "dark" }).ops.map((op) => op.key.split("/").at(-1)),
    ).toEqual(["night"]);
  });

  test("mixes a color partway through a change and folds fill opacity into it", () => {
    const list = drawList(
      made(() =>
        shape({
          geometry: rect(4, 4),
          fill: track<`#${string}`>("#ff0000").to("#0000ff", span(0, 2), { curve: ease.linear }),
          fillOpacity: 0.5,
        }),
      ),
      1,
    );

    expect(only(list.ops, "path")[0]?.fill).toEqual({ kind: "color", rgba: [0.5, 0, 0.5, 0.5] });
  });

  test("resolves gradients with their stops and a radial's squash as its matrix", () => {
    const theme = tokens({ light: { ink: "#000000" }, dark: { ink: "#ffffff" } });
    const list = drawList(
      made(() =>
        group([
          shape({
            geometry: rect(10, 10),
            fill: linear({ from: [0, 0], to: [10, 0], stops: ["#ff0000", theme.ink] }),
          }),
          shape({
            geometry: rect(10, 10),
            fill: radial({ center: [5, 5], radius: [4, 2], stops: ["#ffffff", "#000000"] }),
          }),
        ]),
      ),
      0,
      { scheme: "dark" },
    );
    const [flat, round] = only(list.ops, "path").map((op) => op.fill);

    expect(flat).toEqual({
      kind: "linear",
      from: [0, 0],
      to: [10, 0],
      stops: [
        { offset: 0, rgba: [1, 0, 0, 1] },
        { offset: 1, rgba: [1, 1, 1, 1] },
      ],
      matrix: [1, 0, 0, 1, 0, 0],
    });
    expect(round?.kind === "radial" && round.matrix).toEqual([1, 0, 0, 0.5, 0, 2.5]);
  });

  test("mixes gradients partway through a change", () => {
    const list = drawList(
      made(() =>
        shape({
          geometry: rect(10, 10),
          fill: track(linear({ from: [0, 0], to: [10, 0], stops: ["#ff0000", "#ff0000"] })).to(
            linear({ from: [0, 0], to: [0, 10], stops: ["#0000ff", "#0000ff"] }),
            span(0, 2),
            { curve: ease.linear },
          ),
        }),
      ),
      1,
    );
    const fill = only(list.ops, "path")[0]?.fill;

    expect(fill?.kind === "linear" && [fill.to, fill.stops[0]?.rgba]).toEqual([
      [5, 5],
      [0.5, 0, 0.5, 1],
    ]);
  });

  test("keeps a radial gradient's squash about its center while it moves", () => {
    const list = drawList(
      made(() =>
        shape({
          geometry: rect(10, 10),
          fill: track(radial({ center: [0, 0], radius: [4, 4], stops: ["#fff", "#000"] })).to(
            radial({ center: [0, 10], radius: [4, 2], stops: ["#fff", "#000"] }),
            span(0, 2),
            { curve: ease.linear },
          ),
        }),
      ),
      1,
    );
    const fill = only(list.ops, "path")[0]?.fill;

    expect(fill?.kind === "radial" && [fill.center, fill.matrix]).toEqual([
      [0, 5],
      [1, 0, 0, 0.75, 0, 1.25],
    ]);
  });

  test("folds a trim into the stroke's dash", () => {
    expect(stroked([0.25, 0.75])?.dash).toEqual({ array: [50, 101], offset: -25 });
    expect(stroked([0, 0.5], [10, 10])?.dash).toEqual({
      array: [10, 10, 10, 10, 10, 101],
      offset: 0,
    });
    expect(stroked([0.5, 0.5])).toBeUndefined();
  });

  test("puts a clip and a mask on the layer, the mask in the node's own frame", () => {
    const list = drawList(
      made(() =>
        shape({
          key: "masked",
          geometry: rect(10, 10),
          fill: "#000000",
          offset: [20, 0],
          clip: rect(5, 5),
          mask: shape({ key: "hole", geometry: circle(3), fill: "#ffffff", offset: [5, 5] }),
        }),
      ),
      0,
    );
    const [push] = only(list.ops, "push");

    expect(list.ops.map((op) => op.kind)).toEqual(["push", "path", "pop"]);
    expect(push?.clip?.rule).toBe("nonzero");
    expect(push?.mask?.map((op) => [op.kind, op.matrix])).toEqual([["path", [1, 0, 0, 1, 25, 5]]]);
  });

  test("carries blur as an effect on the node's layer", () => {
    const list = drawList(
      made(() => shape({ geometry: rect(4, 4), fill: "#000000", effects: [blur(3)] })),
      0,
    );

    expect(only(list.ops, "push")[0]?.effects).toEqual([{ kind: "blur", radius: 3 }]);
  });

  test("marks a pattern fill and a shader as unsupported instead of dropping them", () => {
    const tile = group([shape({ geometry: circle(1), fill: "#000000" })]);
    const drawn = made(() =>
      group([
        shape({ key: "dots", geometry: rect(10, 10), fill: pattern({ size: [4, 4], tile }) }),
        group({ key: "sky" }, [shape({ key: "fallback", geometry: rect(4, 4), fill: "#00ff00" })]),
      ]),
    );
    const [dots, sky] = drawn.root.children;
    const shaded: Model.Scene = {
      ...drawn,
      root: {
        ...drawn.root,
        children: [dots!, { ...sky!, slot: "sky", shader: { wgsl: "", size: 0, fields: [] } }],
      },
    };
    const ops = drawList(shaded, 0).ops;

    expect(
      ops.map((op) => [op.kind, op.kind === "unsupported" ? op.feature : op.key.split("/").at(-1)]),
    ).toEqual([
      ["unsupported", "fill:pattern"],
      ["unsupported", "shader"],
      ["path", "fallback"],
    ]);
  });

  test("gives text runs with their faces and the scene's font files", async () => {
    const sans = await font.load(fontFixture("ABeeZee-Regular"));
    const list = drawList(
      made(() => text({ font: sans, size: 12, fill: "#000000" }, "Hi")),
      0,
    );
    const [drawn] = only(list.ops, "text");

    expect(drawn?.runs.map((run) => [run.text, run.face.family, run.fill])).toEqual([
      ["Hi", sans.family, { kind: "color", rgba: [0, 0, 0, 1] }],
    ]);
    expect(list.fonts[0]?.faces[0]?.href).toStartWith("data:");
  });

  test("is plain JSON", async () => {
    const sans = await font.load(fontFixture("ABeeZee-Regular"));
    const list = drawList(
      made(() =>
        group({ opacity: 0.5, effects: [blur(1)] }, [
          shape({
            geometry: rect(4, 4),
            fill: linear({ from: [0, 0], to: [4, 0], stops: ["#000", "#fff"] }),
          }),
          text({ font: sans, size: 12, fill: "#000000" }, "Hi"),
        ]),
      ),
      0.5,
    );

    const json = JSON.stringify(list);

    expect(JSON.parse(json)).toEqual(list);
  });
});
