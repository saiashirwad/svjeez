import type { Html } from "@effect/ui/html";
import { FINISHES } from "../work/materials.ts";
import { FinishName, StudioMessage } from "../app/state.ts";
import type { StudioModel } from "../app/state.ts";
import { threadOf } from "../app/look.ts";

const RANGES = [
  { key: "pitch", label: "thickness", min: 1.2, max: 6, step: 0.1 },
  { key: "float", label: "length", min: 3, max: 30, step: 0.5 },
  { key: "sheen", label: "sheen", min: 0, max: 1, step: 0.05 },
  { key: "hand", label: "hand", min: 1, max: 20, step: 1 },
] as const;

/** The stitch itself: sliders worked in running stitch up to a lozenge, and the thread's texture. */
export const Ranges = (h: Html.H<StudioMessage>, model: StudioModel) => {
  const thread = threadOf(model.look);

  return h.div.children(
    RANGES.map(({ key, label, min, max, step }) => {
      const value = thread[key];

      return h.div
        .key(key)
        .class("range")
        .children(
          h.span.children(label),
          h.input
            .attrs({ type: "range", min: String(min), max: String(max), step: String(step) })
            .style({ "--p": `${((value - min) / (max - min)) * 100}%` })
            .value(String(value))
            .on("input", ({ value: next }) => StudioMessage.Tuned({ key, value: Number(next) })),
          h.output.children(String(value)),
        );
    }),
    h.div.class("range", "texture").children(
      h.span.children("texture"),
      h.div.class("chips", "small").children(
        FinishName.literals.map((finish) =>
          h.button
            .key(finish)
            .class("chip")
            .attrs({ type: "button", "aria-pressed": String(thread.finish === finish) })
            .on("click", StudioMessage.PickedFinish({ finish }))
            .children(FINISHES[finish]),
        ),
      ),
    ),
  );
};
