import type { CurveFactory } from "d3-shape";
import {
  type Anim,
  type Paint,
  type Span,
  type Vec,
  type Child,
  type FontValue,
  type StrokeProps,
} from "svjeez";

export type { CurveFactory } from "d3-shape";

export interface BandX {
  readonly kind: "band";
  readonly domain: readonly string[];
  readonly padding?: number;
  readonly format?: (key: string) => string;
}

export interface LinearX {
  readonly kind: "linear";
  readonly domain?: readonly [number, number];
  readonly ticks?: number;
  readonly format?: (value: number) => string;
}

export type XScale = BandX | LinearX;

export interface YScale {
  readonly domain?: readonly [number, number];
  readonly ticks?: number;
  readonly zero?: boolean;
  readonly format?: (value: number) => string;
}

export type Datum<X extends string | number = string | number> = readonly [x: X, y: number];

export interface SeriesOptions {
  readonly color: Paint;
  readonly name?: string;
  /** How much of the series is drawn, from 0 to 1: a number or a track. */
  readonly draw?: Anim<number>;
}

export interface BarsOptions extends SeriesOptions {
  /**
   * When each bar starts growing. A number is the share of the draw spent staggering the starts,
   * from 0 to below 1 (default 0.3): every bar then takes the rest of the draw. A function
   * `(band, bands) => start` gives each bar's start as a share of the draw, from 0 to below 1;
   * each bar then grows from its start to the end of the draw.
   */
  readonly stagger?: number | ((band: number, bands: number) => number);
  readonly radius?: number;
  readonly values?: boolean | ((value: number) => string);
}

export interface LineOptions extends SeriesOptions {
  /** How the line runs between points: `curve.monotone`, or any d3-shape curve. Default `curve.linear`. */
  readonly curve?: CurveFactory;
  readonly dots?: boolean | number;
  /** Restyles the line over its default: the series color, width 2.5, round cap and join. */
  readonly stroke?: Partial<StrokeProps>;
  readonly label?: string;
}

export interface AreaOptions extends LineOptions {
  readonly baseline?: number;
  readonly line?: boolean;
}

export type Series =
  | {
      readonly kind: "bars";
      readonly data: readonly Datum<string>[];
      readonly options: BarsOptions;
    }
  | { readonly kind: "line"; readonly data: readonly Datum[]; readonly options: LineOptions }
  | { readonly kind: "area"; readonly data: readonly Datum[]; readonly options: AreaOptions };

export interface Plot {
  readonly size: Vec;
  readonly bandwidth: number;
  x(value: string | number): number;
  y(value: number): number;
}

export interface ChartProps {
  readonly size: Vec;
  readonly x: XScale;
  readonly series: readonly Series[];
  readonly font: FontValue;
  readonly axis: Paint;
  readonly label: Paint;
  readonly y?: YScale;
  readonly at?: Vec;
  /** Guide lines, off by default. `{}` draws them in the axis color; an object restyles them. */
  readonly grid?: Partial<StrokeProps> | false;
  readonly textSize?: number;
  readonly axesIn?: Span;
  readonly key?: string;
  readonly children?: (plot: Plot) => Child;
}
