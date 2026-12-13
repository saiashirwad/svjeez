import { circle, group, line, shape } from "svjeez";
import type { Anim, Child, Track } from "svjeez";
import { required } from "../../required";
import { clamp } from "../util";
import { add } from "./geometry";
import type { Pt } from "./geometry";
import { r1 } from "./look";
import type { Cx } from "./look";
import { meltBy, meltMotion, partMotion } from "./motions";
import { PALETTES } from "./palette";

type LayerKind = "co" | "cf" | "ct";

type Cap = "round" | "butt";

const SEGMENT = 6;

const polyline = (points: ReadonlyArray<Pt>) => line(points.map((p) => [p.x, p.y] as const));

const polylineString = (points: ReadonlyArray<Pt>): string =>
  points.map((p, i) => `${i === 0 ? "M" : "L"}${r1(p.x)} ${r1(p.y)}`).join("");

export const body = (cx: Cx, breath: Track<number>) => {
  const { g, f, lay, pal, ink } = cx;
  const { G, spine } = lay;
  const over: Array<[number, number]> = [];
  const gapIdx = Math.ceil((G * 2.2) / (lay.L / spine.length));

  for (let j = 0; j < spine.length; j++) {
    for (let i = 0; i < j - gapIdx; i++) {
      if (
        Math.hypot(
          required(spine[i]).x - required(spine[j]).x,
          required(spine[i]).y - required(spine[j]).y,
        ) <
        G * 1.1
      ) {
        const last = over.at(-1);

        if (last && j - last[1] <= 3) {
          last[1] = j;
        } else {
          over.push([j, j]);
        }
        break;
      }
    }
  }

  const crossings = f.liquid
    ? []
    : over.map(([a, b]) => [Math.max(0, a - 4), Math.min(spine.length - 1, b + 4)] as const);

  const step = lay.L / (spine.length - 1);
  const stripes = g.pattern === "tabby" ? ([r1(G * 0.22), r1(G * 0.4)] as const) : undefined;

  const widths: Record<LayerKind, Anim<number>> = {
    co: breath.map((v) => (G + 5) * v),
    cf: breath.map((v) => G * v),
    ct: breath.map((v) => r1(G * 0.84) * v),
  };

  const layer = (kind: LayerKind, from: number, to: number, cap: Cap): Child => {
    const geometry = polyline(spine.slice(from, to + 1));

    if (kind === "co") {
      return shape({
        geometry,
        stroke: { paint: ink, width: widths.co, cap, join: "round" },
      });
    }

    if (kind === "cf") {
      return shape({
        geometry,
        stroke: { paint: pal.base, width: widths.cf, cap, join: "round" },
      });
    }

    return (
      stripes &&
      shape({
        geometry,
        stroke: {
          paint: pal.dark,
          width: widths.ct,
          cap: "butt",
          dash: [...stripes],
          dashOffset: r1(-from * step),
        },
        opacity: 0.8,
      })
    );
  };

  const stretch = (from: number, to: number, cap: Cap): Child => [
    layer("co", from, to, cap),
    layer("cf", from, to, cap),
    layer("ct", from, to, cap),
  ];

  const segments = Array.from(
    { length: Math.ceil((spine.length - 1) / SEGMENT) },
    (_, k) => [k * SEGMENT, Math.min(spine.length - 1, (k + 1) * SEGMENT)] as const,
  );

  const melted = (["co", "cf", "ct"] as const).map((kind) =>
    segments.map(([a, b]) =>
      group({ motion: meltMotion(meltBy(cx.lay, required(spine[Math.round((a + b) / 2)]))) }, [
        layer(kind, a, b, "round"),
      ]),
    ),
  );

  return {
    d: polylineString(spine),
    whole: (): Child => (f.liquid ? melted : stretch(0, spine.length - 1, "round")),
    crossings: (): Child => crossings.map(([a, b]) => stretch(a, b, "butt")),
  };
};

export const spots = (cx: Cx): Array<Child> => {
  const { g, lay, pal, rand } = cx;
  const { G, frames } = lay;

  const colors =
    g.fur === "calico"
      ? [PALETTES.calico.light, PALETTES.calico.dark]
      : g.fur === "cosmic"
        ? [pal.light]
        : [pal.dark];

  const count =
    g.pattern === "spots" || g.fur === "calico" || g.fur === "cosmic"
      ? Math.round(clamp(lay.L / 28, 4, 40))
      : 0;

  return Array.from({ length: count }, (_, i) => {
    const fr = required(frames[Math.floor(rand() * frames.length)]);
    const p = add(fr.p, fr.n, (rand() - 0.5) * G * 0.45);

    const r =
      g.fur === "cosmic"
        ? 1.2 + rand() * 1.8
        : G * (0.1 + rand() * (g.fur === "calico" ? 0.22 : 0.1));

    return shape({
      geometry: circle(r1(r)),
      at: [r1(p.x), r1(p.y)],
      fill: colors[i % colors.length],
      motion: partMotion(cx, p, 0),
    });
  });
};
