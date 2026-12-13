import { required } from "../../required";
import { ease } from "svjeez";
import type { Hex } from "svjeez";

export const bez = (p: ReadonlyArray<number>) => {
  const curve = ease.bezier(required(p[0]), required(p[1]), required(p[2]), required(p[3]));

  return (u: number) => ease.at(curve, u);
};

export const curvePath = (
  p: ReadonlyArray<number>,
  X: (u: number) => number,
  Y: (v: number) => number,
) => {
  const f = bez(p);
  let d = "";

  for (let k = 0; k <= 40; k++) {
    const u = k / 40;
    d += `${k ? "L" : "M"}${X(u).toFixed(2)} ${Y(f(u)).toFixed(2)}`;
  }

  return d;
};

export const fmt = (n: number, d: number) => String(Number(n.toFixed(d)));

/** The four points a written ease stands for: its `ease.bezier(…)` numbers, or a named curve's. */
export const pointsOf = (text: string): readonly [number, number, number, number] => {
  const inside = /^ease\.bezier\((.*)\)$/.exec(text.trim())?.[1];

  if (inside) {
    const [a = 0, b = 0, c = 1, d = 1] = inside.split(",").map(Number);

    return [a, b, c, d];
  }

  const named = {
    linear: ease.linear,
    in: ease.in,
    out: ease.out,
    inOut: ease.inOut,
    pop: ease.pop,
  } as const;
  const curve = Object.entries(named).find(([key]) => key === text.trim().slice(5))?.[1];

  return curve?.kind === "bezier" ? curve.points : [0, 0, 1, 1];
};

/** Whether a written ease is a `ease.bezier(…)` with four numbers. */
export const isBezier = (text: string) =>
  /^ease\.bezier\(\s*-?[\d.]+(?:\s*,\s*-?[\d.]+){3}\s*\)$/.test(text.trim());

/** How four points are written back as an ease literal. */
export const easeText = (p: ReadonlyArray<number>): string =>
  `ease.bezier(${p.map((n) => fmt(n, 2)).join(", ")})`;

export const hexToHsl = (hex: string): [number, number, number] => {
  const n = Number.parseInt(hex.slice(1), 16);
  const r = ((n >> 16) & 255) / 255;
  const g = ((n >> 8) & 255) / 255;
  const b = (n & 255) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;

  if (max === min) {
    return [0, 0, l];
  }
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);

  const h =
    max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;

  return [h * 60, s, l];
};

export const hslToHex = (h: number, s: number, l: number): Hex => {
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    const a = s * Math.min(l, 1 - l);
    const c = l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));

    return Math.round(c * 255)
      .toString(16)
      .padStart(2, "0");
  };

  return `#${`${f(0)}${f(8)}${f(4)}`.toUpperCase()}`;
};
