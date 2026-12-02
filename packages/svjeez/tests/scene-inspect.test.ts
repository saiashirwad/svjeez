import { describe as suite, expect, test } from "bun:test";
import {
  arrow,
  blur,
  circle,
  count,
  ease,
  enter,
  exit,
  font,
  group,
  line,
  linear,
  polygon,
  rect,
  ref,
  scene,
  shape,
  span,
  stack,
  text,
  tokens,
  track,
} from "svjeez";
import type {
  Color,
  GroupProps,
  Paint,
  SceneElement,
  ShapeProps,
  TextProps,
  Track,
  Vec,
} from "svjeez";
import { check, describe } from "svjeez/render";
import type { Code, Model, Problem } from "svjeez/render";
import { remember } from "../src/author/identity";
import { fontFixture } from "../../../fixtures/fonts";

const mono = await font.load(fontFixture("SpaceMono-Regular"));

const made = (build: () => SceneElement, duration = 4, loop = true): Model.Scene =>
  scene({ size: [200, 100], duration, title: "Test", loop }, build);

const codes = (model: Model.Scene): Array<Code> => check(model).problems.map((found) => found.code);

const only = (model: Model.Scene, code: Code): Array<Problem> =>
  check(model).problems.filter((found) => found.code === code);

const dot = (props: Partial<ShapeProps> = {}): SceneElement =>
  shape({ geometry: rect(10, 10), fill: "#FF0000", at: [20, 20], ...props });

suite("never-visible", () => {
  test("a node hidden at every time, by its opacity or its scale", () => {
    for (const hidden of [
      dot({ key: "a", opacity: 0 }),
      dot({ key: "a", scale: 0 }),
      dot({ key: "a", scale: [1, 0] }),
    ]) {
      const [found] = only(
        made(() => group([hidden])),
        "never-visible",
      );

      expect(found).toMatchObject({ key: "a", severity: "warning" });
      expect(found!.message).toStartWith('shape() "a" is never visible');
    }
  });

  test("a node that fades or grows in at some time is visible", () => {
    expect(codes(made(() => dot({ opacity: track(0).to(1, span(1, 1)) })))).not.toContain(
      "never-visible",
    );
    expect(codes(made(() => dot({ scale: track(0).to(1, span(1, 1)) })))).not.toContain(
      "never-visible",
    );
  });

  test("a group hidden at every time is reported once, not for each thing it holds", () => {
    const found = only(
      made(() =>
        group({ key: "g", opacity: 0 }, [dot(), dot({ at: [40, 20], anchor: "top-left" })]),
      ),
      "never-visible",
    );

    expect(found.map((f) => f.key)).toEqual(["g"]);
  });

  test("a shape that paints nothing: clear paint, a stroke 0 wide; no paint at all doesn't compile", () => {
    expect(() => made(() => shape({ key: "bare", geometry: rect(10, 10) }))).toThrow(
      'shape() "bare" paints nothing: it has no fill and no stroke.',
    );

    for (const node of [
      shape({ geometry: rect(10, 10), fill: "#FF000000" }),
      shape({ geometry: rect(10, 10), stroke: { paint: "#FF0000", width: 0 } }),
    ]) {
      expect(
        only(
          made(() => group([node])),
          "never-visible",
        )[0]!.message,
      ).toMatch(/never visible: it has (no fill|a fill that is fully transparent)/);
    }
  });

  test("a stroke alone, or a clear fill with a stroke, paints", () => {
    for (const node of [
      shape({ geometry: rect(10, 10), stroke: { paint: "#FF0000", width: 1 } }),
      shape({ geometry: rect(10, 10), fill: "#FF000000", stroke: { paint: "#FF0000", width: 1 } }),
    ]) {
      expect(codes(made(() => group([node])))).not.toContain("never-visible");
    }
  });

  test("a clip with no area cuts everything away; a small one doesn't", () => {
    expect(
      only(
        made(() => dot({ clip: rect(0, 10) })),
        "never-visible",
      )[0]!.message,
    ).toContain("clip");
    expect(codes(made(() => dot({ clip: rect(5, 5) })))).not.toContain("never-visible");
  });

  test("a node an opaque, still, upright rect drawn after it covers at every time", () => {
    const found = only(
      made(() =>
        group([
          dot({ key: "under" }),
          shape({ key: "cover", geometry: rect(60, 60), fill: "#FFFFFF" }),
        ]),
      ),
      "never-visible",
    );

    expect(found).toMatchObject([{ key: "under", related: [{ key: "cover" }] }]);
    expect(found[0]!.fix).toContain('"cover"');
  });

  test("covering stays silent when the cover is see-through, turned, smaller, under, rounded over it, or moving", () => {
    const near = [
      shape({ geometry: rect(60, 60), fill: "#FFFFFF80" }),
      shape({ geometry: rect(60, 60), fill: "#FFFFFF", rotate: 10 }),
      shape({
        geometry: rect(60, 60),
        fill: linear({ from: [0, 0], to: [60, 0], stops: ["#FFFFFF", "#000000"] }),
      }),
      shape({ geometry: rect(25, 25), fill: "#FFFFFF" }),
      shape({ geometry: rect(32, 32, { radius: 16 }), fill: "#FFFFFF" }),
      shape({
        geometry: rect(60, 60),
        fill: "#FFFFFF",
        at: track([0, 0]).to([100, 0], span(1, 1)),
      }),
      shape({ geometry: rect(60, 60), fill: "#FFFFFF", opacity: track(1).to(0, span(1, 1)) }),
    ];

    for (const cover of near) {
      expect(codes(made(() => group([dot(), cover])))).not.toContain("never-visible");
    }

    expect(
      codes(made(() => group([shape({ geometry: rect(60, 60), fill: "#FFFFFF" }), dot()]))),
    ).not.toContain("never-visible");
  });

  test("a node that moves out from under the cover is visible", () => {
    expect(
      codes(
        made(() =>
          group([
            dot({ at: track([20, 20]).to([150, 20], span(1, 1)), anchor: "top-left" }),
            shape({ geometry: rect(60, 60), fill: "#FFFFFF" }),
          ]),
        ),
      ),
    ).not.toContain("never-visible");
  });
});

