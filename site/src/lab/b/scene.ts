import {
  circle,
  ease,
  ellipse,
  group,
  moved,
  rect,
  sampled,
  scene,
  shape,
  span,
  track,
} from "svjeez";
import type { Vec } from "svjeez";
import { defaults, param } from "svjeez/params";
import type { Values } from "svjeez/params";
import { COLORS, lightAt, skyAt } from "./feel";
import { spring } from "./physics";

export const params = {
  bpm: param.number(104, { min: 50, max: 200, step: 1 }),
  stagger: param.number(0.25, { min: -0.8, max: 0.8 }),
  squash: param.number(0.34, { min: 0.04, max: 0.6 }),
  /** The landing spring's natural frequency in wobbles per second. */
  hz: param.number(3.2, { min: 0.8, max: 8, step: 0.1 }),
  damping: param.number(0.16, { min: 0.03, max: 0.9 }),
  fall: param.easing(ease.bezier(0.5, 0, 0.9, 0.5)),
  hour: param.number(14, { min: 0, max: 24 }),
};

export type Feel = Values<typeof params>;

const W = 64;
const H = 64;
const GROUND = 300;

export default (feel: Feel = defaults(params)) => {
  const beat = 60 / feel.bpm;
  const stagger = feel.stagger * beat;
  const duration = 8 * beat;
  const fall = feel.fall;
  const [x1, y1, x2, y2] = fall.kind === "bezier" ? fall.points : [0, 0, 1, 1];
  const rise = ease.bezier(1 - x2, 1 - y2, 1 - x1, 1 - y1);
  const light = lightAt(feel.hour);
  const spanOf = { start: 0, duration };

  const squash = (t: number, launch: number, land: number) => {
    if (t < launch - beat / 4) {
      return 0;
    }

    if (t < launch) {
      return 0.6 * feel.squash * Math.sin(((t - launch) / beat + 0.25) * 2 * Math.PI);
    }

    if (t < land) {
      return -0.5 * feel.squash * Math.abs(Math.cos((Math.PI * (t - launch)) / (land - launch)));
    }

    return spring(t - land, feel);
  };

  const gummies = COLORS.map((fill, i) => {
    const order = stagger < 0 ? COLORS.length - 1 - i : i;
    const launch = beat * 0.75 + order * Math.abs(stagger);
    const land = launch + 2 * beat;
    const s = (t: number) => squash(t, launch, land);
    const cx = 120 + i * 100;
    const up = span(launch, beat);
    const down = up.shift(beat);

    const body = sampled(
      (t) => {
        const w = W * (1 + 0.8 * s(t));
        const h = H * (1 - s(t));

        return moved(rect(w, h, { radius: 24 }), [cx - w / 2, GROUND - h]);
      },
      spanOf,
      { step: 1 / 60, tolerance: 0.4 },
    );

    const eyes = sampled((t): Vec => [0, H * s(t) * 0.75], spanOf, {
      step: 1 / 60,
      tolerance: 0.4,
    });

    const hop = track<Vec>([0, 0])
      .to([0, -150], up, { curve: rise })
      .to([0, 0], down, { curve: fall });

    const shadow = {
      scale: track(1).to(0.4, up, { curve: rise }).to(1, down, { curve: fall }),
      opacity: track(0.3).to(0.1, up, { curve: rise }).to(0.3, down, { curve: fall }),
    };

    return group([
      shape({
        geometry: ellipse(34, 6),
        at: [cx, GROUND + 4],
        fill: "#000000",
        motion: shadow,
      }),
      group({ motion: { offset: hop } }, [
        shape({ geometry: body, fill }),
        group({ motion: { offset: eyes } }, [
          shape({ geometry: circle(5), at: [cx - 11, GROUND - 40], fill: "#1B1B2F" }),
          shape({ geometry: circle(5), at: [cx + 11, GROUND - 40], fill: "#1B1B2F" }),
        ]),
      ]),
    ]);
  });

  return scene({ size: [640, 360], duration, title: "Five gummies hop in a rhythm" }, () =>
    group([
      shape({ geometry: rect(640, 360), fill: skyAt(feel.hour) }),
      shape({ geometry: circle(light.r), at: [light.x, light.y], fill: light.fill }),
      shape({ geometry: rect(640, 60), at: [0, GROUND], fill: "#1B1B2F" }),
      ...gummies,
    ]),
  );
};
