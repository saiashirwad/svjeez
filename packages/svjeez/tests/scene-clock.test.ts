import { describe, expect, test } from "bun:test";
import {
  circle,
  clock,
  enter,
  font,
  group,
  line,
  linear,
  morph,
  rect,
  scene,
  sequence,
  shape,
  span,
  stack,
  text,
  track,
} from "svjeez";
import type { Child, Paint, SceneElement } from "svjeez";
import { emitSvg } from "svjeez/render";
import type { Model } from "svjeez/render";
import { fontFixture } from "../../../fixtures/fonts";

const space = font.family(
  await font.load(fontFixture("SpaceMono-Regular")),
  await font.load(fontFixture("SpaceMono-Bold")),
);

const made = (build: () => Child, duration = 4): Model.Scene =>
  scene({ size: [200, 100], duration, title: "Test" }, build);

const emitted = (build: () => Child): string => emitSvg(made(build));

const unmarked = (out: string): string => out.replaceAll(/ data-clock[a-z-]*="[^"]*"/g, "");

const open = clock("open", span(0.5, 0.4));

const card = (key: string) =>
  shape({ key, geometry: rect(20, 20), fill: "#ff0000", motion: enter(span(0, 0.4)) });

describe("clock()", () => {
  test("is a value with a name, a start and a length", () => {
    expect(open).toMatchObject({ name: "open", start: 0.5, duration: 0.4 });
  });

  test("needs a name that is an identifier and a span with a length", () => {
    expect(() => clock("", span(0, 1))).toThrow("starts with a letter");
    expect(() => clock("1st", span(0, 1))).toThrow("starts with a letter");
    expect(() => clock("a b", span(0, 1))).toThrow("starts with a letter");
    // @ts-expect-error a clock needs a span with a length
    expect(() => clock("open", span(1))).toThrow('clock("open") needs the span it plays at');
    expect(() => clock("open", span(1, 0))).toThrow("needs a positive duration");
  });
});