suite("zero-size", () => {
  test("geometry with no size at any time", () => {
    expect(
      only(
        made(() => dot({ key: "a", geometry: rect(0, 10) })),
        "zero-size",
      )[0]!.message,
    ).toContain("a rect 0 by 10");
    expect(codes(made(() => dot({ geometry: circle(0) })))).toContain("zero-size");
  });

  test("geometry that grows from nothing, or a flat line, has a size", () => {
    expect(
      codes(made(() => dot({ geometry: track(rect(0, 10)).to(rect(10, 10), span(1, 1)) }))),
    ).not.toContain("zero-size");
  });
});

suite("off-canvas", () => {
  test("outside the canvas at every time is an error, with where it stays", () => {
    const [found] = only(
      made(() => dot({ key: "far", at: [300, 10], anchor: "top-left" })),
      "off-canvas",
    );

    expect(found).toMatchObject({ key: "far", severity: "error" });
    expect(found!.message).toContain("x 300 to 310");
  });

  test("something that flies in from outside is on the canvas at some time", () => {
    expect(
      codes(made(() => dot({ at: track([300, 10]).to([10, 10], span(1, 1)), anchor: "top-left" }))),
    ).not.toContain("off-canvas");
  });

  test("cut by an edge at rest is a warning that says how far", () => {
    const [found] = only(
      made(() => dot({ at: [192, 10], anchor: "top-left" })),
      "off-canvas",
    );

    expect(found).toMatchObject({ severity: "warning" });
    expect(found!.message).toContain("cut off 2 past the right edge");
  });

  test("a background that bleeds, or a shape mostly past the edge, is meant", () => {
    expect(
      codes(made(() => shape({ geometry: rect(220, 120), at: [-10, -10], fill: "#FFFFFF" }))),
    ).not.toContain("off-canvas");
    expect(codes(made(() => dot({ at: [198, 10], anchor: "top-left" })))).not.toContain(
      "off-canvas",
    );
    expect(codes(made(() => dot({ at: [190, 10], anchor: "top-left" })))).not.toContain(
      "off-canvas",
    );
  });
});

const say = (
  words: string,
  at: readonly [number, number],
  extra: Partial<TextProps> = {},
): SceneElement =>
  text({ font: mono, size: 12, fill: "#000000", at, anchor: "top-left", ...extra }, words);

