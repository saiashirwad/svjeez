import type { Part } from "./edit";
import { form } from "./form";
import type { Genome } from "./genome";
import { add } from "./geometry";
import type { Pt } from "./geometry";
import { tailTip } from "./layout";
import type { Layout } from "./layout";
import { meltBy, meltOffsetAt, meltScaleAt, wagRotateAt, walkRotateAt } from "./motions";

/** A part the stage can grab, where the file draws it at one moment, in layout px. */
export interface Anchor {
  readonly key: string;
  readonly part: Part;
  readonly at: Pt;
  readonly r: number;
  readonly eyeOnBody: boolean;
}

/** `local` turned `angle` degrees about `from`, then moved there. */
const turned = (from: Pt, angle: number, local: Pt): Pt => {
  const [cos, sin] = [Math.cos((angle * Math.PI) / 180), Math.sin((angle * Math.PI) / 180)];

  return { x: from.x + local.x * cos - local.y * sin, y: from.y + local.x * sin + local.y * cos };
};

const moved = (p: Pt, melt: Pt | undefined, t: number): Pt =>
  melt ? add(p, meltOffsetAt(melt, t)) : p;

/**
 * The motions the file gives each grabbable part, built once, read at any moment of the loop: legs walk, tails wag,
 * and a liquid specimen melts. The quirk that moves the whole creature is left out.
 */
export const anchorsOf = (g: Genome, lay: Layout) => {
  const liquid = form(g).liquid;
  const melted = (p: Pt) => (liquid ? meltBy(lay, p) : undefined);

  const legs = lay.legs.map((l, i) => ({ l, melt: melted(l.at), i }));
  const tails = lay.tails.map((l, i) => ({ l, melt: melted(l.at), i }));
  const heads = lay.orbit ? [] : lay.heads.map((h) => ({ h, melt: melted(h.at) }));
  const eyes = lay.bodyEyes.map((e) => ({ e, melt: melted(e) }));

  return (t: number): Array<Anchor> => [
    ...heads.map(({ h, melt }, i) => ({
      key: `heads-${i}`,
      part: "heads" as const,
      at: moved(h.at, melt, t),
      r: h.r,
      eyeOnBody: false,
    })),
    ...legs.map(({ l, melt, i }) => ({
      key: `legs-${i}`,
      part: "legs" as const,
      at: turned(moved(l.at, melt, t), l.angle + walkRotateAt(g, i, t), {
        x: 0,
        y: l.length * (liquid ? meltScaleAt(0.25, t) : 1),
      }),
      r: l.width,
      eyeOnBody: false,
    })),
    ...tails.map(({ l, melt, i }) => ({
      key: `tails-${i}`,
      part: "tails" as const,
      at: turned(moved(l.at, melt, t), l.angle + wagRotateAt(g, i, t), tailTip(l.length)),
      r: l.width * 1.4,
      eyeOnBody: false,
    })),
    ...eyes.map(({ e, melt }, i) => ({
      key: `eyes-${i}`,
      part: "eyes" as const,
      at: moved(e, melt, t),
      r: e.r,
      eyeOnBody: true,
    })),
  ];
};
