/** The ground and the thread's hand: a cloth in its dye, and the finish a yarn lays over its floats. */
import { blur, group, linear, path, rect, shape } from "svjeez";
import { displace, noise, pattern } from "svjeez/fx";
import type { Color, SceneElement } from "svjeez";
import { WEAVES } from "./materials.ts";
import type { Finish, Weave as Cloth, WeaveId } from "./materials.ts";
import { satin } from "./phulkari.ts";
import type { Patch, Weave } from "./phulkari.ts";

/** A piece of cloth `width` by `height`: the dye under its weave's structure, irregular threads and sheen. */
export const cloth = (weave: WeaveId, dye: Color, width: number, height: number): SceneElement => {
  const w: Cloth = WEAVES[weave];
  // A small patch is shown larger than the card, so its grain runs finer in its own units.
  const k = width < 360 ? 2.6 : 1;
  const tile =
    w.tile &&
    pattern({
      size: w.tile.size,
      tile: group(w.tile.marks.map(([d, fill]) => shape({ geometry: path.parse(d), fill }))),
    });
  return shape({
    geometry: rect(width, height),
    fill: [
      dye,
      ...(tile ? [tile] : []),
      ...w.grain.map(({ frequency: [fx, fy], seed, octaves, stops }) =>
        noise({ frequency: [fx * k, fy * k], seed, octaves, stops }),
      ),
      ...(w.sheen
        ? [
            linear({
              // Corner to corner across the box, its bands parallel to the other diagonal.
              from: [0, 0],
              to: [
                (2 * width * height ** 2) / (width ** 2 + height ** 2),
                (2 * height * width ** 2) / (width ** 2 + height ** 2),
              ],
              stops: w.sheen,
            }),
          ]
        : []),
    ],
  });
};

/** Patches of silk in a yarn's finish: wool's halo and fuzz, cotton's twist, or metal's glow and couching stitches. */
export const worked = (
  finish: Finish,
  patches: ReadonlyArray<Patch>,
  weave: Weave,
): SceneElement => {
  switch (finish) {
    case "none":
      return satin({ patches, weave });
    case "fuzz": {
      const silk = satin({ patches, weave });
      return group([
        group({ opacity: 0.55, effects: [blur(1.4)] }, silk),
        group({ effects: [displace({ scale: 2.2, frequency: 0.9, seed: 4, octaves: 2 })] }, silk),
      ]);
    }
    case "twist":
      return satin({ patches, weave, ply: { color: "#1A0A0E", opacity: 0.22, dash: [0.7, 1.6] } });
    case "couch":
      return group([
        group({ effects: [blur(0.8)] }, satin({ patches, weave })),
        satin({
          patches,
          weave,
          ply: { color: "#2A1806", opacity: 0.6, dash: [0.6, 7], widen: 0.4 },
        }),
      ]);
  }
};