const wipeOverlapStaysSilentForTwoTextsThatComplementaryClip =
  (from: number, to: number) => (w: number) =>
    polygon(
      [from === 0 ? 0 : w, 0],
      [to === 0 ? w : 200, 0],
      [to === 0 ? w : 200, 100],
      [from === 0 ? 0 : w, 100],
    );

const clipsOverlapStaysSilentForTwoTextsThatComplementaryClip = (
  shapeFn: (w: number) => ReturnType<typeof polygon>,
) => track(shapeFn(200)).to(shapeFn(0), span(1, 2), { curve: ease.linear });

suite("text", () => {
  test("text past the canvas while it rests", () => {
    const [found] = only(
      made(() => say("hello world", [150, 50])),
      "text-overflow",
    );

    expect(found!.message).toContain("past the right edge of the canvas");
    expect(codes(made(() => say("hello", [20, 50])))).not.toContain("text-overflow");
  });

  test("a line wider than the column it wraps to: one character wider than the width", () => {
    const [found] = only(
      made(() => say("W", [20, 50], { width: 2 })),
      "text-overflow",
    );

    expect(found!.message).toContain("wider than the width it wraps to");
    expect(codes(made(() => say("a long line that wraps", [20, 10], { width: 60 })))).not.toContain(
      "text-overflow",
    );
  });

  test("two texts over each other while both rest", () => {
    const found = only(
      made(() => group([say("first", [20, 50]), say("second", [24, 52])])),
      "overlap",
    );

    expect(found).toHaveLength(1);
    expect(found[0]!.related).toHaveLength(1);
  });

  test("overlap stays silent for two texts that complementary clip wipes never show in the same place", () => {
    const wiped = made(() =>
      group([
        group(
          {
            clip: clipsOverlapStaysSilentForTwoTextsThatComplementaryClip(
              wipeOverlapStaysSilentForTwoTextsThatComplementaryClip(0, 0),
            ),
          },
          say("first", [20, 50]),
        ),
        group(
          {
            clip: clipsOverlapStaysSilentForTwoTextsThatComplementaryClip(
              wipeOverlapStaysSilentForTwoTextsThatComplementaryClip(1, 1),
            ),
          },
          say("second", [24, 52]),
        ),
      ]),
    );

    expect(codes(wiped)).not.toContain("overlap");

    const unclipped = made(() =>
      group([
        group(
          {
            clip: clipsOverlapStaysSilentForTwoTextsThatComplementaryClip(
              wipeOverlapStaysSilentForTwoTextsThatComplementaryClip(0, 0),
            ),
          },
          say("first", [20, 50]),
        ),
        group(say("second", [24, 52])),
      ]),
    );

    expect(codes(unclipped)).toContain("overlap");
  });

  test("overlap stays silent for the same words, text passing by, and text hidden under a shape", () => {
    const near = [
      group([say("same", [20, 50]), say("same", [22, 50])]),
      group([
        say("first", [20, 50]),
        say("second", [24, 50], {
          at: track([200, 50]).to([-100, 50], span(0, 4)),
          anchor: "top-left",
        }),
      ]),
      group([
        say("first", [20, 50]),
        shape({ geometry: rect(100, 40), at: [10, 30], fill: "#FFFFFF" }),
        say("second", [24, 52]),
      ]),
    ];

    for (const sceneNode of near) {
      expect(codes(made(() => sceneNode))).not.toContain("overlap");
    }
  });

  test("characters the face has no glyph for are a warning that names them, and space never is", () => {
    const [found] = only(
      made(() => say("a日b", [20, 50])),
      "missing-glyph",
    );

    expect(found?.severity).toBe("warning");
    expect(found?.message).toContain('"日" (U+65E5), which Space Mono 400 has no glyph for');
    expect(codes(made(() => say("plain\ttext\u200d\ufe0f", [20, 50])))).not.toContain(
      "missing-glyph",
    );
  });
});

const onLowContrast = (fill: Paint | undefined, ink: Paint): Model.Scene =>
  made(() =>
    group([
      fill !== undefined && shape({ key: "back", geometry: rect(200, 100), fill }),
      text(
        { key: "words", font: mono, size: 12, fill: ink, at: [20, 50], anchor: "top-left" },
        "words",
      ),
    ]),
  );

