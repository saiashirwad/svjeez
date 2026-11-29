import type { Html } from "@effect/ui/html";
import { YARNS } from "../work/materials.ts";
import { skeinOf, tuned } from "../app/look.ts";
import { StudioMessage, yarnIds } from "../app/state.ts";
import type { StudioModel } from "../app/state.ts";

/** The yarns, each with a strand as thick as it is, wound in its own finish. */
export const Yarns = (h: Html.H<StudioMessage>, model: StudioModel) =>
  h.div.class("chips").children(
    yarnIds.map((id) =>
      h.button
        .key(id)
        .class("chip")
        .attrs({
          type: "button",
          "aria-pressed": String(!tuned(model.look) && model.look.yarn === id),
        })
        .on("click", StudioMessage.PickedYarn({ yarn: id }))
        .children(
          h.span
            .class("strand", "tx")
            .attr("data-finish", YARNS[id].finish)
            .style({
              "--c": skeinOf(model.look, "gold").base,
              "--ply": `${YARNS[id].pitch}px`,
              height: `${Math.round(YARNS[id].pitch * 1.7)}px`,
            }),
          YARNS[id].name,
        ),
    ),
  );
