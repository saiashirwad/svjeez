import { describe, expect, test } from "bun:test";
import { createRequire } from "node:module";
import { geoContains } from "d3-geo";
import type { FeatureCollection } from "geojson";
import { Group, Shape, ease, rect, scene, span } from "svjeez";
import type { Vec } from "svjeez";
import { merge } from "topojson-client";
import type { MultiPolygon, Polygon } from "topojson-specification";
import { SceneError, boxesOf, isScene, svg } from "svjeez/tools";
import { GlobeShape, geoOrthographic, globe, night, project, sun } from "../src/index.ts";
import type { Canvas, LonLat, Topology } from "../src/index.ts";

const weightHelper = (t: { pieces: ReadonlyArray<unknown> }) => JSON.stringify(t.pieces).length;

const frameHelper = (top: number): Canvas => ({ size: [1280, 720], center: [640, top] });

const windingHelper = (ring: ReadonlyArray<Vec>, [px, py]: Vec) =>
  ring.reduce((w, [x0, y0], i) => {
    const [x1, y1] = ring[(i + 1) % ring.length]!;
    const side = (x1 - x0) * (py - y0) - (px - x0) * (y1 - y0);

    if (y0 <= py) {
      return y1 > py && side > 0 ? w + 1 : w;
    }

    return y1 <= py && side < 0 ? w - 1 : w;
  }, 0);

const world: Topology = createRequire(import.meta.url)("world-atlas/countries-110m.json");

const square: FeatureCollection = {
  type: "FeatureCollection",
  features: [
    {
      type: "Feature",
      id: "sq",
      properties: { name: "Square" },
      geometry: {
        type: "Polygon",
        coordinates: [
          [
            [0, 0],
            [0, 10],
            [10, 10],
            [10, 0],
            [0, 0],
          ],
        ],
      },
    },
  ],
};

const thrown = (run: () => void): SceneError => {
  try {
    run();
  } catch (error) {
    if (error instanceof SceneError) {
      return error;
    }
    throw error;
  }

  throw new Error("expected a SceneError");
};

const emit = (build: () => ReturnType<typeof Group>, duration = 4) =>
  svg.emit(scene({ size: [400, 300], duration, title: "geo" }, build));

test("globe lookup and riders share the enclosing clock when a turn starts late", () => {
  const earth = globe(square, { radius: 100, facing: [0, 0], turn: { by: 30, when: span(5, 4) } });
  expect(earth.facing(0)).toEqual([0, 0]);
  expect(earth.facing(5)).toEqual([0, 0]);
  expect(earth.facing(7)).toEqual([15, 0]);
  expect(earth.facing(9)).toEqual([30, 0]);

  const model = scene({ size: [400, 300], duration: 10, title: "late turn" }, () => (
    <Group key="rider" motion={earth.ride([0, 0], [30, 0], span(6, 2), { curve: ease.linear })}>
      <Shape key="marker" geometry={rect(2, 2)} fill="#000" />
    </Group>
  ));

  for (const [time, longitude] of [
    [5, 0],
    [7, 15],
    [9, 30],
  ]) {
    const marker = boxesOf(model, time)["rider/marker"];
    if (marker === undefined || marker === null) {
      throw new Error("Expected marker to be present.");
    }
    const expected = earth.locate([longitude!, 0], time!).point;
    expect(marker.x).toBeCloseTo(expected[0], 0);
    expect(marker.y).toBeCloseTo(expected[1], 0);
  }

  expect(() => earth.ride([0, 0], [30, 0], span(6, 2), { curve: ease.spring() })).not.toThrow();
  expect(() => earth.ride([0, 0], [30, 0], span(6, 0))).toThrow("positive duration");
});

