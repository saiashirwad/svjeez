import { describe, expect, test } from "bun:test";
import { Effect } from "effect";
import { circle, group, scene, shape, span, track } from "svjeez";
import { trace } from "svjeez/render";
import { programOf } from "../src/index.ts";

/** A function, so the scene is made inside the traced render. */
const entry = {
  default: () =>
    scene({ size: [100, 100], duration: 2, title: "Fade" }, () =>
      group([
        shape({ geometry: circle(10), fill: "#888888", opacity: track(0).to(1, span(0, 1)) }),
        shape({ geometry: circle(10), fill: "#888888", opacity: track(0).to(1, span(0, 1)) }),
      ]),
    ),
};

const render = (within?: string) => {
  const stop = trace({ within: import.meta.dir });

  try {
    const program = programOf(
      entry,
      {},
      { ids: false, reset: () => {}, ...(within !== undefined && { within }) },
    );

    return Effect.runSync(program.render());
  } finally {
    stop();
  }
};

describe("programOf", () => {
  test("with `within`, a traced render marks each element with where it was written", () => {
    const own = import.meta.path + ":";

    expect(render(import.meta.dir).svg.split('data-source="' + own)).toHaveLength(3);
    expect(render().svg).not.toContain("data-source");
  });

  test("an SVG string, or a function returning one, is passed through", () => {
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10"/></svg>';

    for (const made of [svg, () => svg]) {
      const program = programOf({ default: made }, {}, { ids: false, reset: () => {} });
      const stop = trace({ within: import.meta.dir });

      try {
        expect(Effect.runSync(program.render()).svg).toContain("<rect");
      } finally {
        stop();
      }
    }
  });
});
