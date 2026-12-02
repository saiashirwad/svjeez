export { scene, type SceneOptions } from "./author/lower";

export {
  group,
  run,
  sequence,
  shape,
  text,
  ref,
  type Bounds,
  type Child,
  type GroupProps,
  type SceneElement,
  type ShapeProps,
  type TextProps,
  type Common,
  type PictureProps,
  type RunProps,
  type RunStyle,
  type SequenceProps,
  type StrokeProps,
  type TextChild,
  type TextStrokeProps,
  type Backdrop,
} from "./author/nodes";

export { type Ref, type Anchor, type Edge, type Place } from "./author/refs";

export type { Origin } from "./author/settle";

export {
  component,
  type Component,
  type ComponentIdentity,
  type ComponentOptions,
} from "./author/component";

export { context, type Context } from "./author/expand";

export type { StandardJSONSchemaV1, StandardSchemaV1, JsonSchema } from "./author/standard";

export {
  align,
  center,
  grid,
  stack,
  type StackAlignment,
  type AlignProps,
  type Alignment,
  type Distribute,
  type GridProps,
  type Justify,
  type StackProps,
  type CenterProps,
} from "./author/layout";

export type { AnchorPlace, TextAnchorPlace } from "./author/pin";

export { arrow, type ArrowProps } from "./author/arrow";

export {
  alpha,
  arc,
  circle,
  ellipse,
  line,
  mix,
  path,
  polygon,
  rect,
  tokens,
  type Color,
  type Geometry,
  type Paint,
  type ArcOptions,
  type Hex,
  type PathBuilder,
  type RectOptions,
  type Theme,
  type Token,
} from "./author/values";

export { subtract } from "./author/holes";

export { random } from "./author/random";

export {
  along,
  around,
  bounds,
  length,
  merge,
  mirrored,
  moved,
  pointAt,
  polar,
  reversed,
  rotated,
  scaled,
  spline,
  type AroundOptions,
  type PointAt,
  type SplineOptions,
} from "./author/geometry";

export {
  brush,
  limb,
  rig,
  scatter,
  type BrushOptions,
  type BrushPlace,
  type LimbOptions,
  type LimbPose,
  type LimbPoseProps,
  type RigProps,
  type ScatterOptions,
} from "./author/draw";

export {
  linear,
  noise,
  pattern,
  radial,
  type Noise,
  type NoiseOptions,
  type None,
  type PaintLayer,
  type Paints,
  type Pattern,
  type PatternOptions,
  type RadialFit,
  type Stops,
  type Gradient,
  type LinearAngleOptions,
  type LinearOptions,
  type LinearPointsOptions,
  type RadialBoxOptions,
  type RadialCircleOptions,
  type RadialOptions,
  type RadialShape,
} from "./author/paint";

export {
  adjust,
  blur,
  displace,
  emboss,
  shadow,
  type EmbossOptions,
  type AdjustOptions,
  type DisplaceOptions,
  type Effect,
  type ShadowOptions,
} from "./author/effects";

export {
  track,
  type Anim,
  type Goal,
  type Keyframe,
  type Track,
  type Layer,
  type LayerValues,
  type Layers,
  type TransitionOptions,
} from "./author/track";

export type { LoopOptions } from "./model/steps";

export type { Derived, MapOptions, Source, Together, ValuesOf } from "./author/derived";

export {
  enter,
  exit,
  ride,
  sampled,
  wiggle,
  type EnterOptions,
  type ExitOptions,
  type SampledOptions,
  type WiggleOptions,
  type RideOptions,
  type Sampled,
  type SampledAll,
} from "./author/recipes";

export { ease, type Curve, type Spring, type SpringOptions, type CurveFn } from "./author/spring";

export {
  span,
  type Interval,
  type PaceOptions,
  type Span,
  type When,
  type OpenSpan,
} from "./author/span";

export { clock, type Clock } from "./author/clock";

export {
  shown,
  timeline,
  type Plan,
  type Stage,
  type ShownOptions,
  type Timeline,
  type TimelineOptions,
} from "./author/timeline";

export { slot, type SlotProps } from "./author/slot";

export {
  shader,
  type ShaderInput,
  type ShaderInputs,
  type ShaderProps,
  type ShaderSees,
} from "./author/shader";

export { morph, type MorphOptions } from "./author/morph";

export {
  count,
  numeral,
  type Count,
  type CountOptions,
  type NumberFormat,
  type NumeralOptions,
  type TextContent,
} from "./author/count";

export { typed, type Caret, type Split, type Typed, type TypedOptions } from "./author/typed";

export { picture, type PictureData, type PictureSize } from "./author/picture";

export {
  font,
  type Font,
  type FontFamily,
  type FontOptions,
  type FontSource,
  type FontValue,
  type MeasureOptions,
  type SystemFontOptions,
  type PathOptions,
  type TextPath,
  type GlyphPath,
  type FontKind,
  type FontBytes,
} from "./font/font";

export { type TextFitOptions, type TextAlign } from "./author/text";

export { type Vec, type Scene, type Scheme } from "./model/ir";

export type { Ease, Seconds } from "./model/time";
