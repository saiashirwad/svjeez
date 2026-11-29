import type { Component } from "@effect/ui";
import type { Html } from "@effect/ui/html";
import type { DrawScene } from "../queries/DrawScene.ts";
import { patternOf } from "../work/card.ts";
import { patternIds, StudioMessage } from "../app/state.ts";
import type { StudioModel } from "../app/state.ts";
import { threadOf } from "../app/look.ts";
import { drawnFor, WriteSvg } from "../ui/Svg.ts";

/** The patterns, each a thumbnail stitched coarse in the look's thread, colours and cloth. */
export const Patterns = (
  h: Html.H<StudioMessage>,
  model: StudioModel,
  thumbs: Component.KeyedResults<typeof DrawScene>,
) =>
  h.div.class("patterns").children(
    patternIds.map((id) =>
      h.button
        .key(id)
        .attrs({ type: "button", "aria-pressed": String(model.look.pattern === id) })
        .on("click", StudioMessage.PickedPattern({ pattern: id }))
        .children(
          h.div.onMount(WriteSvg({ svg: drawnFor(thumbs, thumbArgs(model, id)) })),
          h.span.children(patternOf(id).name),
        ),
    ),
  );

/** A pattern's thumbnail: it shows the finish and the cloth's weave; its colours and dye are CSS. */
export const thumbArgs = (model: StudioModel, pattern: (typeof patternIds)[number]) => ({
  spec: {
    _tag: "Thumbnail" as const,
    pattern,
    finish: threadOf(model.look).finish,
    weave: model.look.weave,
  },
  prefix: `th-${pattern}-`,
});
