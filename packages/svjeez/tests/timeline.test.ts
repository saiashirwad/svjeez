import { describe, expect, test } from "bun:test";
import { circle, clock, enter, scene, sequence, shape, shown, span, timeline, track } from "svjeez";
import type { Vec } from "svjeez";
import { emitSvg, isLane } from "svjeez/render";
import type { Model } from "svjeez/render";

const dot = (opacity: ReturnType<typeof shown>): Model.SceneNode => {
  const model = scene({ size: [10, 10], duration: 16, title: "Shown" }, () =>
    shape({ key: "d", geometry: circle(2), fill: "#000000", opacity }),
  );
  const [node] = model.root.children;

  if (!node) {
    throw new Error("no node");
  }

  return node;
};

const keysOf = (opacity: ReturnType<typeof shown>): Array<[number, number]> => {
  const lane = dot(opacity).layers.at(-1)?.opacity;

  return isLane(lane) ? lane.keys.map((key) => [key.t, key.value]) : [];
};

const t = timeline({ type: 2.6, build: 3, packet: 2.5, measure: 2.4, done: 3 }, { gap: 0.4 });

describe("timeline()", () => {
  test("lays stages out in insertion order, with the gap between them", () => {
    expect(
      [t.type, t.build, t.packet, t.measure, t.done].map(({ start, duration }) => [
        start,
        duration,
      ]),
    ).toEqual([
      [0, 2.6],
      [3, 3],
      [6.4, 2.5],
      [9.3, 2.4],
      [12.1, 3],
    ]);
    expect(t.end).toBeCloseTo(15.1, 9);
  });

  test("a stage is a span: start, duration and end, usable where a span is", () => {
    expect(t.packet.end).toBeCloseTo(8.9, 9);

    const faded = track(0).to(1, t.packet);

    expect(faded.span).toMatchObject({ start: t.packet.start, duration: 2.5 });
    expect(t.packet.shift(1).start).toBeCloseTo(7.4, 9);
    expect(t.packet.name).toBe("packet");
  });

  test("with no gap, stages touch", () => {
    const flat = timeline({ a: 1, b: 2, c: 3 });

    expect([flat.a.start, flat.b.start, flat.c.start, flat.end]).toEqual([0, 1, 3, 6]);
  });

  test("a negative gap overlaps stages, as a crossfade wants", () => {
    const fade = timeline({ a: 3, b: 3 }, { gap: -0.5 });

    expect([fade.b.start, fade.end]).toEqual([2.5, 5.5]);
    expect(() => timeline({ a: 1, b: 1 }, { gap: -2 })).toThrow('before "a" starts');
  });

  test("an object of durations is a stage with sub-stages inside it", () => {
    const nested = timeline({ intro: 1, handle: { zoom: 1, panel: 2 }, outro: 1 }, { gap: 0.5 });

    expect(nested.handle.zoom).toMatchObject({ start: 1.5, duration: 1, name: "handle.zoom" });
    expect(nested.handle.panel).toMatchObject({ start: 3, duration: 2 });
    expect(nested.handle).toMatchObject({ start: 1.5, duration: 3.5, name: "handle" });
    expect(nested.handle.end).toBe(5);
    expect(nested.outro.start).toBe(5.5);
    expect(nested.end).toBe(6.5);
    expect(nested.handle.from(nested.handle.zoom, nested.handle.panel)).toMatchObject({
      start: 1.5,
      duration: 3.5,
    });
  });

  test("at() starts into the stage, counts back from the end when negative, and runs to the end if open", () => {
    expect(t.packet.at(0.5, 1)).toMatchObject({ start: 6.9, duration: 1 });
    expect(t.packet.at(0.5)).toMatchObject({ start: 6.9 });
    expect(t.packet.at(0.5).end).toBeCloseTo(8.9, 9);
    expect(t.packet.at(-0.5)).toMatchObject({ duration: 0.5 });
    expect(t.packet.at(-0.5).start).toBeCloseTo(8.4, 9);
    expect(t.packet.at(-1, 0.25).start).toBeCloseTo(7.9, 9);
    expect(() => t.packet.at(3)).toThrow("packet.at(3) starts outside the stage");
    // a plain span has at() too, with the same meaning
    const plain = span(2, 4);

    expect(plain.at(1, 1)).toMatchObject({ start: 3, duration: 1 });
    expect(plain.at(-1)).toMatchObject({ start: 5, duration: 1 });
    expect(plain.at(1).end).toBe(6);
    expect(() => plain.at(5)).toThrow("span.at(5) starts outside the span");
    expect(() => t.packet.at(-3)).toThrow("starts outside the stage");
  });

  test("from() spans the start of the first to the end of the second", () => {
    const whole = t.from(t.type, t.done);

    expect(whole).toMatchObject({ start: 0 });
    expect(whole.end).toBeCloseTo(t.end, 9);
    expect(() => t.from(t.done, t.type)).toThrow("which is before it");
  });

  test("a bad plan says what to change", () => {
    expect(() => timeline({})).toThrow("needs at least one stage");
    expect(() => timeline({ a: 0 })).toThrow('the stage "a" to last a positive number of seconds');
    expect(() => timeline({ a: 1 }, { gap: Number.NaN })).toThrow("needs a finite gap");
    expect(() => timeline({ end: 1 })).toThrow('can\'t name a stage "end"');
    expect(() => timeline({ "a b": 1 })).toThrow("can't name a stage");
    expect(() => timeline({ a: { from: 1 } })).toThrow('can\'t name a stage "a.from"');
    expect(() => timeline({ a: {} })).toThrow('needs at least one stage inside "a"');
  });
});