const streakAMovingThinLineIsJudgedByTheBackdrop = (from: Vec, to: Vec = [200, 0]) =>
  made(() =>
    group([
      shape({ key: "sky", geometry: rect(200, 100), fill: "#000000" }),
      shape({
        key: "moon",
        geometry: rect(20, 100),
        at: [90, 0],
        fill: "#FFFFFF",
      }),
      shape({
        key: "rain",
        geometry: line([0, 0], [0, 20]),
        stroke: { paint: "#FFFFFF", width: 1 },
        at: track(from).to(to, span(0, 4)),
        anchor: "top-left",
      }),
    ]),
  );

const countingACountSDigitsRolledOutOfTheirWindow = (y: number) =>
  made(() =>
    group([
      shape({ key: "bar", geometry: rect(200, 36), fill: "#808080" }),
      remember(
        text(
          { key: "n", font: mono, size: 12, fill: "#808080", at: [20, y], anchor: "top-left" },
          count(track(179).to(70, span(0, 2))),
        ),
        { fileName: "scene.ts", lineNumber: 9, columnNumber: 3 },
      ),
    ]),
  );

suite("low-contrast", () => {
  const theme = tokens({
    light: { ink: "#111111", paper: "#FFFFFF" },
    dark: { ink: "#111111", paper: "#222222" },
  });

  test("text too close to the flat color behind it, by scheme", () => {
    const [found] = only(onLowContrast(theme.paper, theme.ink), "low-contrast");

    expect(found).toMatchObject({ key: "words", severity: "warning", related: [{ key: "back" }] });
    expect(found!.message).toContain("in the dark scheme");
    expect(found!.message).toContain("ink on paper");
  });

  test("text on a pill switched in by opacity is judged against the pill, even at the switch", () => {
    const shown = track(0).set(1, span(2));

    const model = made(() =>
      group([
        shape({ key: "back", geometry: rect(200, 100), fill: "#FFFFFF" }),
        shape({
          key: "pill",
          geometry: rect(100, 40),
          at: [10, 30],
          fill: "#000000",
          opacity: shown,
        }),
        text(
          {
            key: "words",
            font: mono,
            size: 12,
            fill: "#FFFFFF",
            at: [20, 50],
            anchor: "top-left",
            opacity: shown,
          },
          "words",
        ),
      ]),
    );

    expect(codes(model)).not.toContain("low-contrast");
  });

  test("silent on good contrast, a gradient behind, or nothing behind", () => {
    expect(codes(onLowContrast("#FFFFFF", "#000000"))).not.toContain("low-contrast");
    expect(
      codes(
        onLowContrast(
          linear({ from: [0, 0], to: [200, 0], stops: ["#777777", "#888888"] }),
          "#808080",
        ),
      ),
    ).not.toContain("low-contrast");
    expect(codes(onLowContrast(undefined, "#808080"))).not.toContain("low-contrast");
  });

  test("a moving thin line is judged by the backdrop it spends most of its time on", () => {
    expect(codes(streakAMovingThinLineIsJudgedByTheBackdrop([0, 0]))).not.toContain("low-contrast");
    expect(codes(streakAMovingThinLineIsJudgedByTheBackdrop([95, 0], [95, 0]))).toContain(
      "low-contrast",
    );
  });

  test("a count's digits rolled out of their window are not judged, and the rest are located", () => {
    expect(codes(countingACountSDigitsRolledOutOfTheirWindow(40))).not.toContain("low-contrast");

    const [found] = only(countingACountSDigitsRolledOutOfTheirWindow(2), "low-contrast");

    expect(found!.source).toEqual({ file: "scene.ts", line: 9, column: 3 });
  });

  test("silent when what is behind is two colors", () => {
    expect(
      codes(
        made(() =>
          group([
            shape({ geometry: rect(200, 100), fill: "#777777" }),
            shape({ geometry: rect(30, 100), fill: "#000000" }),
            say("words", [20, 50], { fill: "#808080" }),
          ]),
        ),
      ),
    ).not.toContain("low-contrast");
  });
});

const pinnedMovingBox = (props: Partial<GroupProps>) =>
  made(() =>
    group(props, dot({ at: track<Vec>([0, 0]).to([100, 0], span(0, 2)), anchor: "top-left" })),
  );