describe("sequence({ clock })", () => {
  test("takes when or clock, and exactly one of them", () => {
    // @ts-expect-error neither when nor clock is a type error as well as a runtime one
    expect(() => made(() => sequence({}, [card("a")]))).toThrow(
      "sequence() takes { when: span(start, duration) }",
    );
    expect(() =>
      made(() =>
        // @ts-expect-error both when and clock is a type error as well as a runtime one
        sequence({ when: span(0, 1), clock: open }, [card("a")]),
      ),
    ).toThrow("sequence() takes when or clock, not both");
    expect(() => made(() => sequence({ clock: { name: "x", start: 0, duration: 1 } }))).toThrow(
      "with a clock from clock(name, span(start, duration))",
    );
  });

  test("lowers like the same when, apart from the attributes that mark the clock", () => {
    const clocked = emitted(() =>
      sequence({ clock: open }, [
        card("a"),
        group({ key: "g", motion: enter(span(0.1, 0.2)) }, [
          shape({ geometry: circle(5), fill: "#00ff00" }),
        ]),
      ]),
    );

    const timed = emitted(() =>
      sequence({ when: span(0.5, 0.4) }, [
        card("a"),
        group({ key: "g", motion: enter(span(0.1, 0.2)) }, [
          shape({ geometry: circle(5), fill: "#00ff00" }),
        ]),
      ]),
    );

    expect(clocked).toContain('data-clock="open"');
    expect(unmarked(clocked)).toBe(timed);
  });

  test("marks the outermost element of each top node with the name, absolute start and length", () => {
    const out = emitted(() =>
      sequence({ when: span(1) }, [sequence({ clock: open }, [card("a")]), card("b")]),
    );

    expect(out.match(/data-clock/g)).toHaveLength(3);
    expect(out).toMatch(/<rect[^>]* data-clock="open" data-clock-at="1.5" data-clock-over="0.4"/);
  });

  test("marks a group that would otherwise vanish into its children", () => {
    const out = emitted(() =>
      sequence({ clock: open }, [
        group([
          shape({ geometry: rect(5, 5), fill: "#000000", motion: enter(span(0, 0.4)) }),
          shape({
            geometry: rect(5, 5),
            fill: "#000000",
            at: [10, 0],
            anchor: "top-left",
            motion: enter(span(0, 0.4)),
          }),
        ]),
      ]),
    );

    expect(out).toMatch(/<g data-clock="open" data-clock-at="0.5" data-clock-over="0.4" fill=/);
  });

  test("keeps the clock of a group whose only child is lifted into it", () => {
    const out = emitted(() =>
      sequence({ clock: open }, [
        group({ at: [10, 10], anchor: "top-left" }, [
          shape({ geometry: rect(5, 5), fill: "#000000", motion: enter(span(0, 0.4)) }),
        ]),
      ]),
    );

    expect(out.match(/data-clock="open"/g)).toHaveLength(1);
  });

  test("leaves a node's own parent out of the clock", () => {
    const out = emitted(() =>
      group({ motion: enter(span(0, 1)) }, [sequence({ clock: open }, [card("a")])]),
    );

    expect(out).toMatch(/<g[^>]*class="[^"]*"[^>]*>\s*<rect[^>]* data-clock="open"/);
    expect(out.match(/data-clock="open"/g)).toHaveLength(1);
  });

  test("one clock can drive two sequences, each marked with where it plays", () => {
    const out = emitted(() => [
      sequence({ clock: open }, [card("a")]),
      sequence({ when: span(2) }, [sequence({ clock: open }, [card("b")])]),
    ]);

    expect(out).toContain('data-clock-at="0.5"');
    expect(out).toContain('data-clock-at="2.5"');
  });

  test("marks the definitions a clocked node animates, and not the ones another node shares", () => {
    const from = linear({ from: [0, 0], to: [20, 0], stops: ["#000000", "#ff0000"] });
    const to = linear({ from: [0, 0], to: [20, 0], stops: ["#000000", "#00ff00"] });
    const fill = track<Paint>(from).to(to, span(0, 0.4));

    const out = emitted(() => [
      sequence({ clock: open }, [shape({ geometry: rect(20, 20), fill })]),
      shape({ geometry: rect(20, 20), fill: from }),
    ]);

    expect(out.match(/<linearGradient/g)).toHaveLength(2);
    expect(out).toMatch(/<linearGradient[^>]* data-clock="open" data-clock-at="0.5"/);
    expect(out.match(/data-clock="open"/g)).toHaveLength(2);
  });

  test("marks the clip a clocked node is cut by", () => {
    const out = emitted(() =>
      sequence({ clock: open }, [
        shape({
          geometry: rect(20, 20),
          fill: "#000000",
          clip: track(circle(2)).to(circle(10), span(0, 0.4)),
        }),
      ]),
    );

    expect(out).toMatch(/<clipPath[^>]* data-clock="open"/);
  });

  test("keeps the clock on its nodes through layout and morphs", () => {
    const model = made(() =>
      sequence({ when: span(1) }, [
        sequence({ clock: open }, [
          stack({ key: "row", direction: "row", gap: 4 }, [card("a"), card("b")]),
          morph(
            shape({ key: "m", geometry: rect(10, 10), fill: "#000000" }),
            shape({ key: "m", geometry: rect(20, 10), fill: "#000000" }),
            span(0, 0.4),
          ),
        ]),
      ]),
    );

    const mark = { name: "open", start: 1.5, duration: 0.4 };

    expect(model.root.children.map((node) => [node.key, node.clock])).toEqual([
      ["row", mark],
      ["m", mark],
    ]);
  });
});

describe("clocks inside clocks", () => {
  const outer = clock("body", span(0.5, 1));
  const inner = clock("eye", span(0.2, 0.4));

  const nested = (when: boolean) =>
    group({ key: "body", rotate: track(0).to(90, span(0, 1)) }, [
      when
        ? sequence({ when: span(0.2, 0.4) }, [card("eye")])
        : sequence({ clock: inner }, [card("eye")]),
    ]);

  test("each node belongs to its nearest clock and each mark is its clock's own absolute start", () => {
    const out = emitted(() => sequence({ clock: outer }, [nested(false)]));

    expect(out).toMatch(/data-clock="body" data-clock-at="0.5" data-clock-over="1"/);
    expect(out).toMatch(/data-clock="eye" data-clock-at="0.7" data-clock-over="0.4"/);
    expect(out.match(/data-clock="body"/g)).toHaveLength(1);
  });

  test("lowers like sequences nested with when, apart from the marks", () => {
    const clocked = emitted(() => sequence({ clock: outer }, [nested(false)]));
    const timed = emitted(() => sequence({ when: span(0.5, 1) }, [nested(true)]));

    expect(unmarked(clocked)).toBe(timed);
  });

  test("inner nodes keep the inner clock, and the outer clock marks the rest", () => {
    const model = made(() =>
      sequence({ clock: outer }, [
        nested(false),
        sequence({ clock: inner }, [card("direct")]),
        card("plain"),
      ]),
    );

    const marks = {
      body: { name: "body", start: 0.5, duration: 1 },
      eye: { name: "eye", start: 0.7, duration: 0.4 },
    };

    expect(model.root.children.map((node) => [node.key, node.clock])).toEqual([
      ["body", marks.body],
      ["direct", marks.eye],
      ["plain", marks.body],
    ]);
    expect(model.root.children[0]).toMatchObject({
      children: [{ key: "body/eye", clock: marks.eye }],
    });
  });

  test("a track belongs to one clock even when the clocks nest", () => {
    const grow = track(0).to(1, span(0, 0.2));

    expect(() =>
      made(() =>
        sequence({ clock: outer }, [
          shape({ key: "a", geometry: rect(5, 5), fill: "#000000", opacity: grow }),
          sequence({ clock: inner }, [
            shape({ key: "b", geometry: rect(5, 5), fill: "#000000", opacity: grow }),
          ]),
        ]),
      ),
    ).toThrow("count time on different clocks");
  });
});

