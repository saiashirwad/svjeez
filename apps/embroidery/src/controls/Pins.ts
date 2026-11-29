import type { Html } from "@effect/ui/html";
import { StudioMessage } from "../app/state.ts";
import type { StudioModel } from "../app/state.ts";

/** Looks kept for later: a picture of each, to compare side by side and pick up again. */
export const Pins = (h: Html.H<StudioMessage>, model: StudioModel) => [
  model.pins.length > 0 && h.h2.style({ marginTop: "22px" }).children("Kept"),
  h.div.class("pins").children(
    model.pins.map((pin, index) =>
      h.div
        .key(String(index))
        .class("pin")
        .on("click", StudioMessage.ClickedPin({ index }))
        .children(
          h.img.attrs({ src: pin.img, alt: pin.label }),
          h.span.children(pin.label),
          h.button
            .attrs({ type: "button", "aria-label": "Forget" })
            .on("click", StudioMessage.ClickedForget({ index }))
            .children("×"),
        ),
    ),
  ),
];
