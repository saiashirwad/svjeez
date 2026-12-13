import { circle, group, line, path, rect, sampled, scene, shape } from "svjeez";
import type { Vec } from "svjeez";
import { defaults, param } from "svjeez/params";
import type { Handles, Values } from "svjeez/params";

export const params = {
  length: param.number(190, { min: 80, max: 240, step: 1 }),
  swing: param.number(30, { min: 10, max: 50, step: 1, unit: "°" }),
  bob: param.number(20, { min: 12, max: 32, step: 1 }),
};

const pivot: Vec = [240, 36];

/** The point `r` from the pivot along a rod turned `deg` degrees from hanging straight down. */
const along = (r: number, deg: number) => ({
  x: pivot[0] + r * Math.sin((deg * Math.PI) / 180),
  y: pivot[1] + r * Math.cos((deg * Math.PI) / 180),
});

export const handles: Handles<typeof params> = (p) => ({
  length: along(p.length, 0),
  swing: along(p.length, -p.swing),
  bob: along(p.length + p.bob, p.swing),
});

export default (p: Values<typeof params> = defaults(params)) => {
  const period = 2 * Math.PI * Math.sqrt(p.length / 2000);

  const swinging = sampled(
    (t) => -p.swing * Math.cos((2 * Math.PI * t) / period),
    { start: 0, duration: period },
    { tolerance: 0.2 },
  );

  const left = along(p.length, -p.swing);
  const right = along(p.length, p.swing);

  return scene(
    {
      size: [480, 320],
      duration: period,
      title: "Pendulum",
      desc: "A pendulum swings from where it was let go. A longer rod swings slower.",
    },
    () =>
      group([
        shape({ geometry: rect(480, 320), fill: "#15131A" }),
        shape({
          geometry: path.parse(
            `M${left.x} ${left.y}A${p.length} ${p.length} 0 0 0 ${right.x} ${right.y}`,
          ),
          stroke: { paint: "#4A4357", width: 2, dash: [1, 7], cap: "round" },
        }),
        shape({
          geometry: circle(p.bob),
          at: [right.x, right.y],
          opacity: 0.35,
          stroke: { paint: "#F2B84B", width: 1 },
        }),
        group({ at: pivot, origin: "at", rotate: swinging }, [
          shape({
            geometry: line([0, 0], [0, p.length]),
            stroke: { paint: "#D9D2E3", width: 2 },
          }),
          shape({ geometry: circle(p.bob), at: [0, p.length], fill: "#F2B84B" }),
          shape({
            geometry: circle(p.bob / 3),
            at: [-p.bob / 3, p.length - p.bob / 3],
            fill: "#FFE3A6",
          }),
        ]),
        shape({ geometry: circle(5), at: pivot, fill: "#D9D2E3" }),
      ]),
  );
};
