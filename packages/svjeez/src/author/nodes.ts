import { SceneError } from "../model/scene-error";
import type { FontValue } from "../font/font";
import type { Seconds } from "../model/time";
import type { PictureData } from "./picture";
import type { Authored, Blend, Box, Scheme, ShaderMark, Vec } from "../model/ir";
import type { Anchor, Ref } from "./refs";
import type { AnchorPlace, TextAnchorPlace } from "./pin";
import type { Origin, Settle } from "./settle";
import type { MorphElement } from "./morph";
import { isClock } from "./clock";
import type { Clock } from "./clock";
import { isWhen } from "./span";
import type { When } from "./span";
import type { Anim, Layers } from "./track";
import type { Effect } from "./effects";
import type { TextContent } from "./count";
import { isDerived } from "./derived";
import { snapshotProvided, withProvided } from "./expand";
import { scopeId, scopeNow, within } from "./scope";
import type { TextFitOptions } from "./text";
import type { Geometry, Paint } from "./values";
import type { Paints } from "./paint";
import { isArray, isNumber, isObject, isString } from "../model/guards";
import { inList, traced } from "./identity";
import { seamsOf } from "./series-share";
import type { Seams, Share } from "./series-share";
import { isTrack } from "./track";

export { ref } from "./refs";

export interface Common {
  /** Names the node among its siblings. A number is the same as its text, as in React. */
  readonly key?: string | number | undefined;
  /**
   * A name for this node that a ref("id") finds it by, and that `emitSvg(scene, { ids: true })` writes as `data-svz-id`.
   * Inside a component that has an id it is scoped by it: `card1/note`. Unique in its scope.
   */
  readonly id?: string;
  readonly ref?: Ref;
  /** Puts the anchor point of this node's box here (the top-left unless `anchor` says otherwise). Not with `offset`. It places the box (the bounds), so a <Code> whose split drops its first column, or a group holding a caret at x=-6, shifts: use `offset` to place the node's own [0, 0]. */
  readonly at?: Anim<Vec> | Anchor | undefined;
  /**
   * Moves this node's own coordinate frame by this vector: what it draws around [0, 0] lands at the offset. A circle
   * drawn around [0, 0] goes to `offset={[120, 44]}` with no anchor; a text's own [0, 0] is the top-left of its first line.
   * The same as the `offset` of a motion layer, but static or a track. Not with `at` or `anchor`.
   */
  readonly offset?: Anim<Vec> | Anchor | undefined;
  readonly anchor?: AnchorPlace;
  readonly origin?: Origin | undefined;
  readonly rotate?: Anim<number> | undefined;
  readonly scale?: Anim<number> | Anim<Vec> | undefined;
  /** Degrees of shear along x, in the node's own frame: the box leans right for a positive angle, before it is scaled and rotated. */
  readonly skew?: Anim<number> | undefined;
  readonly opacity?: Anim<number> | undefined;
  readonly motion?: Layers | undefined;
  /**
   * Draws only what is inside this outline, in the node's own frame. A clip also sizes the node for layout, refs and `check`:
   * it contributes its content box cut to the clip's bounds, so a long clipped trace in a `stack()` takes the clip's size, not its own.
   * An animated clip counts as the union of its keyframes' bounds, so layout holds still while the clip moves.
   * A clip written as a function of the node's own bounds cuts what it is given, so it sizes the node only as far as it shrinks it.
   */
  readonly clip?: Anim<Geometry> | ((own: Bounds) => Anim<Geometry>);
  readonly mask?: Child | ((own: Bounds) => Child);
  readonly effects?: ReadonlyArray<Effect>;
  /** How it composites onto its earlier siblings. A group whose children blend is isolated, so they blend only with each other; a lone blending child (as under a `clip`) passes its blend to the group, so it blends with what is behind. */
  readonly blend?: "normal" | Blend;
  /**
   * Shows it only in this color scheme (the viewer's `prefers-color-scheme`); without it, it shows in both. It still
   * takes its space in a layout in either, so light and dark alternatives that should sit in one place go in a Group.
   */
  readonly scheme?: Scheme;
}