describe("project", () => {
  const map = project(world, { size: [800, 400] });

  test("fits every region inside its size", () => {
    expect(map.regions.length).toBeGreaterThan(150);

    for (const region of map.regions) {
      expect(region.box.x).toBeGreaterThanOrEqual(-0.5);
      expect(region.box.y).toBeGreaterThanOrEqual(-0.5);
      expect(region.box.x + region.box.width).toBeLessThanOrEqual(800.5);
      expect(region.box.y + region.box.height).toBeLessThanOrEqual(400.5);
    }
  });

  test("finds regions by name or id, and centers them on their largest piece", () => {
    const france = map.region("France");
    const paris = map.point([2.35, 48.86]);

    expect(map.region(france.id)).toBe(france);
    expect(Math.hypot(france.center[0] - paris[0], france.center[1] - paris[1])).toBeLessThan(20);
  });

  test("routes run from one place to the other", () => {
    const from = map.point([-0.13, 51.51]);
    const to = map.point([151.21, -33.87]);
    const route = map.route([-0.13, 51.51], [151.21, -33.87]);

    expect(route).toMatchObject({ kind: "points", closed: false });

    if (!("points" in route)) {
      throw new Error("a route is a polyline");
    }
    expect(route.points[0]).toEqual(from);
    expect(route.points.at(-1)).toEqual(to);
  });

  test("draws land, borders, sphere and graticule as path geometry", () => {
    for (const geometry of [map.land, map.borders, map.sphere, map.graticule(30)]) {
      expect(geometry).toMatchObject({ kind: "path" });
    }

    const out = emit(() => (
      <Group>
        <Shape geometry={map.land} fill="#336699" />
        <Shape geometry={map.borders} stroke={{ paint: "#FFFFFF", width: 0.5 }} />
      </Group>
    ));

    expect(out.match(/<path /g)?.length).toBe(2);
  });

  test("lays dots on land only", () => {
    const dots = map.dots(6);

    expect(dots.length).toBeGreaterThan(100);
    expect(dots.every((dot) => dot.region.geometry !== undefined)).toBe(true);
  });

  test("says what to change when it is misused", () => {
    expect(thrown(() => map.region("france")).fix).toContain('"France"');
    expect(thrown(() => map.region("Narnia")).problem).toBe('project() has no region "Narnia".');
    expect(thrown(() => map.point([51.5, -0.13 + 100])).fix).toContain("longitude first");
    expect(thrown(() => map.route([-170, 0], [170, 0])).problem).toContain("crosses the edge");
    expect(thrown(() => project(square, { size: [100, 100] }).borders).fix).toContain("TopoJSON");
    expect(thrown(() => project(world, { size: [0, 100] })).problem).toContain("size");

    expect(thrown(() => project(world, { size: [100, 100], object: "states" })).fix).toContain(
      '"countries"',
    );

    expect(
      thrown(() => project(JSON.parse('{"type":"Point"}'), { size: [100, 100] })).problem,
    ).toBe('project() reads GeoJSON or TopoJSON, got data of type "Point".');
  });

  test("names a region the projection hides", () => {
    const facing = project(world, {
      size: [200, 200],
      projection: geoOrthographic().rotate([0, -90]),
      fit: "sphere",
    });

    expect(thrown(() => facing.region("Antarctica")).problem).toContain("clips all of it away");
  });
});

