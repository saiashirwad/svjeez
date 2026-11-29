import { Query } from "@effect/ui";
import { Effect, Schema } from "effect";
import { emitSvg } from "svjeez/render";
import { FinishName, HexText, PaceName, PatternName, WeaveName } from "../app/state.ts";
import { card, HEIRLOOM, heirloom, stitched, swatch, thumbnail } from "../work/card.ts";

const CardLook = Schema.Struct({
  pattern: PatternName,
  pitch: Schema.Finite,
  float: Schema.Finite,
  seed: Schema.optionalKey(Schema.Finite),
  finish: FinishName,
  weave: WeaveName,
  /** Which imported image the pattern "image" is; each is a new drawing. */
  image: Schema.Finite,
});

/** What to draw: the card, at rest or worked in at a pace, a pattern's thumbnail, a layer of age, or a patch of cloth. */
const Spec = Schema.Union([
  Schema.TaggedStruct("Card", { look: CardLook }),
  Schema.TaggedStruct("Stitch", { look: CardLook, pace: PaceName, masked: Schema.Boolean }),
  Schema.TaggedStruct("Thumbnail", {
    pattern: PatternName,
    finish: FinishName,
    weave: WeaveName,
    image: Schema.Finite,
  }),
  Schema.TaggedStruct("Heirloom", {
    layer: Schema.Literals(HEIRLOOM),
    pattern: PatternName,
    seed: Schema.Finite,
    /** Which imported image the pattern "image" is. */
    image: Schema.Finite,
  }),
  Schema.TaggedStruct("Swatch", {
    weave: WeaveName,
    size: Schema.Tuple([Schema.Finite, Schema.Finite]),
    /** A dye of its own, or the chosen ground. */
    dye: Schema.NullOr(HexText),
  }),
]);
export type Spec = typeof Spec.Type;

/**
 * A scene drawn to SVG, its ids under `prefix` so many can sit inline on one page. Its colours inherit the page's
 * CSS variables, so a drawing never goes stale and a recolour never draws it again.
 */
export class DrawScene extends Query.Service<DrawScene>()("embroidery/DrawScene", {
  args: { spec: Spec, prefix: Schema.String },
  success: Schema.Struct({ svg: Schema.String }),
  staleTime: "Infinity",
  idleTimeToLive: "60 seconds",
}) {
  static readonly layer = this.toLayer(({ spec, prefix }) =>
    Effect.sync(() => {
      const drawn =
        spec._tag === "Card"
          ? card(spec.look)
          : spec._tag === "Stitch"
            ? stitched(spec.look, spec.pace, spec.masked)
            : spec._tag === "Thumbnail"
              ? thumbnail(spec.pattern, spec.finish, spec.weave)
              : spec._tag === "Heirloom"
                ? heirloom(spec.layer, spec.pattern, spec.seed)
                : swatch(spec.weave, spec.size, spec.dye ?? undefined);
      const resolve = Object.fromEntries(
        Object.keys(drawn.tokens).map((name) => [name, "inherit"]),
      );
      const svg = emitSvg(drawn, { prefix, resolve, ids: spec._tag === "Heirloom" });
      // A wear event's id is `e<n>~<born>~<rate>~<grow>`: the page shows it from those, as CSS variables on it.
      return {
        svg: svg.replaceAll(
          / data-svz-id="e\d+~([\d.]+)~([\d.]+)~([\d.]+)"/g,
          ' class="ev" style="--born:$1;--rate:$2;--grow:$3"',
        ),
      };
    }),
  );
}
