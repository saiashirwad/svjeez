import type { Html } from "@effect/ui/html";
import { FINISHES } from "../work/materials.ts";
import { FinishName, StudioMessage } from "../app/state.ts";
import type { StudioModel } from "../app/state.ts";
import { threadOf } from "../app/look.ts";

const RANGES = [
  { key: "pitch", label: "thickness", min: 1.2, max: 6, step: 0.1 },
  { key: "float", label: "float", min: 3, max: 30, step: 0.5 },
  { key: "sheen", label: "sheen", min: 0, max: 1, step: 0.05 },
] as const;

/** The thread's tuning, under its yarn: three sliders, the finish, and a new hand for the stitches. */
export const Ranges = (h: Html.H<StudioMessage>, model: StudioModel) => {
  const thread = threadOf(model.look);

  return h.div.class("tuning").children(
    RANGES.map(({ key, label, min, max, step }) =>
      h.label
        .key(key)
        .class("range")
        .children(
          h.span.children(label),
          h.input
            .attrs({
              type: "range",
              "aria-label": label,
              min: String(min),
              max: String(max),
              step: String(step),
            })
            .style({ "--p": `${((thread[key] - min) / (max - min)) * 100}%` })
            .value(String(thread[key]))
            .on("input", ({ value: next }) => StudioMessage.Tuned({ key, value: Number(next) })),
        ),
    ),
    h.div
      .class("finishes")
      .attrs({ role: "group", "aria-label": "finish" })
      .children(
        FinishName.literals.map((finish) =>
          h.button
            .key(finish)
            .attrs({ type: "button", "aria-pressed": String(thread.finish === finish) })
            .on("click", StudioMessage.PickedFinish({ finish }))
            .children(FINISHES[finish]),
        ),
      ),
    h.button
      .class("again")
      .attrs({ type: "button" })
      .on("click", StudioMessage.Tuned({ key: "hand", value: (thread.hand % 20) + 1 }))
      .children(h.span.attr("aria-hidden", "true").children("↻"), "another hand"),
  );
};
