// Herringbone oak parquet, 1024 x 1024, tiling in x and y. 32 x 32 cells of 32 units; planks are 4 x 1 cells.
// Cell (x, y) with d = x - y: d mod 8 in 0..3 belongs to a horizontal plank starting at x = y + 8q, d mod 8 in 4..7
// to a vertical plank starting at y = x - 7 - 8q. Both rules repeat every 32 cells, so a plank hashes on its wrapped
// position and a plank crossing an edge is simply drawn past it (the canvas crops it).
import { path, scene, shape } from "svjeez";
import { hash, n1 } from "./hash.ts";

const SIZE = 1024;
const CELL = 32;
const CELLS = SIZE / CELL;
const TONES = [
  "#b7824c",
  "#c28f59",
  "#aa7843",
  "#c99c68",
  "#b08050",
  "#a06d3d",
  "#be8a55",
  "#cfa271",
] as const;

interface Plank {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly across: boolean;
  readonly id: number;
}

const planks: Array<Plank> = [];

for (let i = -5; i < CELLS + 5; i++) {
  for (let q = -6; q <= CELLS / 8 + 1; q++) {
    // Horizontal plank in row i; vertical plank in column i.
    const x0 = i + 8 * q;
    const y0 = i - 7 - 8 * q;

    if (x0 > -5 && x0 < CELLS + 1) {
      planks.push({
        x: x0 * CELL,
        y: i * CELL,
        w: 4 * CELL,
        h: CELL,
        across: true,
        id: hash(((i % CELLS) + CELLS) % CELLS, ((x0 % CELLS) + CELLS) % CELLS, 1),
      });
    }

    if (y0 > -5 && y0 < CELLS + 1) {
      planks.push({
        x: i * CELL,
        y: y0 * CELL,
        w: CELL,
        h: 4 * CELL,
        across: false,
        id: hash(((i % CELLS) + CELLS) % CELLS, ((y0 % CELLS) + CELLS) % CELLS, 2),
      });
    }
  }
}

const fills = TONES.map(() => "");
const glow = ["", ""];
const grain = { dark: "", mid: "", light: "" };
const lit = { edge: "", shade: "" };
const knots: Array<[number, number, number]> = [];

for (const p of planks) {
  const k = Math.floor(p.id * TONES.length);
  const [x, y, w, h] = [p.x + 1, p.y + 1, p.w - 2, p.h - 2];

  fills[k] += `M${n1(x)} ${n1(y)}h${n1(w)}v${n1(h)}h${n1(-w)}z`;

  // A soft sheen over one half of some planks, so neighbours of one tone still differ.
  const sheen = Math.floor(hash(p.id * 1000, 3) * 3);

  if (sheen < 2) {
    glow[sheen] += p.across
      ? `M${n1(x)} ${n1(y)}h${n1(w)}v${n1(h * 0.5)}h${n1(-w)}z`
      : `M${n1(x)} ${n1(y)}h${n1(w * 0.5)}v${n1(h)}h${n1(-w * 0.5)}z`;
  }

  // Grain: long lines along the plank with a lazy wobble; lines across the narrow width are spaced by hash.
  const lines = 5 + Math.floor(hash(p.id * 1000, 4) * 4);

  for (let l = 0; l < lines; l++) {
    const across = (l + 0.5 + (hash(p.id * 1000, 5, l) - 0.5) * 0.8) / lines;
    const wobble = (hash(p.id * 1000, 6, l) - 0.5) * 3.2;
    const from = hash(p.id * 1000, 7, l) * 0.15;
    const to = 0.85 + hash(p.id * 1000, 8, l) * 0.15;
    const kind = hash(p.id * 1000, 9, l);
    const key = kind < 0.45 ? "dark" : kind < 0.8 ? "mid" : "light";

    if (p.across) {
      const gy = y + across * h;

      grain[key] +=
        `M${n1(x + from * w)} ${n1(gy)}Q${n1(x + w * 0.5)} ${n1(gy + wobble)} ${n1(x + to * w)} ${n1(gy)}`;
    } else {
      const gx = x + across * w;

      grain[key] +=
        `M${n1(gx)} ${n1(y + from * h)}Q${n1(gx + wobble)} ${n1(y + h * 0.5)} ${n1(gx)} ${n1(y + to * h)}`;
    }
  }

  lit.edge += `M${n1(x)} ${n1(y + h)}V${n1(y)}H${n1(x + w)}`;
  lit.shade += `M${n1(x + w)} ${n1(y)}V${n1(y + h)}H${n1(x)}`;

  if (hash(p.id * 1000, 10) < 0.07) {
    knots.push([
      x + (0.25 + hash(p.id * 1000, 11) * 0.5) * w,
      y + (0.25 + hash(p.id * 1000, 12) * 0.5) * h,
      p.across ? 4.5 : 3.5,
    ]);
  }
}

export default scene(
  { size: [SIZE, SIZE], title: "Herringbone oak parquet", duration: 1, loop: true },
  (canvas) => [
    shape({ geometry: canvas.rect, fill: "#3b2616" }),
    ...fills.map((d, i) => shape({ geometry: path.parse(d), fill: TONES[i] ?? TONES[0] })),
    shape({ geometry: path.parse(glow[0] ?? ""), fill: "#ffffff", opacity: 0.05 }),
    shape({ geometry: path.parse(glow[1] ?? ""), fill: "#ffe2b0", opacity: 0.09 }),
    shape({
      geometry: path.parse(grain.dark),
      stroke: { paint: "#5a3a1c", width: 0.9, cap: "round" },
      opacity: 0.3,
    }),
    shape({
      geometry: path.parse(grain.mid),
      stroke: { paint: "#7a5230", width: 0.6, cap: "round" },
      opacity: 0.35,
    }),
    shape({
      geometry: path.parse(grain.light),
      stroke: { paint: "#e6bd86", width: 1.1, cap: "round" },
      opacity: 0.28,
    }),
    ...knots
      .filter(([cx, cy]) => cx > -10 && cx < SIZE + 10 && cy > -10 && cy < SIZE + 10)
      .flatMap(([cx, cy, r]) => [
        shape({
          geometry: path.parse(
            `M${n1(cx - r * 2)} ${n1(cy)}Q${n1(cx)} ${n1(cy - r * 1.6)} ${n1(cx + r * 2)} ${n1(cy)}Q${n1(cx)} ${n1(cy + r * 1.6)} ${n1(cx - r * 2)} ${n1(cy)}z`,
          ),
          stroke: { paint: "#5a3a1c", width: 0.8 },
          opacity: 0.4,
        }),
        shape({
          geometry: path.parse(
            `M${n1(cx - r)} ${n1(cy)}Q${n1(cx)} ${n1(cy - r * 0.8)} ${n1(cx + r)} ${n1(cy)}Q${n1(cx)} ${n1(cy + r * 0.8)} ${n1(cx - r)} ${n1(cy)}z`,
          ),
          fill: "#4a2f17",
          opacity: 0.5,
        }),
      ]),
    shape({
      geometry: path.parse(lit.edge),
      stroke: { paint: "#ffe9c4", width: 1.1, cap: "flat" },
      opacity: 0.4,
    }),
    shape({
      geometry: path.parse(lit.shade),
      stroke: { paint: "#2a170a", width: 1.1, cap: "flat" },
      opacity: 0.35,
    }),
  ],
);
