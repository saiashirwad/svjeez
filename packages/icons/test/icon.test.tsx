import { describe, expect, test } from "bun:test";
import { Group, Stack, enter, scene, span, tokens, track } from "svjeez";
import type { SceneElement } from "svjeez";
import { jsxDEV } from "svjeez/jsx-dev-runtime";
import { SceneError, boxesOf, svg } from "svjeez/tools";
import type { Model } from "svjeez/tools";
import { Icon } from "../src/index.ts";
import type { IconData, IconProps } from "../src/index.ts";
import { check, heartFilled, rocket } from "../src/tabler.ts";

const theme = tokens({ light: { ink: "#111111" }, dark: { ink: "#EEEEEE" } });

const two: IconData = { grid: 10, kind: "outline", paths: ["M0 5h10", "M5 0v10"] };
const solid: IconData = { grid: 10, kind: "solid", paths: ["M0 0h10v10z"] };

const draws = (...children: Array<SceneElement>): Model.Scene =>
  scene({ size: [200, 100], duration: 3, title: "Icons", theme }, () => <Group>{children}</Group>);

const icon = (props: IconProps, line = 1): SceneElement =>
  jsxDEV(Icon, props, undefined, false, {
    fileName: "scene.tsx",
    lineNumber: line,
    columnNumber: 3,
  });

const thrown = (build: () => Model.Scene): SceneError => {
  try {
    build();
  } catch (error) {
    if (error instanceof SceneError) {
      return error;
    }
    throw error;
  }

  throw new Error("nothing was thrown");
};

interface Loose {
  readonly grid?: number;
  readonly kind?: string;
  readonly paths?: ReadonlyArray<string>;
}

const paths = (markup: string): Array<string> => markup.match(/<path [^>]*>/g) ?? [];
const at = (size: number) => {
  const model = draws(icon({ icon: two, color: "#111111", size, key: "i" }));
  return boxesOf(model, 0)["i"]!;
};
const placed = (where: Pick<IconProps, "at" | "offset" | "anchor">) =>
  boxesOf(draws(icon({ icon: two, color: "#111111", size: 40, key: "i", ...where })), 0)["i"]!;
const build = () => svg.emit(draws(icon({ icon: check, color: theme.ink })));
const bad = (value: Loose, text: string) =>
  // @ts-expect-error not an IconData on purpose
  expect(thrown(() => draws(icon({ icon: value, color: "#111111" }))).problem).toContain(text);

