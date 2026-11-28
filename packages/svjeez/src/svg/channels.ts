import type { Color } from "../model/color";
import { num } from "../model/format";
import type { PathData } from "../model/paths";
import { isNumber } from "../model/guards";

const number: number = 0;

// Placeholders fix each channel's value type; the emitter only reads their typeof.
const color = "#000" as Color;

const pathData = "M0 0" as PathData;
const text: string = "";

interface Spec {
  readonly value: number | string;
  readonly pins?: Readonly<Record<string, string>>;
  readonly pivot?: true;
}

const CHANNELS = {
  width: { value: number },
  height: { value: number },
  opacity: { value: number },
  x: { value: number },
  y: { value: number },
  scale: { value: number, pivot: true },
  scaleY: { value: number, pivot: true },
  rotate: { value: number, pivot: true },
  skew: { value: number, pivot: true },
  draw: { value: number, pins: { pathLength: "1", "stroke-dasharray": "1 2" } },
  drawStart: { value: number, pins: { pathLength: "1", "stroke-dasharray": "1 2" } },
  strokeWidth: { value: number },
  dashOffset: { value: number },
  /** 1 once a drawn stroke is whole, so its dashes are dropped and a closed shape gets its join back. */
  whole: { value: number },
  d: { value: pathData },
  text: { value: text },
  offsetDistance: { value: number },
  startOffset: { value: number },
  fill: { value: color },
  fillOpacity: { value: number },
  stroke: { value: color },
  stopColor: { value: color },
  floodColor: { value: color },
  stdDeviation: { value: number },
  dx: { value: number },
  dy: { value: number },
} as const satisfies Record<string, Spec>;

type Table = typeof CHANNELS;

export type Channel = keyof Table;

export type ChannelValues<K extends Channel = Channel> = { readonly [P in K]?: Table[P]["value"] };

export type ChannelValue = number | string;

export const isChannel = (name: string): name is Channel => Object.hasOwn(CHANNELS, name);

export const channelsOf = (values: ChannelValues): Array<Channel> =>
  Object.keys(values).filter(isChannel);

export const valueOf = (values: ChannelValues, target: Channel): ChannelValue | undefined =>
  values[target];

export const spec = (target: Channel): Spec => CHANNELS[target];

export type Backend = "css" | "smil";

export const formatValue = (value: ChannelValues[Channel]): string =>
  isNumber(value) ? num(value) : String(value);
