import type { Component } from "@effect/ui";
import type { Html } from "@effect/ui/html";
import type { DrawScene } from "../queries/DrawScene.ts";
import { patternOf } from "../work/card.ts";
import { patternIds, StudioMessage } from "../app/state.ts";
import type { StudioModel } from "../app/state.ts";
import { threadOf } from "../app/look.ts";
import { drawnFor, WriteSvg } from "../ui/Svg.ts";

/** The patterns that have a thumbnail: Dori's, and the person's own image once imported. */
export const shownPatterns = (model: StudioModel) =>
  model.image > 0 ? [...patternIds, "image" as const] : patternIds;

/** An input that takes a picture, and reports it once however often the same one is chosen. */
const imageInput = (h: Html.H<StudioMessage>) =>
  h.input
    .attrs({ type: "file", accept: "image/*" })
    .value("")
    .on("change", ({ files }) =>
      files[0] ? StudioMessage.ChoseImage({ file: files[0] }) : undefined,
    );

/**
 * The patterns, each a thumbnail stitched coarse in the look's thread, colours and cloth, and last the person's own
 * image: a "+" that takes a picture until there is one, then a tile like the rest that a picture can replace.
 */
export const Patterns = (
  h: Html.H<StudioMessage>,
  model: StudioModel,
  thumbs: Component.KeyedResults<typeof DrawScene>,
) =>
  h.div.class("patterns").children(
    shownPatterns(model).map((id) =>
      h.div
        .key(id)
        .class("tile")
        .children(
          h.button
            .attrs({ type: "button", "aria-pressed": String(model.look.pattern === id) })
            .on("click", StudioMessage.PickedPattern({ pattern: id }))
            .children(
              h.div.onMount(WriteSvg({ svg: drawnFor(thumbs, thumbArgs(model, id)) })),
              h.span.children(patternOf(id).name),
            ),
          id === "image" &&
            h.label
              .class("replace")
              .attr("title", "Replace the image")
              .children("Replace", imageInput(h)),
        ),
    ),
    model.image === 0 &&
      h.label
        .key("add")
        .class("tile", "add")
        .children(h.b.children("+"), h.span.children("Your image"), imageInput(h)),
    model.note !== null && h.p.class("note").children(model.note),
  );

/** A pattern's thumbnail: it shows the finish and the cloth's weave; its colours and dye are CSS. */
export const thumbArgs = (model: StudioModel, pattern: (typeof patternIds)[number] | "image") => ({
  spec: {
    _tag: "Thumbnail" as const,
    pattern,
    finish: threadOf(model.look).finish,
    weave: model.look.weave,
    image: pattern === "image" ? model.image : 0,
  },
  prefix: `th-${pattern}-`,
});