describe("shown()", () => {
  test("is 0 before, fades to 1 at the start and back to 0 at the end of a stage", () => {
    const ends = timeline({ a: 1, b: 3 });

    expect(keysOf(shown(ends.b))).toEqual([
      [0, 0],
      [1, 0],
      [1.3, 1],
      [3.7, 1],
      [4, 0],
      [16, 0],
    ]);
  });

  test("takes a fade, kept inside the span", () => {
    const ends = timeline({ a: 1, b: 3 });

    expect(keysOf(shown(ends.b, { fade: 0.2 })).slice(1, 5)).toEqual([
      [1, 0],
      [1.2, 1],
      [3.8, 1],
      [4, 0],
    ]);
    expect(keysOf(shown(ends.a, { fade: 5 })).slice(0, 3)).toEqual([
      [0, 0],
      [0.5, 1],
      [1, 0],
    ]);
  });

  test("shows through several disjoint spans, in any order", () => {
    const keys = keysOf(shown([t.done, t.type], { fade: 0.2 }));

    expect(
      keys.filter(([, value]) => value === 1).map(([time]) => Math.round(time * 10) / 10),
    ).toEqual([0.2, 2.4, 12.3, 14.9]);
  });

  test("refuses overlapping spans and an empty list", () => {
    expect(() => shown([t.type, t.type])).toThrow("needs disjoint spans");
    expect(() => shown([])).toThrow("needs at least one span");
    expect(() => shown(t.type, { fade: -1 })).toThrow("needs a fade of 0 or more");
  });
});

const made = (options: Partial<Parameters<typeof scene>[0]> = {}) =>
  scene({ size: [10, 10], title: "Stages", ...options }, () =>
    sequence({ when: span(0, 1) }, shape({ geometry: circle(1), fill: "#000000" })),
  );

describe("scene({ timeline })", () => {
  test("sets the loop length to the timeline's end and keeps the stages for the CLI", () => {
    const model = made({ timeline: t });

    expect(model.duration).toBe(t.end);
    expect(model.stages?.map((stage) => stage.name)).toEqual([
      "type",
      "build",
      "packet",
      "measure",
      "done",
    ]);
  });

  test("keeps sub-stages under dotted names", () => {
    const nested = timeline({ intro: 1, handle: { zoom: 1, panel: 2 } });

    expect(made({ timeline: nested }).stages?.map((stage) => stage.name)).toEqual([
      "intro",
      "handle",
      "handle.zoom",
      "handle.panel",
    ]);
  });

  test("duration and timeline together is an error that says which to drop", () => {
    expect(() => made({ timeline: t, duration: 4 })).toThrow(
      "scene() takes a timeline or a duration, not both",
    );
    expect(made({ duration: 4 }).duration).toBe(4);
    expect(() => made({ timeline: { end: 4 } })).toThrow("scene() needs timeline from timeline()");
  });

  test("still takes a stage: the moment just before it ends", () => {
    expect(made({ timeline: t, still: t.measure }).still).toBeCloseTo(t.measure.end - 0.01, 9);
    expect(made({ timeline: t, still: 2 }).still).toBe(2);
    expect(made({ timeline: t, still: false }).still).toBeUndefined();
    expect(() => made({ timeline: t, still: timeline({ x: 1 }).x })).toThrow(
      "still to be a stage of the timeline it was given",
    );
  });
});

const emitted = (speed?: number): string =>
  emitSvg(
    scene(
      {
        size: [100, 100],
        timeline: timeline({ a: 2, b: 2 }),
        title: "Speed",
        ...(speed && { speed }),
      },
      () => [
        shape({
          key: "d",
          geometry: circle(4),
          fill: "#000000",
          at: track<Vec>([0, 0]).to([10, 0], span(0, 2)).loop(2),
        }),
        sequence(
          { clock: clock("c", span(1, 1)) },
          shape({ key: "e", geometry: circle(2), fill: "#000000", motion: enter(span(0, 0.5)) }),
        ),
      ],
    ),
  );

describe("scene({ speed })", () => {
  test("scales the loop, a sub-loop and the reduced-motion still alike", () => {
    expect(emitted()).toContain("animation-duration:4s");
    expect(emitted()).toContain("animation-duration:2s}");

    const fast = emitted(2);

    expect(fast).toContain("animation-duration:2s");
    expect(fast).toContain("animation-duration:1s}");
    expect(fast).toContain("animation-delay:-1.7s");
    expect(fast).toContain('data-playback-rate="2"');
  });

  test("a clock still counts its own scene seconds, which the page driver divides by the rate", () => {
    expect(emitted(2)).toContain('data-clock-over="1"');
  });

  test("leaves a scene at speed 1 as it was", () => {
    expect(emitted(1)).toBe(emitted());
    expect(emitted()).not.toContain("data-playback-rate");
  });

  test("needs a positive, finite speed", () => {
    for (const speed of [0, -1, Infinity, Number.NaN]) {
      expect(() => scene({ size: [1, 1], duration: 1, title: "Speed", speed }, () => [])).toThrow(
        "scene() needs a positive speed",
      );
    }
  });
});
