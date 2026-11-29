import type { Html } from "@effect/ui/html";
import { StudioMessage } from "../app/state.ts";
import type { StudioModel } from "../app/state.ts";

/** Keep this look, or share it: the link holds the look, and the code is the look as a yarn for a scene. */
export const Actions = (h: Html.H<StudioMessage>, model: StudioModel) =>
  h.div.class("actions").children(
    h.button
      .class("act", "ghost")
      .attr("type", "button")
      .on("click", StudioMessage.ClickedKeep())
      .children("Keep"),
    h.button
      .class("act", "ghost")
      .attr("type", "button")
      .on("click", StudioMessage.ClickedCopy({ what: "link" }))
      .children(model.copied === "link" ? "Copied" : "Copy link"),
    h.button
      .class("act", "ghost")
      .attr("type", "button")
      .on("click", StudioMessage.ClickedCopy({ what: "code" }))
      .children(model.copied === "code" ? "Copied" : "Copy code"),
  );
