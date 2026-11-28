export { scene, type SceneOptions } from "./author/lower";

export {
  Group,
  Picture,
  Run,
  Sequence,
  Series,
  Shape,
  Text,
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
  type SeriesProps,
  type StrokeProps,
  type TextChild,
  type TextStrokeProps,
  type Backdrop,
} from "./author/nodes";

export { type Ref, type Anchor, type Edge, type Place } from "./author/refs";

export type { Origin } from "./author/settle";

export { component, type ComponentOptions, type Slots } from "./author/component";

export { Fragment, h, type HProps } from "./h";

export { context, durationOf, type Context } from "./author/expand";

export type { StandardJSONSchemaV1, StandardSchemaV1, JsonSchema } from "./author/standard";

export {
  Align,
  Center,
  Grid,
  spread,
  Stack,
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

export { Arrow, type ArrowProps } from "./author/arrow";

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
  reversed,
  rotated,
  scaled,
  spline,
  type AroundOptions,
  type PointAt,
  type SplineOptions,
} from "./author/geometry";

export {
  blob,
  brush,
  Limb,
  limb,
  scatter,
  type BlobOptions,
  type BrushOptions,
  type BrushPlace,
  type LimbOptions,
  type LimbPose,
  type LimbPoseProps,
  type LimbProps,
  type ScatterOptions,
} from "./author/draw";

export {
  linear,
  noise,
  none,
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
  type LinearAcrossOptions,
  type LinearOptions,
  type RadialAcrossOptions,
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
  keyframes,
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

export {
  through,
  within,
  type Derived,
  type MapOptions,
  type Source,
  type Together,
  type ValuesOf,
} from "./author/derived";

export { timeAt } from "./author/window";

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

export { Slot, type SlotProps } from "./author/slot";

export {
  Shader,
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

export {
  chars,
  typed,
  words,
  type Caret,
  type Split,
  type Typed,
  type TypedOptions,
} from "./author/typed";

export {
  defaults,
  param,
  parse,
  type Values,
  type ChoiceParam,
  type ColorParam,
  type EasingParam,
  type Extras,
  type Fields,
  type Handles,
  type ItemValue,
  type Json,
  type JsonObject,
  type ListParam,
  type NumberParam,
  type Param,
  type Range,
  type ScalarParam,
  type Schema,
  type TextParam,
} from "./params";

export { picture, type PictureData } from "./author/picture";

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

export { type SeriesShare, type Share } from "./author/series-share";