suite("moving-box", () => {
  test("a group pinned by at whose content moves is flagged", () => {
    const [found] = only(pinnedMovingBox({ at: [0, 0], anchor: "top-left" }), "moving-box");

    expect(found).toMatchObject({ severity: "warning" });
    expect(found!.message).toContain("100");
  });

  test("offset, or content that holds still, is not", () => {
    expect(codes(pinnedMovingBox({ at: [0, 0] }))).not.toContain("moving-box");
    expect(codes(pinnedMovingBox({}))).not.toContain("moving-box");
    expect(
      codes(
        made(() =>
          group({ at: [50, 50], anchor: "top-left" }, dot({ at: [0, 0], anchor: "top-left" })),
        ),
      ),
    ).not.toContain("moving-box");
  });
});

const lapLoopSeamOffCanvas = (on: boolean) =>
  made(() =>
    group({ at: track<Vec>([-60, 0]).to([260, 0], span(0, 4), { curve: ease.linear }) }, [
      dot({ at: [0, 20], anchor: "top-left" }),
      dot({ at: [20, 20], anchor: "top-left", opacity: 0 }),
      on && dot({ at: [200, 20], anchor: "top-left" }),
    ]),
  );

suite("loop-seam off canvas", () => {
  test("a group off canvas at both ends of the loop does not jump visibly", () => {
    expect(codes(lapLoopSeamOffCanvas(false))).not.toContain("loop-seam");
  });

  test("a visible leaf on canvas at the end still jumps", () => {
    expect(codes(lapLoopSeamOffCanvas(true))).toContain("loop-seam");
  });
});

suite("loop-seam", () => {
  test("a value that ends where it didn't start jumps, by how far in scene units", () => {
    const [found] = only(
      made(() => dot({ key: "a", at: track([0, 0]).to([50, 0], span(0, 1)), anchor: "top-left" })),
      "loop-seam",
    );

    expect(found!.message).toContain("its at moves it 50");
    expect(found!.times).toEqual([4, 0]);
  });

  test("silent when the motion comes back, plays once, loops on its own period, or the node is hidden at the seam", () => {
    const near = [
      made(() =>
        dot({
          at: track([0, 0]).to([50, 0], span(0, 1)).to([0, 0], span(2, 1)),
          anchor: "top-left",
        }),
      ),
      made(() => dot({ at: track([0, 0]).to([50, 0], span(0, 1)), anchor: "top-left" }), 4, false),
      made(() => dot({ rotate: track(0).to(360, span(0, 2), { curve: ease.linear }).loop(2) })),
      made(() => dot({ rotate: track(0).to(360, span(0, 4)) })),
      made(() =>
        dot({
          at: track([0, 0]).to([50, 0], span(0, 1)),
          anchor: "top-left",
          opacity: track(1).to(0, span(3, 0.5)),
        }),
      ),
    ];

    for (const model of near) {
      expect(codes(model)).not.toContain("loop-seam");
    }
  });
});

const countedACountSOwnStripsAndSlotsAreNot = () =>
  made(() =>
    text(
      {
        font: mono,
        size: 12,
        fill: "#808080",
        at: [20, 20],
        anchor: "top-left",
        opacity: track(0).to(1, span(1, 0.2)),
      },
      count(track(179).to(70, span(0, 0.8))),
    ),
  );

const spinASceneWhereNothingMovesAndOneWhereNothing = () =>
  dot({ rotate: track(0).to(360, span(0, 2), { curve: ease.linear }).loop(2) });

