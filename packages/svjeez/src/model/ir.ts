import type { FontFamily } from "../font/font";
import type { Ease, Seconds } from "./time";

export interface Scene {
  readonly size: Vec;
  readonly duration: Seconds;
  readonly title: string;
  readonly desc?: string;
  readonly loop: boolean;
  readonly still?: Seconds;
  /** How many times faster the whole scene plays: the loop takes `duration / speed` seconds. */
  readonly speed?: number;
  /** The stages of the scene's timeline, which the CLI takes by name in place of a time. */
  readonly stages?: ReadonlyArray<{
    readonly name: string;
    readonly start: Seconds;
    readonly end: Seconds;
  }>;
  readonly tokens: Readonly<Record<string, TokenValue>>;
  readonly fonts: Readonly<Record<string, FontFamily>>;
  readonly root: GroupNode;
}

export interface Authored {
  readonly layout?: {
    readonly container: "stack" | "grid" | "center" | "align";
    readonly direction?: "row" | "column";
    readonly gap?: Vec;
  };
  readonly wrap?: { readonly width: number; readonly cuts: ReadonlyArray<number> };
  readonly backdrop?: true;
  /** A group placed by at or an anchor: the point it was given is matched to its box as it is at 0s. */
  /** The point of its box it is placed by, as fractions from the top left. */
  readonly pinned?: Vec;
  readonly ends?: ReadonlyArray<string>;
  readonly count?: {
    readonly ticks: ReadonlyArray<{ readonly t: Seconds; readonly text: string }>;
  };
  /** A `picture()` whose zoom or focus moves: its box is the frame the picture is clipped to, not its children's. */
  readonly frame?: true;
  /** A `group()` given a width or height: its box runs from its own 0 to that length on that axis. */
  readonly size?: { readonly width?: number; readonly height?: number };
}

export type { Ease, Seconds };

export type Vec = readonly [x: number, y: number];

export interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** A color scheme: what `prefers-color-scheme` answers. */
export type Scheme = "light" | "dark";

export type Rgba = readonly [r: number, g: number, b: number, a: number];

export interface TokenValue {
  readonly light: Rgba;
  readonly dark: Rgba;
  /** A token made by mix(): `share` of `a` blended into `b`. */
  readonly mix?: { readonly a: Color; readonly b: Color; readonly share: number };
}

export interface Token {
  readonly kind: "token";
  readonly name: string;
}

export type Color = Rgba | Token;

export interface Lane<T> {
  readonly kind: "lane";
  readonly keys: readonly [Key<T>, Key<T>, ...Array<Key<T>>];
  readonly period?: Seconds;
}

export interface Key<T> {
  /** Where the motion that ends at this key was written, when tracing. */
  readonly source?: Source;
  readonly t: Seconds;
  readonly value: T;
  readonly ease?: Ease;
  readonly via?: readonly [control1: Vec, control2: Vec];
}

export type Animated<T> = T | Lane<T>;

export type Cubic = readonly [control1: Vec, control2: Vec, to: Vec];

export interface Contour {
  readonly start: Vec;
  readonly curves: ReadonlyArray<Cubic>;
  readonly closed: boolean;
}

export type Geometry =
  | {
      readonly kind: "rect";
      readonly size: Vec;
      readonly radius: readonly [number, number, number, number];
    }
  | { readonly kind: "ellipse"; readonly radius: Vec }
  | {
      readonly kind: "arc";
      readonly radius: number;
      readonly start: number;
      readonly sweep: number;
    }
  | { readonly kind: "line"; readonly from: Vec; readonly to: Vec }
  | { readonly kind: "points"; readonly points: ReadonlyArray<Vec>; readonly closed: boolean }
  | {
      readonly kind: "path";
      readonly contours: ReadonlyArray<Contour>;
      readonly rule: "nonzero" | "evenodd";
    };

export interface Stop {
  readonly offset: number;
  readonly color: Color;
}