export interface StrokeProps {
  /** One paint, or layers painted bottom to top (on a `shape()`); `none` leaves the stroke out. */
  readonly paint: Paints;
  readonly width?: Anim<number>;
  /** How an open end is finished: cut flat at the end point, rounded, or squared off half a width past it. */
  readonly cap?: "flat" | "round" | "square";
  /** How a corner is finished: a sharp point, rounded, or cut flat. */
  readonly join?: "sharp" | "round" | "flat";
  readonly dash?: ReadonlyArray<number>;
  /** Slides the dash pattern along the stroke. Needs `dash`. Works with `draw` and `trim`, which reveal the dashed stroke through a mask. */
  readonly dashOffset?: Anim<number>;
  /** Keep the stroke's width when the node is scaled. */
  readonly fixedWidth?: boolean;
  /** Draw the stroke under the fill. */
  readonly under?: boolean;
}

/** Text takes one stroke paint; shapes and backdrops can stack paints. */
export interface TextStrokeProps extends Omit<StrokeProps, "paint"> {
  readonly paint: Anim<Paint>;
}

export interface Bounds extends Box {
  readonly size: Vec;
  readonly center: Vec;
  readonly rect: Geometry;
}

type Radius = number | readonly [number, number, number, number];

export interface Backdrop {
  readonly fill?: Anim<Paint> | undefined;
  readonly stroke?: StrokeProps | undefined;
  readonly radius?: Radius | undefined;
}

export interface ShapeProps extends Common {
  readonly geometry: Anim<Geometry>;
  /** One paint, or layers painted bottom to top: `[gradient, { paint: noise(…), blend: "multiply" }]`. */
  readonly fill?: Paints;
  /** Opacity of the fill alone (0 to 1), so one shape can draw its stroke first and fade in its fill after. */
  readonly fillOpacity?: Anim<number>;
  readonly stroke?: StrokeProps;
  /** Fill rule of a compound path such as `merge(outer, inner)`: "evenodd" cuts holes where contours overlap. Default keeps the geometry's own rule ("nonzero"). */
  readonly rule?: "nonzero" | "evenodd";
  /** How much of the outline is drawn, from 0 to 1: the same as `trim` of [0, draw]. Give draw or trim, not both. */
  readonly draw?: Anim<number>;
  /** The window of the outline that shows, [from, to] from 0 to 1. */
  readonly trim?: Anim<Vec>;
}

export interface RunStyle {
  readonly font?: FontValue;
  readonly weight?: number;
  readonly italic?: boolean;
  readonly fill?: Anim<Paint> | undefined;
  readonly opacity?: Anim<number>;
  /** Extra space after every glyph, in scene units. */
  readonly letterSpacing?: number;
}

export type TextChild =
  | string
  | number
  | SceneElement
  | false
  | null
  | undefined
  | ReadonlyArray<TextChild>;

export interface RunProps extends RunStyle {
  /** One advance per character, in scene units and including any letter spacing, as a browser measured them. The font is then never read, so it can be a WOFF2 or a `font.system()` family. */
  readonly advances?: ReadonlyArray<number>;
}

/** Internal representation retaining `run()` children for lowering. */
export interface LoweredRunProps extends RunProps {
  readonly children?: TextChild;
}

export interface TextProps extends Omit<Common, "anchor"> {
  readonly anchor?: TextAnchorPlace;
  readonly font: FontValue;
  readonly weight?: number;
  readonly italic?: boolean;
  readonly size?: number;
  /** Shrinks the text size to fit within `width` and `lines` (default 1) without forced word cuts. */
  readonly fit?: TextFitOptions;
  /** Balances wrapped lines to a more even width while keeping the same line count. */
  readonly balance?: boolean;
  readonly fill?: Anim<Paint>;
  /** Opacity of the fill alone (0 to 1), useful alongside `draw` + `stroke`. */
  readonly fillOpacity?: Anim<number>;
  readonly letterSpacing?: number;
  readonly stroke?: TextStrokeProps;
  /** Draws glyph outlines stroke-by-stroke from 0 to 1 while preserving `text()` layout and checks. */
  readonly draw?: Anim<number>;
  /** The window of glyph outlines that shows, `[from, to]` from 0 to 1. */
  readonly trim?: Anim<Vec>;
  readonly align?: "start" | "center" | "end";
  readonly width?: number;
  readonly lineHeight?: number;
  /** Sets the text along this outline, on one line: it takes no `width`. */
  readonly along?: Geometry;
  /** Where along the outline the text begins, as a fraction of its length (default 0); `align` is relative to it. */
  readonly start?: Anim<number>;
}

