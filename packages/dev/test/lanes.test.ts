import { describe, expect, test } from "bun:test";
import { groupLanes, nameOf } from "../src/client/lanes.ts";
import { laneNames } from "../src/code.ts";
import type { LaneReport } from "svjeez/render";
import type { LaneView } from "../src/workspace.ts";

const lane = (key: string, line?: number, prop = "opacity"): LaneView => ({
  key,
  lane: prop,
  backend: "css",
  ...(line !== undefined && { source: { file: "scene.ts", line } }),
  spans: [{ start: 0, duration: 1 }],
});

const at = (name: string, line: number, column: number): LaneReport => ({
  key: "#0",
  name,
  source: { file: "scene.ts", line, column },
  lane: "rotate",
  backend: "css",
  spans: [],
});

describe("lane names", () => {
  test("a lane with an id is called by it, without the compiler's numbering", () => {
    expect(nameOf(lane("#2/take_while1#0"))).toBe("take_while1");
    expect(nameOf(lane("#2/north/bar"))).toBe("north › bar");
    expect(nameOf(lane("#2/quarter/0"))).toBe("quarter 0");
  });

  test("a lane without a key uses the renderer’s name or source line", () => {
    expect(nameOf({ ...lane("#1/#0", 3), name: "Chain()" })).toBe("Chain()");
    expect(nameOf(lane("#1", 9))).toBe("line 9");
    expect(nameOf(lane("#1"))).toBe("lane");
  });

  test("factory calls keep their map binding and component context, across line breaks", () => {
    const source = `const Chain = (n) =>
  group([
    Chain(n - 1),
    ...RAYS.map((ray) =>
      shape({ geometry: circle(ray.radius) })),
  ]);`;
    const label = laneNames("scene.ts", source);
    expect(label(at("group()", 2, 3))).toBe("Chain › group()");
    expect(label(at("Chain()", 3, 5))).toBe("Chain");
    expect(label(at("shape()", 5, 7))).toBe("ray");
  });

  test("a numeric key is qualified by its renderer name", () => {
    expect(nameOf({ ...lane("#2/0", 6), name: "ray" })).toBe("ray 0");
    expect(nameOf({ ...lane("#2/1", 7), name: "shape()" })).toBe("shape() 1");
  });

  test("repeats group under the name they share", () => {
    const groups = groupLanes([
      lane("#2/ray-0"),
      lane("#2/ray-1", undefined, "scale"),
      lane("#2/sun"),
    ]);

    expect(groups.map((group) => [group.name, group.rows.length, group.props])).toEqual([
      ["ray", 2, ["opacity", "scale"]],
      ["sun", 1, ["opacity"]],
    ]);
  });
});
