export { expand } from "./author/expand";

export { emitSvg, type SvgOptions } from "./svg/svg";

export { build, emitBuild, trace, type BuildOptions, type SvgBuild } from "./build";

export { loadTypeGpu, type LoadTypeGpuOptions } from "./load-typegpu";

export type { LaneReport, SvgWarning } from "./model/backend";

export { isLane } from "./model/lane";

export { boxesOf, hitTest, placements, type Matrix, type Placed } from "./check/boxes";

export { valueAt } from "./model/sample";

export { isScene } from "./model/is-scene";

export { SceneError, type Where } from "./model/scene-error";

export { UsageError } from "./usage-error";

export {
  RULES,
  type Code,
  type Problem,
  type Related,
  type Severity,
} from "./check/inspect-context";

export { check, type Check, type CheckOptions } from "./check/report";

export { costOf, type Cost } from "./svg/cost";

export { validateSvg, type ValidationResult } from "./svg/validate";

export { setHost, type Host } from "./host";

export {
  describe,
  type Description,
  type DescribedFrame,
  type DescribedNode,
  type NodeTimeline,
} from "./check/describe";

export type * as Model from "./model/ir";

export type { Scene } from "./model/ir";

export { componentMeta, isComponent, type ComponentMeta } from "./author/component";

export { isStandardJsonSchema } from "./author/standard";

export { easeAt } from "./model/ease-at";
