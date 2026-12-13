import { random } from "svjeez";
import type { Hex } from "svjeez";
import { form } from "./form";
import type { Form } from "./form";
import type { Genome } from "./genome";
import { layout } from "./layout";
import type { Layout } from "./layout";
import { BREAD, INK, PALETTES } from "./palette";
import type { Palette } from "./palette";

export interface Cx {
  readonly g: Genome;
  readonly f: Form;
  readonly lay: Layout;
  readonly pal: Palette;
  readonly ink: Hex;
  readonly rand: () => number;
}

export const newCx = (g: Genome): Cx => {
  const f = form(g);

  return {
    g,
    f,
    lay: layout(g),
    rand: random(g.seed),
    pal: f.bread ? BREAD : PALETTES[g.fur],
    ink: !f.bread && (g.fur === "void" || g.fur === "cosmic") ? "#8C7DAA" : INK,
  };
};

export const r1 = (v: number) => Math.round(v * 10) / 10;