export type Gradient =
  | {
      readonly kind: "linear";
      readonly from: Vec;
      readonly to: Vec;
      readonly stops: ReadonlyArray<Stop>;
    }
  | {
      readonly kind: "radial";
      readonly center: Vec;
      /** The horizontal radius; a circle's radius when `squash` is absent. */
      readonly radius: number;
      /** Vertical radius over horizontal radius for an ellipse; absent for a circle. */
      readonly squash?: number;
      readonly stops: ReadonlyArray<Stop>;
    };

export interface Pattern {
  readonly kind: "pattern";
  readonly size: Vec;
  readonly offset: Animated<Vec>;
  readonly rotate?: number;
  readonly tile: GroupNode;
}

export type Paint = Color | Gradient | Pattern;

/** How a node composites onto what is drawn beneath it inside its group. Normal is the absence of one. */
export type Blend =
  | "multiply"
  | "screen"
  | "overlay"
  | "darken"
  | "lighten"
  | "color-dodge"
  | "color-burn"
  | "hard-light"
  | "soft-light"
  | "difference"
  | "exclusion"
  | "hue"
  | "saturation"
  | "color"
  | "luminosity";

export interface Stroke {
  readonly color: Animated<Paint>;
  readonly width: Animated<number>;
  readonly cap: "butt" | "round" | "square";
  readonly join: "sharp" | "round" | "flat";
  readonly dash?: ReadonlyArray<number>;
  readonly dashOffset?: Animated<number>;
  /** The stroke keeps its width when the node is scaled. */
  readonly fixedWidth: boolean;
  readonly under: boolean;
}

export interface Layer {
  readonly offset: Animated<Vec>;
  readonly rotate: Animated<number>;
  readonly scale: Animated<Vec>;
  /** Degrees of shear along x in the layer's own frame, applied before scale and rotate. */
  readonly skew: Animated<number>;
  readonly opacity: Animated<number>;
}

export type Effect =
  | { readonly kind: "blur"; readonly radius: Animated<number> }
  | {
      readonly kind: "adjust";
      readonly saturate: Animated<number>;
      readonly hue: Animated<number>;
      readonly brightness: Animated<number>;
      readonly contrast: Animated<number>;
    }
  | {
      readonly kind: "displace";
      readonly scale: Animated<number>;
      readonly frequency: Animated<number>;
      readonly seed: number;
      readonly octaves: number;
    }
  | {
      readonly kind: "shadow";
      readonly offset: Animated<Vec>;
      readonly blur: Animated<number>;
      readonly color: Animated<Color>;
      readonly opacity: Animated<number>;
    }
  /** Repaints the node's alpha with noise mapped through a color ramp: what a `noise()` fill lowers to. */
  | {
      readonly kind: "noise";
      readonly frequency: Animated<Vec>;
      readonly octaves: number;
      readonly seed: number;
      readonly type: "fractal" | "turbulence";
      readonly stitch: boolean;
      readonly stops: ReadonlyArray<Stop>;
    }
  /** Lights the node's own alpha as a bump map, so it reads as raised. */
  | {
      readonly kind: "emboss";
      /** Degrees clockwise from +x (y points down) toward the light. */
      readonly azimuth: number;
      /** Degrees up from the surface toward the light. */
      readonly elevation: number;
      readonly depth: number;
      readonly radius: number;
      readonly color: Color;
      readonly specular: number;
    };

export interface Source {
  readonly file: string;
  readonly line: number;
  readonly column?: number;
}

/** What page code writes into one field of a shader's uniform buffer each frame. */
export type ShaderValue =
  /** Seconds since the shader started. */
  | { readonly kind: "time" }
  /** The canvas's width and height in device pixels. */
  | { readonly kind: "resolution" }
  /** How far the named clock has run, from 0 to 1. */
  | { readonly kind: "clock"; readonly clock: string }
  | { readonly kind: "number"; readonly value: number }
  | { readonly kind: "vec"; readonly value: Vec }
  /** A point in the slot's pixels, from its top left corner; the layout puts it where its anchor rests. */
  | { readonly kind: "point"; readonly value: Vec }
  /** A color's red, green and blue from 0 to 1, in each color scheme. */
  | { readonly kind: "color"; readonly light: Rgb; readonly dark: Rgb };