/** Internal representation retaining `text()` children for lowering. */
export interface LoweredTextProps extends TextProps {
  readonly children?: TextContent;
}

export interface PictureProps extends Common {
  readonly src: PictureData;
  readonly width?: number;
  readonly height?: number;
  /**
   * How the picture meets a box whose shape differs from its own, when both `width` and `height` are given:
   * `cover` fills the box and crops the overflow, `contain` shows all of it and leaves the rest empty, `fill`
   * stretches it. Default `cover`. Frame it with `clip`, such as `clip={(own) => rect(own.width, own.height, { radius: 24 })}`.
   */
  readonly fit?: "cover" | "contain" | "fill";
  /**
   * The point of the picture that stays in view when `fit` crops or `zoom` pushes in, as fractions of its width and
   * height. Default `[0.5, 0.5]`; a face a third from the top is `[0.5, 0.33]`. A track pans the picture inside its box.
   */
  readonly focus?: Anim<Vec>;
  /**
   * How far the picture is pushed in past its `fit`, around `focus`: 1 (default) is the fit itself, 1.2 shows the
   * middle 1/1.2 of it. The box stays put, so a track is a camera move inside the frame.
   */
  readonly zoom?: Anim<number>;
}

export interface GroupProps extends Common {
  /**
   * The box's width from the group's own x = 0, in place of the width of what it draws: the size a `stack()`, `grid()`
   * or `center()` gives it, and what refs and `check` read. What it draws may spill past it; nothing is clipped.
   */
  readonly width?: number;
  /** The box's height from the group's own y = 0, in place of the height of what it draws. See `width`. */
  readonly height?: number;
}

/** Plays its children on the scene's clock from `when`, or on a `clock` that page code can drive. Give one of them. */
export type SequenceProps =
  | { readonly when: When; readonly clock?: undefined }
  | { readonly clock: Clock; readonly when?: undefined };

export type SceneElement =
  | {
      readonly type: "group";
      readonly props: GroupProps & Backdrop;
      readonly children: ReadonlyArray<SceneElement>;
      readonly settle?: Settle;
      readonly layout?: Authored["layout"];
      readonly paints?: true;
      /** Set by `slot()`: the name page code finds its box by. */
      readonly slot?: string;
      /** Set by `shader()`: the WGSL its slot is drawn with. */
      readonly shader?: ShaderMark;
      /** Set by `shader()`: the anchors of its point fields, by field name, which layout turns into points. */
      readonly points?: Readonly<Record<string, Anchor>>;
    }
  | { readonly type: "shape"; readonly props: ShapeProps }
  | { readonly type: "text"; readonly props: LoweredTextProps }
  | { readonly type: "run"; readonly props: LoweredRunProps }
  | { readonly type: "picture"; readonly props: PictureProps }
  | {
      readonly type: "sequence";
      readonly start: Seconds;
      readonly duration?: Seconds;
      readonly clock?: Clock;
      readonly children: ReadonlyArray<SceneElement>;
    }
  | {
      readonly type: "fragment";
      readonly children: ReadonlyArray<SceneElement>;
      /** Set on what a `series({ share })` expands to: each child is a `sequence()`, and the keyed nodes carry over. */
      readonly seams?: Seams;
    }
  | MorphElement
  | {
      readonly type: "series";
      readonly gap: Seconds;
      readonly share?: Seams;
      readonly children: ReadonlyArray<SceneElement>;
    };

/** Authoring nodes removed by expansion before a scene is lowered. */
export type Authoring = Extract<SceneElement, { readonly type: "series" }>;

export type NodeElement = Exclude<
  SceneElement,
  { readonly type: "fragment" | "sequence" | "morph" | "run" | Authoring["type"] }
>;

export type Child = SceneElement | boolean | "" | null | undefined | ReadonlyArray<Child>;

export const ELEMENT_TYPES: ReadonlySet<string> = new Set([
  "group",
  "shape",
  "text",
  "run",
  "picture",
  "sequence",
  "fragment",
  "morph",
  "series",
]);