suite("timing", () => {
  test("shown at 0s, then cut out and straight back in", () => {
    const found = only(
      made(() => dot({ key: "a", opacity: track(1).to(0, span(1, 0.01)).to(1, span(1.02, 0.05)) })),
      "visible-at-zero",
    );

    expect(found).toMatchObject([{ key: "a", severity: "error" }]);
    expect(codes(made(() => dot({ opacity: track(0).to(1, span(1, 0.5)) })))).not.toContain(
      "visible-at-zero",
    );
  });

  test("a fill showing while its stroke draws in", () => {
    const stroked = { paint: "#000000", width: 2 } as const;

    expect(codes(made(() => dot({ stroke: stroked, draw: track(0).to(1, span(0, 1)) })))).toContain(
      "visible-at-zero",
    );
    expect(
      codes(
        made(() => dot({ fill: undefined, stroke: stroked, draw: track(0).to(1, span(0, 1)) })),
      ),
    ).not.toContain("visible-at-zero");
  });

  test("a value that changes before the node is first seen", () => {
    const [found] = only(
      made(() =>
        dot({
          key: "a",
          opacity: track(0).to(1, span(2, 0.5)),
          at: track([0, 0]).to([10, 0], span(0, 1)),
          anchor: "top-left",
        }),
      ),
      "wasted-motion",
    );

    expect(found!.message).toContain("at (0s to 1s) before it is first visible at 2s");
    expect(
      codes(
        made(() =>
          dot({
            opacity: track(0).to(1, span(2, 0.5)),
            at: track([0, 0]).to([10, 0], span(2, 1)),
            anchor: "top-left",
          }),
        ),
      ),
    ).not.toContain("wasted-motion");
  });

  test("a swapped text's shared fill may change while any of its values shows", () => {
    const words = track("one").to("two", span(1, 0.1)).to("three", span(2, 0.1));

    const swapped = (fill: Paint | Track<Color>) =>
      made(() => text({ font: mono, size: 12, fill, at: [10, 20], anchor: "top-left" }, words));

    expect(
      only(swapped(track<Color>("#112233").to("#445566", span(3, 0.5))), "wasted-motion"),
    ).toEqual([]);
  });

  test("a count's own strips and slots are not judged, only the motion written on the text", () => {
    expect(
      only(countedACountSOwnStripsAndSlotsAreNot(), "wasted-motion").map((p) => p.message),
    ).toEqual([]);
  });

  test("motion an attached arrow takes from its ends is not reported", () => {
    const wired = made(() => {
      const a = ref();
      const b = ref();

      return group([
        shape({
          key: "a",
          ref: a,
          geometry: rect(30, 20),
          at: [20, 30],
          fill: "#336699",
          motion: enter(span(0.2, 0.5), { from: { scale: 0 } }),
        }),
        shape({
          key: "b",
          ref: b,
          geometry: rect(30, 20),
          at: [150, 30],
          fill: "#336699",
          motion: enter(span(0.3, 0.5), { from: { scale: 0 } }),
        }),
        arrow({
          key: "link",
          from: a.right,
          to: b.left,
          stroke: { paint: "#222222" },
          motion: enter(span(2, 0.5)),
        }),
      ]);
    });

    expect(only(wired, "wasted-motion")).toEqual([]);
  });

  test("a scene where nothing moves, and one where nothing enters", () => {
    expect(
      only(
        made(() => dot()),
        "static",
      )[0]!.message,
    ).toContain("Nothing in the scene moves");
    expect(
      only(
        made(() => dot()),
        "static",
      )[0]!.fix,
    ).not.toMatch(/duration of 0\b(?! is not)/);

    expect(codes(made(spinASceneWhereNothingMovesAndOneWhereNothing, 4, false))).toContain(
      "nothing-enters",
    );
    expect(codes(made(spinASceneWhereNothingMovesAndOneWhereNothing))).not.toContain(
      "nothing-enters",
    );
    expect(
      codes(made(() => dot({ rotate: track(0).to(90, span(0, 2), { curve: ease.linear }) }))),
    ).toContain("loop-seam");
    expect(codes(made(() => dot({ opacity: track(0).to(1, span(0, 1)) })))).not.toContain(
      "nothing-enters",
    );
  });
});

const fading = (still: number | undefined) =>
  scene(
    { size: [200, 100], duration: 4, title: "Test", ...(still !== undefined && { still }) },
    () => dot({ opacity: track(1).to(0, span(3, 1)) }),
  );

suite("blank-still", () => {
  test("a still frame that lands in the final fade-out shows nothing, and the fix names an earlier moment", () => {
    const [found] = only(fading(3.99), "blank-still");

    expect(found?.severity).toBe("warning");
    expect(found?.message).toContain("shows nothing");
    expect(found?.fix).toContain("still: ");
    expect(found?.fix).toContain("t.done.at(-1)");
  });

  test("a still frame with the scene on screen stays quiet", () => {
    expect(codes(fading(2))).not.toContain("blank-still");
    expect(codes(fading(undefined))).not.toContain("blank-still");
  });

  test("a span as still means its start, so t.done.at(-1) is a moment", () => {
    expect(fading(undefined).still).toBeCloseTo(3.4, 9);
    expect(
      scene({ size: [200, 100], duration: 4, title: "Test", still: span(2, 1) }, () => dot()).still,
    ).toBe(2);
  });
});