describe("globe", () => {
  const still = globe(world, { radius: 100, facing: [0, 20] });

  const turning = globe(world, {
    radius: 100,
    facing: [0, 20],
    turn: { by: -360, when: span(0, 8) },
    simplify: 1,
  });

  test("a still globe draws static outlines", () => {
    for (const piece of still.land.pieces) {
      expect(piece).toMatchObject({ kind: "path" });
    }
    const { offset, opacity } = still.place([0, 20]);

    expect(offset).toEqual([0, expect.closeTo(0, 9)]);
    expect(opacity).toBe(1);
  });

  test("a turning globe ends where it starts", () => {
    const [x0, y0] = turning.locate([10, 10], 0).point;
    const [x1, y1] = turning.locate([10, 10], 8).point;

    expect(Math.hypot(x1 - x0, y1 - y0)).toBeLessThan(1e-6);
    expect(turning.facing(4)).toEqual([-180, 20]);
  });

  test("draws turning outlines clipped to its disc", () => {
    const out = emit(
      () => (
        <Group offset={[200, 150]}>
          <Shape geometry={turning.sphere} fill="#102030" />
          <GlobeShape of={turning.land} fill="#88AACC" />
          <GlobeShape
            of={turning.route([-0.13, 51.51], [139.69, 35.69])}
            stroke={{ paint: "#FF8800", width: 2 }}
          />
          <Group {...turning.place([2.35, 48.86])}>
            <Shape geometry={turning.sphere} fill="#FF0000" scale={0.02} />
          </Group>
        </Group>
      ),
      8,
    );

    expect(out).toContain("<clipPath");
    expect(out).toContain('attributeName="d"');
  });

  test("its night and terminator follow the sun", () => {
    const date = new Date(Date.UTC(2026, 5, 21, 12));
    const [lon, lat] = sun(date);

    expect(Math.abs(lon)).toBeLessThan(2);
    expect(lat).toBeCloseTo(23.4, 0);
    expect(night(date).type).toBe("Polygon");
    expect(turning.night(date).pieces).toHaveLength(1);
    expect(turning.terminator((t) => new Date(date.getTime() + t * 3_600_000)).pieces).toHaveLength(
      1,
    );
  });

  test("says what to change when it is misused", () => {
    expect(thrown(() => globe(world, { radius: -1, facing: [0, 0] })).problem).toContain("radius");

    expect(
      thrown(() =>
        globe(world, { radius: 10, facing: [0, 0], turn: { by: 360, when: span(1, 0) } }),
      ).fix,
    ).toContain("span(0, 24)");

    expect(thrown(() => turning.route([0, 0], [0, 0])).problem).toContain("starts where it ends");
    expect(thrown(() => turning.night(new Date(Number.NaN))).problem).toContain("needs a Date");
    expect(thrown(() => globe(square, { radius: 10, facing: [0, 0] }).borders).fix).toContain(
      "TopoJSON",
    );

    expect(
      thrown(() =>
        emit(() => (
          <Group>
            <GlobeShape of={turning.land} />
          </Group>
        )),
      ).problem,
    ).toBe("<GlobeShape> of the globe's land paints nothing: it has no fill and no stroke.");
  });

  test("culls outlines that never reach the canvas, and names the rest", () => {
    const options = {
      radius: 640,
      facing: [-24, -4] satisfies [number, number],
      lean: -72,
      turn: { by: -36, when: span(0, 8) },
    };

    const all = globe(world, options).land;

    const cut = globe(world, {
      ...options,
      canvas: { size: [1280, 720], center: [640, 1110] },
    }).land;

    expect(cut.pieces.length).toBeLessThan(all.pieces.length);
    expect(cut.pieces.length).toBeGreaterThan(0);
    expect(cut.keys).toHaveLength(cut.pieces.length);
    expect(cut.keys.every((key) => key.startsWith("land-"))).toBe(true);
    expect(new Set(cut.keys).size).toBe(cut.keys.length);
  });

  test("a canvas keeps lines and detail off the canvas out of a turning globe", () => {
    const options = {
      radius: 640,
      facing: [-24, -4] satisfies [number, number],
      lean: -72,
      turn: { by: -24, when: span(0, 8) },
    };

    const far = globe(world, options);
    const near = globe(world, { ...options, canvas: { size: [1280, 720], center: [640, 1110] } });

    const wide = globe(world, {
      ...options,
      canvas: { size: [1280, 720], center: [640, 1110] },
      tolerance: 4,
    });

    expect(weightHelper(near.graticule(15))).toBeLessThan(weightHelper(far.graticule(15)) / 2);
    expect(weightHelper(near.land)).toBeLessThan(weightHelper(far.land));
    expect(weightHelper(wide.land)).toBeLessThan(weightHelper(near.land));
    expect(far.graticule(15).pieces).toHaveLength(1);
  });

  test("routes draw, trim and fillOpacity to the drawn shapes, not the group", () => {
    const flight = turning.route([0, 0], [40, 40]);

    const out = emit(
      () => (
        <Group offset={[200, 150]}>
          <GlobeShape of={flight} stroke={{ paint: "#F00", width: 2 }} draw={0.5} />
        </Group>
      ),
      8,
    );

    expect(out).toContain("stroke-dasharray");

    expect(
      thrown(() =>
        emit(
          () => (
            <Group>
              <GlobeShape
                of={flight}
                stroke={{ paint: "#F00", width: 2 }}
                draw={0.5}
                trim={[0, 1]}
              />
            </Group>
          ),
          8,
        ),
      ).problem,
    ).toContain("both draw and trim");
  });

  test("a rider follows a route over the turning globe, and fades behind the horizon", () => {
    const share = span(0, 4);
    const rider = turning.ride([0, 20], [60, 20], share, { turn: true });

    expect(rider.rotate).toBeDefined();
    expect(turning.ride([0, 20], [60, 20], share).rotate).toBeUndefined();

    const out = emit(
      () => (
        <Group offset={[200, 150]}>
          <Group motion={rider}>
            <Shape geometry={turning.sphere} fill="#F00" scale={0.02} />
          </Group>
        </Group>
      ),
      8,
    );

    expect(out).toContain("@keyframes");

    const hidden = turning.ride([0, 20], [60, 20], span(0, 4), {
      when: span(0, 8),
      curve: (u) => u * u,
    });

    expect(hidden.opacity).toBeDefined();
    expect(
      thrown(() => globe(world, { radius: 10, facing: [0, 0] }).ride([0, 0], [9, 9], span(0, 1)))
        .fix,
    ).toContain("when");
    expect(thrown(() => turning.ride([1, 1], [1, 1], share)).problem).toContain(
      "starts where it ends",
    );
  });

  test("land folded around a pole just behind the rim does not flood the face", () => {
    const countries = world.objects.countries;

    if (countries?.type !== "GeometryCollection") {
      throw new Error("expected countries");
    }

    const land = merge(
      world,
      countries.geometries.filter(
        (g): g is Polygon | MultiPolygon => g.type === "Polygon" || g.type === "MultiPolygon",
      ),
    );

    const radius = 420;

    const cases: ReadonlyArray<{ facing: LonLat; lean: number; canvas?: Canvas }> = [
      { facing: [16, 12], lean: 0 },
      { facing: [16, 14], lean: 0, canvas: frameHelper(680) },
      { facing: [170, 20], lean: 0, canvas: frameHelper(680) },
      { facing: [16, -16], lean: 25, canvas: frameHelper(40) },
    ];

    for (const { facing, lean, canvas } of cases) {
      const earth = globe(world, {
        radius,
        facing,
        lean,
        simplify: 0.3,
        ...(canvas && { canvas }),
      });

      const contours = earth.land.pieces.map((piece) => {
        if (!("kind" in piece) || piece.kind !== "path") {
          throw new Error("expected a still path");
        }

        return piece.contours.map((c) => [c.start, ...c.curves.map((curve) => curve.at(-1)!)]);
      });

      let [wrong, all] = [0, 0];

      for (let lon = -180; lon < 180; lon += 4) {
        for (let lat = -88; lat <= 88; lat += 4) {
          const { point, z } = earth.locate([lon, lat], 0);
          const [x, y] = point;

          if (z < 0.1) {
            continue;
          }

          if (
            canvas &&
            (x + canvas.center[0] < 0 ||
              x + canvas.center[0] > canvas.size[0] ||
              y + canvas.center[1] < 0 ||
              y + canvas.center[1] > canvas.size[1])
          ) {
            continue;
          }

          const drawn = contours.some(
            (rings) => rings.reduce((w, ring) => w + windingHelper(ring, point), 0) !== 0,
          );

          all++;

          if (drawn !== geoContains(land, [lon, lat])) {
            wrong++;
          }
        }
      }

      expect({ facing, share: wrong / all < 0.03 }).toEqual({ facing, share: true });
    }
  });

  test("builds inside a scene", () => {
    expect(isScene(scene({ size: [10, 10], duration: 1, title: "t" }, () => <Group />))).toBe(true);
  });
});
