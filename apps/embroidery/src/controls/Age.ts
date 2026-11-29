import type { Html } from "@effect/ui/html";
import { StudioMessage } from "../app/state.ts";
import type { StudioModel } from "../app/state.ts";

/** How old the cloth looks, from new to an heirloom of decades: a quiet slider like the thread's. */
export const Age = (h: Html.H<StudioMessage>, model: StudioModel) => {
  const age = model.look.age ?? 0;
  return h.label.class("range", "age").children(
    h.span.children("age"),
    h.input
      .attrs({ type: "range", "aria-label": "age", min: "0", max: "1", step: "0.05" })
      .style({ "--p": `${age * 100}%` })
      .value(String(age))
      .on("input", ({ value }) => StudioMessage.PickedAge({ age: Number(value) })),
  );
};
