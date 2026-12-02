import type { LaneReport } from "./model/backend";
import type { Scene } from "./model/ir";
import { isScene } from "./model/is-scene";
import { emitSvg } from "./svg/svg";
import { startTrace, stopTrace } from "./svg/traced";
import { validateSvg } from "./svg/validate";

/** What `svjeez svg --json` prints: the SVG, its warnings, every animated lane, and the scene's timing. */
export interface SvgBuild {
  readonly svg: string;
  readonly warnings: ReadonlyArray<string>;
  readonly lanes: ReadonlyArray<LaneReport>;
  /** Present when the scene is animated. */
  readonly clock?: {
    readonly duration: number;
    readonly loop: boolean;
    /** The named stages of the scene's timeline, in scene seconds, for a scrubber to mark. */
    readonly stages?: ReadonlyArray<{
      readonly name: string;
      readonly start: number;
      readonly end: number;
    }>;
  };
}

export interface BuildOptions {
  readonly within?: string;
  /** Emit `data-svz-id` on every element that has an id. */
  readonly ids?: boolean;
}

/**
 * Starts tracing where scenes are written and returns the function that stops it. With `within`, a directory, every
 * lane says where in the files under it it was written. Tracing is global, so trace one build at a time.
 */
export const trace = ({ within }: BuildOptions = {}): (() => void) => {
  startTrace(within === undefined ? {} : { within });

  return stopTrace;
};

/** Emits a scene, or passes an SVG string through, with its warnings and lanes. Run it while `trace` is on. */
export const emitBuild = (
  value: Scene | string,
  { within, ids = false }: BuildOptions = {},
): SvgBuild => {
  const diagnosed: Array<string> = [];
  const lanes: Array<LaneReport> = [];

  const out = isScene(value)
    ? emitSvg(value, {
        ids,
        onWarning: (warning) => diagnosed.push(warning.message),
        onLane: (lane) => lanes.push(lane),
        sources: within !== undefined,
      })
    : value;

  return {
    svg: out,
    warnings: [...diagnosed, ...validateSvg(out).warnings],
    lanes,
    ...(isScene(value) && {
      clock: {
        duration: value.duration,
        loop: value.loop,
        ...(value.stages && { stages: value.stages }),
      },
    }),
  };
};

/** Builds what `load` makes, a scene or an SVG string, traced from start to end: `trace` and `emitBuild` in one. */
export const build = async (
  load: () => Promise<Scene | string>,
  options: BuildOptions = {},
): Promise<SvgBuild> => {
  const stop = trace(options);

  try {
    return emitBuild(await load(), options);
  } finally {
    stop();
  }
};