describe("Icon", () => {
  test("animated stroke widths obey the same positive-width contract as static widths", () => {
    const width = track(2).to(0, span(0, 1));
    expect(() => draws(icon({ icon: rocket, color: "#000", stroke: { width } }))).toThrow(
      "positive width",
    );
    expect(() => draws(icon({ icon: rocket, color: "#000", stroke: { width: 0 } }))).toThrow(
      "positive width",
    );
  });

  test("draws one stroked path per piece", () => {
    const markup = svg.emit(draws(icon({ icon: rocket, color: theme.ink })));

    expect(paths(markup)).toHaveLength(rocket.paths.length);
    expect(markup).toContain('stroke="var(--ink)"');
    expect(markup).toContain('stroke-width="2"');
    expect(markup).toContain('stroke-linecap="round"');
  });

  test("a solid icon is filled and takes no stroke", () => {
    const markup = svg.emit(draws(icon({ icon: heartFilled, color: "#E5453B" })));

    expect(paths(markup)).toHaveLength(1);
    expect(markup).toContain('fill="#E5453B"');
    expect(markup).not.toContain("stroke-width");

    const error = thrown(() =>
      draws(icon({ icon: heartFilled, color: "#E5453B", stroke: { width: 1 } }, 9)),
    );

    expect(error.message).toStartWith(
      "scene.tsx:9:3: <Icon> is given a stroke, but its icon is solid",
    );
  });

  test("size scales the icon from its grid", () => {
    const small = at(10);
    const big = at(40);

    expect(big.width).toBeCloseTo(small.width * 4, 3);
    expect(big.height).toBeCloseTo(small.height * 4, 3);
  });

  test("at places the drawn box, as on every node; offset places the grid square's top-left", () => {
    const byAt = placed({ at: [20, 20] });
    const byOffset = placed({ offset: [20, 20] });
    const centered = placed({ at: [100, 50], anchor: "center" });

    expect([byAt.x, byAt.y]).toEqual([20, 20]);
    expect(byOffset.x).toBeCloseTo(20 - (byOffset.width - 40) / 2, 3);
    expect(centered.x + centered.width / 2).toBeCloseTo(100, 3);
    expect(centered.y + centered.height / 2).toBeCloseTo(50, 3);
  });

  test("a layout container places an icon by the size it is drawn at", () => {
    const row = scene({ size: [200, 100], duration: 1, title: "Row", theme }, () => (
      <Stack key="row" direction="row" gap={0}>
        {icon({ icon: two, color: "#111111", size: 40, key: "a" })}
        {icon({ icon: two, color: "#111111", size: 40, key: "b" })}
      </Stack>
    ));

    const boxes = boxesOf(row, 0);

    expect(boxes["row/a"]!.width).toBeCloseTo(48, 0);
    expect(boxes["row/b"]!.x).toBeCloseTo(boxes["row/a"]!.x + boxes["row/a"]!.width, 3);
  });

  test("a draw function gets each piece's place and a draw can animate", () => {
    const seen: Array<[number, number]> = [];

    const markup = svg.emit(
      draws(
        icon({
          icon: two,
          color: "#111111",
          draw: (piece, pieces) => {
            seen.push([piece, pieces]);

            return track(0).to(1, span(0.2, 0.5).shift(piece * 0.5));
          },
        }),
      ),
    );

    expect(seen).toEqual([
      [0, 2],
      [1, 2],
    ]);
    expect(markup.match(/@keyframes/g)).toHaveLength(2);
  });

  test("an icon moves as one through the props every node takes", () => {
    const markup = svg.emit(
      draws(icon({ icon: two, color: "#111111", motion: enter(span(0, 0.5)), at: [10, 10] })),
    );

    expect(markup.match(/@keyframes/g)).toHaveLength(1);
  });

  test("the same still icon drawn several times is written once and copied", () => {
    const uses = [0, 1, 2].map((i) => icon({ icon: rocket, color: theme.ink, at: [i * 30, 0] }));

    const markup = svg.emit(draws(...uses));

    expect(markup.match(/<defs>/g)).toHaveLength(1);
    expect(markup.match(/<use /g)).toHaveLength(3);
    expect(paths(markup)).toHaveLength(rocket.paths.length);
  });

  test("icons of different colors are different definitions", () => {
    const markup = svg.emit(
      draws(icon({ icon: rocket, color: "#111111" }), icon({ icon: rocket, color: "#222222" })),
    );

    expect(paths(markup)).toHaveLength(rocket.paths.length * 2);
  });

  test("stroke merges over the default outline and scales with the icon", () => {
    const markup = svg.emit(
      draws(icon({ icon: two, color: "#111111", size: 20, stroke: { width: 3, cap: "square" } })),
    );

    expect(markup).toContain('stroke-width="6"');
    expect(markup).toContain('stroke-linecap="square"');
    expect(markup).toContain('stroke-linejoin="round"');
  });

  test("an icon is reusable across scenes", () => {
    expect(build()).toBe(build());
  });
});

describe("Icon errors", () => {
  test("a draw on a solid icon says what to do instead", () => {
    const error = thrown(() =>
      draws(icon({ icon: solid, color: "#111111", draw: track(0).to(1, span(0, 1)) }, 4)),
    );

    expect(error.node).toBe("<Icon>");
    expect(error.source).toEqual({ file: "scene.tsx", line: 4, column: 3 });
    expect(error.problem).toContain("solid");
    expect(error.fix).toContain("enter()");
  });

  test("a made-up icon is checked", () => {
    bad({ grid: 0, kind: "outline", paths: ["M0 0"] }, "grid is");
    bad({ grid: 24, kind: "line", paths: ["M0 0"] }, "kind");
    bad({ grid: 24, kind: "outline", paths: [] }, "paths");
    bad({ grid: 24, kind: "outline", paths: ["circle"] }, "paths");
    bad({}, "no icon to draw");
  });

  test("a size or stroke width that is not a positive number is named", () => {
    expect(thrown(() => draws(icon({ icon: two, color: "#111111", size: 0 }))).problem).toContain(
      "size",
    );
    expect(
      thrown(() => draws(icon({ icon: two, color: "#111111", stroke: { width: -1 } }))).problem,
    ).toContain("stroke width");
  });

  test("path data that does not parse names the icon", () => {
    const broken: IconData = { grid: 24, kind: "outline", paths: ["Mx"] };

    expect(() => draws(icon({ icon: broken, color: "#111111" }, 6))).toThrow("scene.tsx:6");
  });
});
