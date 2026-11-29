import type { Html } from "@effect/ui/html";
import { paceIds, StudioMessage } from "../app/state.ts";
import type { StudioModel } from "../app/state.ts";
import { pinked } from "../ui/pinked.ts";
import { WriteSvg } from "../ui/Svg.ts";
import { Actions } from "./Actions.ts";

const PINKED = pinked(40, 0.9);

const LABELS = { still: "Stitch this", stitching: "Stitching…", stitched: "Stitch again" } as const;

/** The card, the needle's progress along a line of running stitch, and the button and paces that set it going, with keeping and sharing beside them. */
export const Card = (
  h: Html.H<StudioMessage>,
  model: StudioModel,
  options: {
    /** The cloth under the work. */
    readonly cloth: string;
    /** The work: the embroidery on a transparent canvas. */
    readonly svg: string;
    /** Whether the drawing is the one for the model, not the last while a newer one is on its way. */
    readonly settled: boolean;
  },
) =>
  h.div.class("stage").children(
    h.div.class("work").children(
      // The cloth is cut with pinking shears and pinned down; its shadow follows the cut.
      h.div.class("pinned").children(
        h.div.class("cutout").children(
          h.div
            .class("card")
            .style({ clipPath: PINKED })
            .children(
              h.div.class("ground").onMount(WriteSvg({ svg: options.cloth })),
              // Its own layer, so the needle's repaints never raster the cloth.
              h.div.class("needlework").onMount(WriteSvg({ svg: options.svg })),
            ),
        ),
        h.i.class("dpin", "left"),
        h.i.class("dpin", "right"),
      ),
      h.div.class("progress").children(
        // Each run has its own bar, so its animation starts over.
        h.i
          .key(`run-${model.run}`)
          .class(model.needle !== "still" && options.settled && "go")
          .style({ "--dur": `${model.seconds}s` }),
      ),
      h.div.class("frame").children(
        h.button
          .class("sew", model.needle === "stitching" && "busy")
          .attr("type", "button")
          .on("click", StudioMessage.ClickedStitch())
          .children(
            h.svg.attrs({ viewBox: "0 0 24 24", "aria-hidden": "true" }).children(
              h.path.attrs({
                d: "M4.5 19.5 17.6 6.4",
                stroke: "currentColor",
                "stroke-width": "1.9",
                "stroke-linecap": "round",
              }),
              h.ellipse.attrs({
                cx: "19",
                cy: "5",
                rx: "2",
                ry: "1",
                transform: "rotate(-45 19 5)",
                fill: "none",
                stroke: "currentColor",
                "stroke-width": "1.3",
              }),
              h.path.attrs({
                d: "M19.6 4.4c2.6 3.4-1.4 7.6-5.2 6.6S7.2 13.6 5 18",
                stroke: "#c6416e",
                "stroke-width": "1.5",
                "stroke-dasharray": "2.6 1.8",
                fill: "none",
                "stroke-linecap": "round",
              }),
            ),
            h.span.children(LABELS[model.needle]),
          ),
        h.div.class("chips", "small").children(
          paceIds.map((pace) =>
            h.button
              .key(pace)
              .class("chip")
              .attrs({
                type: "button",
                "aria-pressed": String(model.look.pace === pace),
              })
              .on("click", StudioMessage.PickedPace({ pace }))
              .children(pace),
          ),
        ),
        Actions(h, model),
      ),
    ),
  );
