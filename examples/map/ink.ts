import { ease, length, line, pointAt, polar, polygon, shape, track } from "svjeez";
import type { Geometry, Span, Vec } from "svjeez";

import { required } from "../required.ts";

/**
 * A line through `points` as a pointed pen leaves it, to fill. The pen lands and lifts at less than half its width, and
 * is pressed to all of it `press` of the way in from either end. Unlike `brush()` it keeps the corners, and takes a few
 * points where that takes curves: the map has hundreds of these.
 */
export const pen = (points: ReadonlyArray<Vec>, width: number, press = 0.08): Geometry => {
  const course = line(points);

  const corners = points.map((_, i) =>
    i === 0 ? 0 : length(line(points.slice(0, i + 1))) / length(course),
  );

  const places = [...corners, press, 1 - press]
    .sort((a, b) => a - b)
    .map((share) => ({
      point: pointAt(course, Math.min(1, share)).point,
      half: (width / 2) * (0.45 + 0.55 * Math.min(1, share / press, (1 - share) / press)),
    }));

  const side = (turn: 90 | -90) =>
    places
      .slice(1)
      .flatMap((to, i) => {
        const from = required(places[i]);
        const { angle } = pointAt(line(from.point, to.point), 0);

        return [from, to].map(({ point, half }): Vec => {
          const [x, y] = polar(half, angle + turn, point);

          return [Math.round(x * 10) / 10, Math.round(y * 10) / 10];
        });
      })
      .filter(([x, y], i, all) => x !== all[i - 1]?.[0] || y !== all[i - 1]?.[1]);

  return polygon([...side(-90), ...side(90).reverse()]);
};

/** A mask that uncovers what lies along `stroke` as if a hand drew it there. */
export const reveal = (stroke: Geometry, when: Span) =>
  shape({
    geometry: stroke,
    stroke: { paint: "#000000", width: 8, cap: "round", join: "round" },
    draw: track(0).to(1, when, { curve: ease.inOut }),
  });
