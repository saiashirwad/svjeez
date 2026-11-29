import type { Component } from "@effect/ui";
import type { Html } from "@effect/ui/html";
import type { DrawScene } from "../queries/DrawScene.ts";
import { GROUNDS, WEAVES } from "../work/materials.ts";
import { groundIds, StudioMessage, weaveIds } from "../app/state.ts";
import type { StudioModel } from "../app/state.ts";
import { pinked } from "../ui/pinked.ts";
import { drawnFor, WriteSvg } from "../ui/Svg.ts";

const TILT = [-1.6, 1.1, -0.6, 1.5, -1.2, 0.8];

const PINKED = pinked(16, 6);

/** A patch of each cloth in the chosen dye: it shows the weave; the dye is CSS. */
export const patchArgs = (weave: (typeof weaveIds)[number]) => ({
  spec: { _tag: "Swatch" as const, weave, size: [36, 27] as const, dye: null },
  prefix: `pc-${weave}-`,
});

/** A square of each dye, in the chosen cloth. */
export const dyeArgs = (model: StudioModel, ground: (typeof groundIds)[number]) => ({
  spec: {
    _tag: "Swatch" as const,
    weave: model.look.weave,
    size: [14, 14] as const,
    dye: GROUNDS[ground].c,
  },
  prefix: `dy-${ground}-`,
});

/** Cloths as small patches cut with pinking shears; then a row of dyes in the chosen cloth. Names are in titles and the header. */
export const Cloths = (
  h: Html.H<StudioMessage>,
  model: StudioModel,
  patches: Component.KeyedResults<typeof DrawScene>,
  dyes: Component.KeyedResults<typeof DrawScene>,
) => [
  h.div.class("cloths").children(
    weaveIds.map((id, at) =>
      h.button
        .key(id)
        .class("patch")
        .attrs({
          type: "button",
          title: WEAVES[id].name,
          "aria-label": WEAVES[id].name,
          "aria-pressed": String(model.look.weave === id),
        })
        .style({ "--tilt": `${TILT[at % TILT.length]}deg` })
        .on("click", StudioMessage.PickedWeave({ weave: id }))
        .children(
          h.span
            .class("cut")
            .style({ clipPath: PINKED })
            .onMount(WriteSvg({ svg: drawnFor(patches, patchArgs(id)) })),
        ),
    ),
  ),
  h.div.class("dyes").children(
    groundIds.map((id) =>
      h.button
        .key(id)
        .class("dyecloth")
        .attrs({
          type: "button",
          title: GROUNDS[id].name,
          "aria-label": GROUNDS[id].name,
          "aria-pressed": String(model.look.ground === id),
        })
        .on("click", StudioMessage.PickedGround({ ground: id }))
        .children(
          h.span
            .class("cut")
            .style({ clipPath: PINKED })
            .onMount(WriteSvg({ svg: drawnFor(dyes, dyeArgs(model, id)) })),
        ),
    ),
  ),
];
