import type { Html } from "@effect/ui/html";
import { SLOTS, WAYS } from "../work/materials.ts";
import { StudioMessage, wayIds } from "../app/state.ts";
import type { StudioModel } from "../app/state.ts";
import { mixed, skeinOf } from "../app/look.ts";
import { Slots } from "./Slots.ts";

/**
 * Colourways: a row of five spools each, wound with the colourway's silks. The chosen row's spools are the
 * colours: each opens its skein picker under the row, and one worked apart is wound in its own colour.
 */
export const Ways = (h: Html.H<StudioMessage>, model: StudioModel) =>
  h.div.class("ways").children(
    wayIds.map((id) =>
      h.div.key(id).children(
        id === model.look.way
          ? h.div
              .class("way")
              .attr("data-on", String(!mixed(model.look)))
              .children(
                h.span.class("spools").children(
                  SLOTS.map((slot) =>
                    h.button
                      .key(slot)
                      .class("spool")
                      .attrs({
                        type: "button",
                        title: slot,
                        "aria-label": slot,
                        "aria-expanded": String(model.open === slot),
                        "data-apart": String(model.look[slot] !== undefined),
                      })
                      .on("click", StudioMessage.ToggledSlot({ slot }))
                      .children(h.i.style({ "--c": skeinOf(model.look, slot).base })),
                  ),
                ),
                h.button
                  .class("name")
                  .attr("type", "button")
                  .on("click", StudioMessage.PickedWay({ way: id }))
                  .children(WAYS[id].name),
              )
          : h.button
              .class("way")
              .attrs({ type: "button", "aria-pressed": "false" })
              .on("click", StudioMessage.PickedWay({ way: id }))
              .children(
                h.span.class("spools").children(
                  SLOTS.map((slot) =>
                    h.span
                      .key(slot)
                      .class("spool")
                      .attr("title", slot)
                      .children(h.i.style({ "--c": WAYS[id][slot].base })),
                  ),
                ),
                h.span.children(WAYS[id].name),
              ),
        id === model.look.way && model.open !== null && Slots(h, model, model.open),
      ),
    ),
  );