suite("capabilities and the model alone", () => {
  test("what the SVG backend draws differently comes out in the same shape", () => {
    const model = made(() => dot({ key: "soft", effects: [blur(1)] }));

    expect(check(model).problems.filter((f) => f.code === "approximate")).toMatchObject([
      { key: "soft", severity: "warning" },
    ]);
  });

  test("findings come errors first, then warnings, then info, and are the same every time", () => {
    const model = made(() =>
      group([
        dot({ key: "far", at: [300, 10], anchor: "top-left" }),
        dot({ key: "cut", at: [192, 10], anchor: "top-left" }),
        dot({ key: "spin", rotate: track(0).to(360, span(0, 2), { curve: ease.linear }).loop(2) }),
      ]),
    );

    const found = check(model).problems;

    expect(found.map((f) => f.severity)).toEqual(
      found
        .map((f) => f.severity)
        .sort(
          (a, b) =>
            ["error", "warning", "info"].indexOf(a) - ["error", "warning", "info"].indexOf(b),
        ),
    );
    expect(check(model).problems).toEqual(found);
  });
});

const rowAStackSChildrenCarriedOverEachOtherOverlap = (offset: number) =>
  made(() =>
    stack({ key: "row", direction: "row", at: [20, 20], anchor: "top-left" }, [
      shape({ key: "a", geometry: rect(10, 10), fill: "#FF0000" }),
      shape({
        key: "b",
        geometry: rect(10, 10),
        fill: "#00FF00",
        motion: { offset: track<Vec>([0, 0]).to([offset, 0], span(1, 1)) },
      }),
    ]),
  );

const wrappedAWordWiderThanTheWidthItWrapsTo = (words: string) =>
  made(() =>
    text(
      {
        key: "t",
        font: mono,
        size: 10,
        width: 40,
        fill: "#FFFFFF",
        at: [10, 20],
        anchor: "top-left",
      },
      words,
    ),
  );

suite("what the model keeps of how the scene was written", () => {
  test("a stack's children carried over each other overlap; still ones that touch don't", () => {
    const model = rowAStackSChildrenCarriedOverEachOtherOverlap(-6);
    const row0 = model.root.children[0]!;

    expect(row0.authored?.layout).toEqual({ container: "stack", direction: "row", gap: [0, 0] });

    const [found] = only(model, "layout-overlap");

    expect(found?.key).toBe("row/a");
    expect(found?.message).toContain('overlap by up to 6 by 10 in the stack() "row"');
    expect(found?.related?.[0]?.key).toBe("row/b");
    expect(codes(rowAStackSChildrenCarriedOverEachOtherOverlap(0))).not.toContain("layout-overlap");
  });

  test("a word wider than the width it wraps to is cut, and a line that breaks at a space is not", () => {
    const model = wrappedAWordWiderThanTheWidthItWrapsTo("a measurement");

    expect(model.root.children[0]!.authored?.wrap).toEqual({ width: 40, cuts: [1] });
    expect(only(model, "word-cut")[0]?.message).toContain('"measur|ement"');
    expect(codes(wrappedAWordWiderThanTheWidthItWrapsTo("a few words"))).not.toContain("word-cut");
  });
});