export const isSceneElement = (value: unknown): value is SceneElement =>
  isObject(value) && "type" in value && isString(value.type) && ELEMENT_TYPES.has(value.type);

export const isPropsObject = <T>(value: T): boolean =>
  isObject(value) &&
  !isArray(value) &&
  // An element carries `props` or `children`; a bare `{ type: "text" }` is props with a `type` field.
  !(
    "type" in value &&
    isString(value.type) &&
    ELEMENT_TYPES.has(value.type) &&
    ("props" in value || "children" in value)
  ) &&
  !("kind" in value && (value.kind === "count" || value.kind === "typed")) &&
  !isTrack(value) &&
  !isDerived(value);

const isPropsArg = <P extends object, C>(value: P | C): value is P => isPropsObject(value);

export interface SplitArgs<P extends object, C> {
  readonly props: P;
  readonly children: C | undefined;
}

export const splitArgs = <P extends object, C>(
  propsOrChildren?: P | C,
  children?: C,
): SplitArgs<P, C> => {
  if (propsOrChildren === undefined) {
    // SAFETY: single-arg or omitted-props forms only omit `props` when every property of `P` is optional.
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    return { props: {} as P, children };
  }

  // With two arguments the first is always props.
  if (children !== undefined || isPropsArg(propsOrChildren)) {
    // SAFETY: props by position or narrowed by isPropsObject; any unknown keys or wrong values are checked by the caller.
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    return { props: propsOrChildren as P, children };
  }

  // SAFETY: single-arg form `(children?)` leaves `props` empty; isPropsArg narrowed propsOrChildren to C.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  return { props: {} as P, children: propsOrChildren };
};

export const withCommon = <P extends Pick<Common, "id" | "mask">>(props: P): P => {
  const scopedId = props.id === undefined ? undefined : scopeId(props.id);
  const { mask } = props;
  let boundMask = mask;

  if (typeof mask === "function") {
    const scope = scopeNow();
    const held = snapshotProvided();

    boundMask = (own) => within(scope, () => withProvided(held, () => flat(mask(own))));
  }

  if (scopedId === undefined && boundMask === mask) {
    return props;
  }

  return {
    ...props,
    ...(scopedId !== undefined && { id: scopedId }),
    ...(boundMask !== undefined && { mask: boundMask }),
  };
};

const TYPES: ReadonlySet<string> = new Set([
  "group",
  "shape",
  "text",
  "picture",
  "sequence",
  "fragment",
  "morph",
]);

const isPlaceable = (
  value: SceneElement,
): value is Exclude<SceneElement, { readonly type: "run" | Authoring["type"] }> =>
  isObject(value) && value.type !== "run" && TYPES.has(value.type);

export const sceneElement = (
  value: SceneElement,
  where: string,
): Exclude<SceneElement, { readonly type: "run" | Authoring["type"] }> => {
  if (isObject(value) && value.type === "run") {
    throw new SceneError(
      `${where} holds a run(), which draws only inside a text(). Put it in one, as in text({ font, size, fill }, ["a ", run({ weight: 600 }, "bold"), " word"]).`,
    );
  }

  if (isPlaceable(value)) {
    return value;
  }

  throw new SceneError(
    isString(value) || isNumber(value)
      ? `${where} holds the bare text "${String(value)}". Write text in a text({ font, size, fill }, ...).`
      : `${where} holds ${String(value)}, not a scene node.`,
  );
};

/**
 * Flattens children. When they hold several lists, as in `[...a.map(...), ...b.map(...)]`, each element of a list
 * remembers the list's place among its siblings. Keys stay as written, so `part(key)` finds them; the place only tells
 * apart two lists that both key from 0.
 */
export const flat = (child: Child, list?: string): Array<SceneElement> => {
  if (!child || child === true) {
    return [];
  }

  if (isArray(child)) {
    return child.flatMap((each, index) =>
      isArray(each)
        ? flat(each, list === undefined ? `${index}` : `${list}.${index}`)
        : flat(each, list),
    );
  }

  return list === undefined ? [child] : [inList(child, list)];
};

