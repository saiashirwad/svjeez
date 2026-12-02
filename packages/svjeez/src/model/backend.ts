import type { Animated, Ease, Scene, SceneNode, Source } from "./ir";
import { nodeName } from "./naming";
import { isLane } from "./lane";
import { walkScene } from "./walk";

export interface SvgWarning {
  readonly severity: "warning";
  readonly key: string;
  readonly message: string;
  readonly source?: Source;
}

/** One animated lane emitted in the SVG: what moves, where it was written, how it is driven, when. */
export interface LaneReport {
  readonly key: string;
  /** The node's author-facing name, when the scene carries it. */
  readonly name?: string;
  readonly source?: Source;
  readonly lane: string;
  readonly backend: "css" | "smil";
  readonly spans: ReadonlyArray<{
    readonly start: number;
    readonly duration: number;
    readonly ease?: Ease;
    /** Where the `span(…)` or track call that made it was written, when tracing. */
    readonly source?: Source;
  }>;
  readonly period?: number;
}

export interface SvgDiagnostic {
  readonly warning: SvgWarning;
  readonly fix: string;
}

const SOFT = 1.5;

const softens = (radius: Animated<number>): boolean => {
  const values = isLane(radius) ? radius.keys.map((key) => key.value) : [radius];

  return Math.min(...values) < SOFT && Math.max(...values) > 0;
};

const hasSoftBlur = (node: SceneNode): boolean =>
  node.effects.some((effect) => {
    const soft =
      effect.kind === "blur" ? effect.radius : effect.kind === "shadow" ? effect.blur : undefined;

    return soft !== undefined && softens(soft);
  });

const hasMovingDashedTrim = (node: SceneNode): boolean =>
  node.kind === "shape" &&
  node.stroke?.dash !== undefined &&
  node.stroke.cap !== "butt" &&
  node.trim !== undefined &&
  (isLane(node.trim) || isLane(node.geometry));

export const svgWarnings = (scene: Scene): Array<SvgDiagnostic> => {
  const out: Array<SvgDiagnostic> = [];

  walkScene(scene, (node) => {
    if (hasSoftBlur(node)) {
      out.push({
        warning: {
          severity: "warning",
          key: node.key,
          message: `${nodeName(node)} uses a blur under 1.5 units, which SVG draws differently: WebKit draws any blur under about 1.5 units about that soft, so a blur that eases out to 0 looks softer there in its last moments. Chromium and Firefox draw it exactly.`,
          ...(node.source && { source: node.source }),
        },
        fix: "Keep it if the difference is fine for SVG, or draw it without a blur under 1.5 units.",
      });
    }

    if (hasMovingDashedTrim(node)) {
      out.push({
        warning: {
          severity: "warning",
          key: node.key,
          message: `${nodeName(node)} uses a dashed stroke trimmed while it moves, which SVG draws differently: a dash that starts just past a moving end of the trim can show a sliver of its cap there. Butt caps, a still trim or no dash draw it exactly.`,
          ...(node.source && { source: node.source }),
        },
        fix: "Keep it if the difference is fine for SVG, or draw it without a dashed stroke trimmed while it moves.",
      });
    }
  });

  return out;
};