suite("describe", () => {
  const model = made(() =>
    group([
      shape({ key: "back", geometry: rect(200, 100), fill: "#FFFFFF" }),
      group({ key: "row" }, [
        dot({ at: [10, 10], anchor: "top-left" }),
        dot({ at: [30, 10], anchor: "top-left" }),
        dot({ at: [50, 10], anchor: "top-left" }),
      ]),
      shape({
        key: "ball",
        geometry: circle(5),
        anchor: "center",
        fill: "#0000FF",
        at: track([20, 60]).to([120, 60], span(1, 2)),
      }),
      text(
        {
          key: "title",
          font: mono,
          size: 12,
          fill: "#000000",
          at: [20, 90],
          anchor: "top-left",
          opacity: track(0).to(1, span(0.5, 0.5)),
        },
        "A title",
      ),
    ]),
  );

  test("what shows at each time, in paint order, with what is moving it", () => {
    const { frames } = describe(model, [0, 2]);

    expect(frames[0]!.nodes.map((node) => node.key)).not.toContain("title");
    const ball = frames[1]!.nodes.find((node) => node.key === "ball")!;

    expect(ball).toMatchObject({ kind: "shape", geometry: "ellipse", fill: "#0000FF" });
    expect(ball.box.slice(1)).toEqual([55, 10, 10]);
    expect(ball.changing).toEqual([{ value: "at", from: 1, to: 3 }]);
  });

  test("the text folds repeated siblings, leaves out defaults, and says when each node shows and moves", () => {
    const { text: summary } = describe(model, [2]);

    expect(summary).toContain(
      "  row group 50×10 at 10,10\n    {#0,#1,#2} ×3 shape rect 10×10 at 10,10; 30,10; 50,10 fill #FF0000",
    );
    expect(summary).toContain("ball: shown throughout; at 1s–3s");
    expect(summary).toContain("title: shown 0.5s–end; opacity 0.5s–1s");
    expect(summary).toContain("title text");
    expect(summary).not.toContain("opacity 1");
  });

  test("times must be seconds from 0", () => {
    expect(() => describe(model, [-1])).toThrow("times in seconds from 0");
  });
});

suite("loop-seam for what enters and stays", () => {
  test("a node that enters and never leaves vanishes at the seam", () => {
    const found = only(
      made(() => group([dot({ key: "late", motion: enter(span(0.5, 0.5)) })])),
      "loop-seam",
    );

    expect(found.map((each) => [each.key, each.message])).toEqual([
      [
        "late",
        'shape() "late" enters at 0.5s and never leaves, so it vanishes when the loop starts again at 0s.',
      ],
    ]);
  });

  test("one that leaves again, or a scene that does not loop, is fine", () => {
    const fades = dot({ key: "late", motion: [enter(span(0.5, 0.5)), exit(span(3, 0.5))] });

    expect(
      only(
        made(() => fades),
        "loop-seam",
      ),
    ).toEqual([]);
    expect(
      only(
        made(() => dot({ key: "late", motion: enter(span(0.5, 0.5)) }), 4, false),
        "loop-seam",
      ),
    ).toEqual([]);
  });

  test("an arrow on a node that scales in is told why it jumps", () => {
    const found = only(
      made(() => {
        const a = ref();
        const b = ref();

        return group([
          shape({
            key: "a",
            ref: a,
            geometry: rect(30, 20),
            at: [20, 30],
            fill: "#336699",
          }),
          shape({
            key: "b",
            ref: b,
            geometry: rect(30, 20),
            at: [150, 30],
            fill: "#336699",
            motion: enter(span(0.2, 0.5), { from: { scale: 0 } }),
          }),
          arrow({ key: "link", from: a.right, to: b.left, stroke: { paint: "#222222" } }),
        ]);
      }),
      "loop-seam",
    );

    expect(found.map((each) => each.key)).toEqual(["b", "link"]);
    expect(found[1]!.message).toContain('because its ends follow shape() "b"');
  });
});

suite("describe what is drawn", () => {
  test("a stroke trimmed to nothing is not shown, and one that draws in shows from then", () => {
    const model = made(() =>
      group([
        shape({
          key: "trimmed",
          geometry: line([0, 0], [50, 0]),
          at: [10, 40],
          anchor: "top-left",
          stroke: { paint: "#222222" },
          trim: [0.5, 0.5],
        }),
        shape({
          key: "drawn",
          geometry: line([0, 0], [50, 0]),
          at: [10, 60],
          anchor: "top-left",
          stroke: { paint: "#222222" },
          trim: track<Vec>([0, 0]).to([0, 1], span(1, 1)),
        }),
      ]),
    );

    const { text: summary, frames } = describe(model, [0.5]);

    expect(summary).toContain("trimmed: never shown");
    expect(summary).toContain("drawn: shown 1s–end");
    expect(frames[0]!.nodes).toEqual([]);
  });
});
