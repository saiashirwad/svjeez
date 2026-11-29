import type { Html } from "@effect/ui/html";
import { Schema } from "effect";
import { TONES, WAYS, tonesOf } from "../work/materials.ts";
import type { Slot } from "../work/materials.ts";
import { skeinOf, threadOf } from "../app/look.ts";
import { HexText, StudioMessage, wayIds } from "../app/state.ts";
import type { StudioModel } from "../app/state.ts";

/** One colour on its own: a skein from every colourway, one to dye to order, and the tones it lays. */
export const Slots = (h: Html.H<StudioMessage>, model: StudioModel, slot: Slot) => {
  const picked = model.look[slot] ?? model.look.way;
  const own = Schema.is(HexText)(picked) ? picked : undefined;
  const dye = skeinOf(model.look, slot).base;

  return h.div
    .key("picker")
    .class("slot")
    .children(
      h.span.children(slot),
      h.div.class("skeins").children(
        wayIds.map((id) =>
          h.button
            .key(id)
            .class("skein", "tx")
            .attrs({
              type: "button",
              title: WAYS[id].name,
              "aria-pressed": String(picked === id),
            })
            .style({ "--c": WAYS[id][slot].base })
            .on("click", StudioMessage.PickedSkein({ slot, way: id })),
        ),
        h.label
          .key("own")
          .class("skein", "dye", "tx")
          .attrs({ title: "Dye your own", "aria-pressed": String(own !== undefined) })
          .style({ "--own": dye })
          .children(
            h.input
              .attrs({ type: "color" })
              .value(dye)
              .on("input", ({ value }) =>
                Schema.is(HexText)(value)
                  ? StudioMessage.DyedOwn({ slot, colour: value })
                  : undefined,
              ),
          ),
      ),
      h.div
        .class("tones", "tx")
        .style(
          Object.fromEntries(
            tonesOf(skeinOf(model.look, slot), slot, threadOf(model.look).sheen).map(
              ([name, css]) => [`--${name}`, css],
            ),
          ),
        )
        .children(
          TONES.map((tone) => h.i.key(tone).style({ background: `var(--${slot}-${tone})` })),
        ),
    );
};