export function group(props?: GroupProps, children?: Child): SceneElement;
export function group(children?: Child): SceneElement;
export function group(propsOrChildren?: GroupProps | Child, children?: Child): SceneElement {
  const args = splitArgs<GroupProps, Child>(propsOrChildren, children);

  if ("fill" in args.props || "stroke" in args.props || "radius" in args.props) {
    throw new SceneError(
      "group() does not paint a backdrop. Put a shape() behind its children, or use a layout such as stack().",
    );
  }

  return traced(
    { type: "group", props: withCommon(args.props), children: flat(args.children) },
    "group",
  );
}

export const shape = (props: ShapeProps): SceneElement =>
  traced({ type: "shape", props: withCommon(props) }, "shape");

export const text = (props: TextProps, children?: TextContent): SceneElement =>
  traced(
    {
      type: "text",
      props: {
        ...withCommon(props),
        ...(children !== undefined && { children }),
      },
    },
    "text",
  );

export function run(props?: RunProps, children?: TextChild): SceneElement;
export function run(children?: TextChild): SceneElement;
export function run(propsOrChildren?: RunProps | TextChild, children?: TextChild): SceneElement {
  const args = splitArgs<RunProps, TextChild>(propsOrChildren, children);

  return traced({
    type: "run",
    props: {
      ...args.props,
      ...(args.children !== undefined && { children: args.children }),
    },
  });
}

export const sequence = ({ when, clock }: SequenceProps, children?: Child): SceneElement => {
  if (when !== undefined && clock !== undefined) {
    throw new SceneError(
      "sequence() takes when or clock, not both.",
      "Use { when: span(start, duration) } to play on the scene's clock, or { clock } for a clock from clock().",
    );
  }

  if (clock !== undefined) {
    if (!isClock(clock)) {
      throw new SceneError(
        `sequence() takes { clock } with a clock from clock(name, span(start, duration)), got ${String(clock)}.`,
      );
    }

    return traced({
      type: "sequence",
      start: clock.start,
      duration: clock.duration,
      clock,
      children: flat(children),
    });
  }

  if (!isWhen(when)) {
    throw new SceneError(
      `sequence() takes { when: span(start, duration) }, or { when: span(start) } to run to the end, got ${String(when)}.`,
    );
  }

  return traced({
    type: "sequence",
    start: when.start,
    ...(when.duration !== undefined && { duration: when.duration }),
    children: flat(children),
  });
};

export interface SeriesProps {
  /** Seconds between one child's end and the next one's start. Negative overlaps them, as a crossfade wants: `{ gap: -0.4 }` starts each child 0.4s before the one before it ends. */
  readonly gap?: Seconds;
  /**
   * Keys of nodes that carry over from one child to the next, a shared-element transition: where two neighbours both
   * draw a node with the key, both copies tween from the outgoing version to the incoming one over the seam (geometry,
   * paint, stroke, transform, as `morph` blends), so the crossfade shows one node changing rather than two swapping.
   * Each copy stays in its own groups, which may sit, scale or drift apart: the tween runs in scene space. The tween runs over the children's overlap (a negative `gap`); pass `{ keys, over }` to tween over `over` seconds
   * centered on a seam that doesn't overlap, which otherwise snaps.
   *
   * @example
   * series({ gap: -0.6, share: "horizon" }, [
   *   sequence({ when: span(0, 4) }, [shape({ key: "horizon", geometry: arc({ radius: 300, start: -100, sweep: 20 }), ... })]),
   *   sequence({ when: span(0, 4) }, [shape({ key: "horizon", geometry: arc({ radius: 900, start: -95, sweep: 10 }), ... })]),
   * ])
   */
  readonly share?: Share;
}

/** Plays its children one after another: each starts `gap` (default 0) after the one before it ends. Each needs a length, as a root of `sequence({ when: span(0, n) })` gives it. */
export function series(props?: SeriesProps, children?: Child): SceneElement;
export function series(children?: Child): SceneElement;
export function series(propsOrChildren?: SeriesProps | Child, children?: Child): SceneElement {
  const args = splitArgs<SeriesProps, Child>(propsOrChildren, children);
  const { gap = 0, share } = args.props;

  if (!Number.isFinite(gap)) {
    throw new SceneError(`series() needs a finite gap, got ${gap}.`);
  }

  return traced({
    type: "series",
    gap,
    ...(share !== undefined && { share: seamsOf(share) }),
    children: flat(args.children),
  });
}