export type Rgb = readonly [red: number, green: number, blue: number];

/** A named field of a shader's uniform struct, `at` bytes in. */
export type ShaderField = ShaderValue & { readonly name: string; readonly at: number };

/** The WGSL a `shader()` is drawn with, and the uniform struct it reads, `size` bytes of `fields`. */
export interface ShaderMark {
  readonly wgsl: string;
  readonly size: number;
  readonly fields: ReadonlyArray<ShaderField>;
}

/** The clock a node's animations run on when page code drives them: its name, where it plays in the static file, and its length. */
export interface ClockMark {
  readonly name: string;
  readonly start: Seconds;
  readonly duration: Seconds;
}

interface Base {
  readonly key: string;
  /** The `id` its author gave it, scoped by the components it sits in (`card1/note`). Unique in the scene. */
  readonly id?: string;
  readonly name?: string;
  readonly source?: Source;
  readonly box: Box;
  readonly at: Animated<Vec>;
  readonly origin: Vec;
  readonly layers: ReadonlyArray<Layer>;
  readonly clip?: Animated<Geometry>;
  readonly mask?: SceneNode;
  readonly effects: ReadonlyArray<Effect>;
  readonly blend?: Blend;
  /** The one color scheme it shows in; it shows in both without one. */
  readonly scheme?: Scheme;
  readonly authored?: Authored;
  /** The name of the `slot()` this group is: page code puts its own HTML in the group's box. */
  readonly slot?: string;
  /** Set on a `shader()`'s group, which is also a slot: what a page draws in the box. */
  readonly shader?: ShaderMark;
  /** Set on the top nodes of a clocked `sequence()`; the nodes inside them run on that clock too. */
  readonly clock?: ClockMark;
}

export interface GroupNode extends Base {
  readonly kind: "group";
  readonly children: ReadonlyArray<SceneNode>;
}

export interface ShapeNode extends Base {
  readonly kind: "shape";
  readonly geometry: Animated<Geometry>;
  readonly fill?: Animated<Paint> | undefined;
  readonly fillOpacity?: Animated<number>;
  readonly stroke?: Stroke | undefined;
  readonly trim?: Animated<Vec> | undefined;
}

export interface Face {
  readonly family: string;
  readonly weight: number;
  readonly italic: boolean;
}

export interface TextRun {
  readonly text: string;
  readonly at: Vec;
  readonly advances: ReadonlyArray<number>;
  /** Extra space after every glyph, already part of `advances`. */
  readonly letterSpacing?: number;
  readonly face: Face;
  readonly fill: Animated<Paint>;
  readonly opacity?: Animated<number>;
  readonly outline?: ReadonlyArray<Contour>;
  /** Set by the viewer's own layout right after the run before it, with no x of its own, for text whose widths are only estimated. */
  readonly flow?: boolean;
  /** 1 while the run is shown, 0 while it is hidden but keeps its room (CSS `visibility`). Shown always when absent. */
  readonly shown?: Animated<number>;
}

export interface TextLine {
  readonly at: Vec;
  readonly runs: ReadonlyArray<TextRun>;
}

export interface TextNode extends Base {
  readonly kind: "text";
  readonly size: number;
  readonly fillOpacity?: Animated<number>;
  readonly stroke?: Stroke;
  readonly trim?: Animated<Vec>;
  readonly lines: ReadonlyArray<TextLine>;
  /** The point of each line the viewer holds still, for text whose widths are only estimated: its middle or its end. Its start when absent. */
  readonly textAnchor?: "middle" | "end";
  /** Text set along an outline, from `start` (a fraction of its length), aligned to that point. */
  readonly along?: {
    readonly path: Geometry;
    readonly start: Animated<number>;
    readonly align: "start" | "center" | "end";
  };
}

export interface PictureNode extends Base {
  readonly kind: "picture";
  readonly size: Vec;
  readonly href: string;
  /** The picture's own size, and the part of it the box shows as x, y, width, height in those units. */
  readonly natural: Vec;
  readonly view?: readonly [number, number, number, number] | undefined;
}

export type SceneNode = GroupNode | ShapeNode | TextNode | PictureNode;