const readsATrackReadOnAClockAndAnywhereElse = (...parts: Array<SceneElement>) =>
  made(() => parts.map((part, i) => group({ key: `p${i}` }, [part])));

const gAMorphAMovingGradientAndATextPath = (x: number) =>
  linear({ from: [0, 0], to: [x, 0], stops: ["#000000", "#ff0000"] });

describe("what a clock refuses", () => {
  test("a clocked sequence that runs past the clock it sits in", () => {
    const late = clock("late", span(0.2, 0.4));

    expect(() =>
      made(() => sequence({ clock: open }, [sequence({ clock: late }, [card("a")])])),
    ).toThrow(
      'A sequence({ clock: "late" }) runs until 0.6s, past the 0.4s sequence({ clock: "open" })',
    );
  });

  test("two different clocks with one name, but not one clock used twice", () => {
    expect(() =>
      made(() => [
        sequence({ clock: open }, [card("a")]),
        sequence({ clock: clock("open", span(2, 0.4)) }, [card("b")]),
      ]),
    ).toThrow('Two clocks are both named "open"');

    expect(() =>
      made(() => [sequence({ clock: open }, [card("a")]), sequence({ clock: open }, [card("b")])]),
    ).not.toThrow();
  });

  test("a track read on a clock and anywhere else, even when the offsets match", () => {
    const fade = track(0).to(1, span(0, 0.4));
    const other = clock("other", span(0.5, 0.4));

    const fading = (key: string) =>
      shape({ key, geometry: rect(5, 5), fill: "#000000", opacity: fade });

    expect(() =>
      readsATrackReadOnAClockAndAnywhereElse(
        sequence({ clock: open }, [fading("a")]),
        sequence({ when: span(0.5) }, [fading("b")]),
      ),
    ).toThrow("read the same track, but they count time on different clocks");

    expect(() =>
      readsATrackReadOnAClockAndAnywhereElse(sequence({ clock: open }, [fading("a")]), fading("b")),
    ).toThrow('the clock "open" and the scene\'s clock');

    expect(() =>
      readsATrackReadOnAClockAndAnywhereElse(
        sequence({ clock: open }, [fading("a")]),
        sequence({ clock: other }, [fading("b")]),
      ),
    ).toThrow('the clock "open" and the clock "other"');

    expect(() =>
      readsATrackReadOnAClockAndAnywhereElse(
        sequence({ clock: open }, [fading("a")]),
        sequence({ clock: open }, [fading("b")]),
      ),
    ).not.toThrow();
  });

  test("a morph, a moving gradient and a text-path start play by SMIL, which the page's clock takes over", () => {
    const out = emitted(() =>
      sequence({ clock: open }, [
        shape({
          key: "bar",
          geometry: track(rect(20, 20)).to(circle(10), span(0, 0.4)),
          fill: track<Paint>(gAMorphAMovingGradientAndATextPath(10)).to(
            gAMorphAMovingGradientAndATextPath(30),
            span(0, 0.4),
          ),
        }),
        text(
          {
            key: "word",
            font: space,
            size: 10,
            fill: "#000000",
            along: line([0, 50], [180, 50]),
            start: track(0).to(1, span(0, 0.4)),
          },
          "Hi",
        ),
      ]),
    );

    expect(out).toContain('attributeName="d"');
    expect(out).toContain('attributeName="x2"');
    expect(out).toContain('attributeName="startOffset"');
    expect(out).toMatch(/<linearGradient id="g1"[^>]*data-clock="open"/);
  });
});
