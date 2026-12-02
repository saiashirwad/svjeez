import type { LaneReport } from "../model/backend";
import type { Scene } from "../model/ir";
import type { Seconds } from "../model/time";
import { costOf } from "../svg/cost";
import type { Cost } from "../svg/cost";
import { emitSvg } from "../svg/svg";
import { embeddedFontsOf } from "../svg/validate";
import { surveyed } from "./inspect";
import type { Problem } from "./inspect-context";

const FONT_WARN_BYTES = 60 * 1024;

export interface CheckOptions {
  /** Extra moments to sample, in scene seconds. */
  readonly times?: ReadonlyArray<Seconds>;
}

export interface Check {
  /** Errors first, then warnings and info, in paint order. */
  readonly problems: Array<Problem>;
  /** Every animated lane emitted in the SVG. */
  readonly lanes: Array<LaneReport>;
  readonly cost?: Cost;
}

/** The scene model read once, and the SVG it emits: the problems, the lanes, and the SVG itself. */
export const examine = (
  scene: Scene,
  times?: ReadonlyArray<Seconds>,
): Check & { readonly svg?: string } => {
  const { problems, filters } = surveyed(scene, times);
  const lanes: Array<LaneReport> = [];
  const emitted = emitSvg(scene, { sources: true, onLane: (lane) => lanes.push(lane) });

  const whole = embeddedFontsOf(emitted).flatMap(({ label, bytes, reason }): Array<Problem> =>
    reason === undefined
      ? []
      : [
          {
            code: "whole-font",
            severity: "info",
            key: "",
            message: `${label} embeds whole, ${Math.round(bytes / 1024)} KB, because ${reason}.`,
            fix: "Load a TTF with TrueType outlines, or pass subset: false to the font to say the size is fine.",
          },
        ],
  );

  const embedded = embeddedFontsOf(emitted);
  const total = embedded.reduce((sum, { bytes }) => sum + bytes, 0);

  const heavy: Array<Problem> =
    total > FONT_WARN_BYTES
      ? [
          {
            code: "heavy-fonts",
            severity: "warning",
            key: "",
            message: `The embedded fonts weigh ${Math.round(total / 1024)} KB together (${embedded.map(({ label, bytes }) => `${label.replace(/^The embedded font /, "")} ${Math.round(bytes / 1024)} KB`).join(", ")}), over ${FONT_WARN_BYTES / 1024} KB.`,
            fix: 'Use fewer weights, a font that subsets smaller, or fonts: "system" to embed nothing.',
          },
        ]
      : [];

  const dropped = embedded.flatMap(({ label, dropped: left }): Array<Problem> =>
    left === undefined
      ? []
      : [
          {
            code: "subset-dropped",
            severity: "info",
            key: "",
            message: `${label} was subset, and ${left}.`,
            fix: "Nothing to do unless the text stacks combining marks; use precomposed characters (é, not e plus an accent), or font(bytes, { subset: false }) to embed the whole font.",
          },
        ],
  );

  const faces = Object.values(scene.fonts).flatMap((family) => family.faces);

  const estimated: Array<Problem> = faces.some((face) => face.estimated)
    ? [
        {
          code: "estimated-widths",
          severity: "info",
          key: "",
          message:
            "Text is set in the system font stack, so its widths are estimated and a viewer's font may be wider or narrower.",
          fix: 'Embed a font for exact layout: scene({ fonts: { sans: await google("Inter") } }).',
        },
      ]
    : [];

  return {
    problems: [...problems, ...whole, ...heavy, ...dropped, ...estimated],
    lanes,
    cost: { ...costOf(emitSvg(scene)), filters: Math.round(filters / 1e5) / 10 },
    svg: emitted,
  };
};

/** Check a scene without a browser: every problem with its source and fix, and every animated lane. */
export const check = (scene: Scene, options: CheckOptions = {}): Check => {
  const { problems, lanes, cost } = examine(scene, options.times);

  return { problems, lanes, ...(cost && { cost }) };
};
