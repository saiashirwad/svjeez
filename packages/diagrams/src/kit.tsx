/** @jsxImportSource svjeez */
import {
  Center,
  Group,
  Shape,
  Text,
  circle,
  enter,
  line,
  mix,
  path,
  polygon,
  rect,
  ref,
  sampled,
  span,
  tokens,
  track,
  through,
} from "svjeez";
import type {
  Anim,
  Geometry,
  Ref,
  SceneElement,
  Span,
  Track,
  Vec,
  Child,
  Color,
  Font,
  FontValue,
  Layer,
  Layers,
  PathBuilder,
  StrokeProps,
} from "svjeez";

import { SceneError } from "svjeez/tools";
import { curve, vec } from "./curve.ts";
import type { Box, Point, Size } from "./layout/box.ts";
import type { ArrowHead, Labelled, NodeRole, NodeShape, NodeStyle } from "./types.ts";

const pHelper = (x: number, y: number): Vec => vec({ x, y });

export interface DiagramColors {
  readonly background: Color;
  readonly text: Color;
  readonly line: Color;
  readonly accent: Color;
  readonly muted?: Color;
  readonly highlight?: Color;
  readonly roles?: Readonly<Partial<Record<NodeRole, Color>>>;
  /** Colors for categories such as pie slices and git branches; by default the distinct role colors. */
  readonly series?: ReadonlyArray<Color>;
}

export interface DiagramOptions {
  readonly font: FontValue;
  /** Font size of the labels. */
  readonly textSize?: number;
  readonly weight?: number;
  readonly colors?: DiagramColors;
}

export interface EdgeDiagramOptions extends DiagramOptions {
  /** Drive an edge's drawing from your own timeline, 0 to 1, by its id ("a->b"). An edge a reveal also draws can't have one. */
  readonly draw?: Draws;
}

export type Draws = Readonly<Record<string, Anim<number>>>;

export interface Diagram<Id extends string> {
  readonly node: SceneElement;
  with(between: Child): SceneElement;
  readonly size: Vec;
  readonly ref: Ref;
  readonly span: Span | undefined;
  part(id: Id): Ref;
  when(id: Id): Span | undefined;
}

export type Reveal<Id extends string> = Span | Readonly<Partial<Record<Id, Span>>>;

const palette = tokens({
  light: {
    "diagram-background": "#FFFFFF",
    "diagram-text": "#1D1D1F",
    "diagram-line": "#8E8E93",
    "diagram-muted": "#6E6E73",
    "diagram-blue": "#0A6CFF",
    "diagram-green": "#2FA84F",
    "diagram-cyan": "#1B9AAA",
    "diagram-red": "#E5453B",
    "diagram-yellow": "#E5A50A",
    "diagram-magenta": "#9B51E0",
  },
  dark: {
    "diagram-background": "#090A0C",
    "diagram-text": "#E5E5EA",
    "diagram-line": "#7C7C82",
    "diagram-muted": "#A1A1A6",
    "diagram-blue": "#5EA0FF",
    "diagram-green": "#32D74B",
    "diagram-cyan": "#64D2FF",
    "diagram-red": "#FF6961",
    "diagram-yellow": "#FFD60A",
    "diagram-magenta": "#C58AFF",
  },
});

const ROLES: ReadonlyArray<NodeRole> = ["task", "input", "output", "tool", "decision", "store"];

export const defaultColors: DiagramColors = {
  background: palette["diagram-background"],
  text: palette["diagram-text"],
  line: palette["diagram-line"],
  muted: palette["diagram-muted"],
  accent: palette["diagram-blue"],
  highlight: palette["diagram-red"],
  roles: {
    task: palette["diagram-blue"],
    input: palette["diagram-green"],
    output: palette["diagram-cyan"],
    tool: palette["diagram-red"],
    decision: palette["diagram-yellow"],
    store: palette["diagram-magenta"],
  },
};

export { mix };

const isFamily = (font: FontValue): font is Exclude<FontValue, Font> => "face" in font;

export interface Look {
  readonly font: FontValue;
  readonly size: number;
  readonly small: number;
  readonly weight: number | undefined;
  readonly colors: Required<Omit<DiagramColors, "roles" | "series">>;
  /** Categorical colors, at least one. */
  readonly series: ReadonlyArray<Color>;
  measure(text: string, size: number, weight?: number): number;
  tint(role: NodeRole): Color;
  wash(role: NodeRole, share?: number): Color;
}

export const look = (what: string, edges: boolean, options: DiagramOptions | undefined): Look => {
  if (!options || options.font === undefined) {
    throw new SceneError(
      `${what} needs a font to measure its labels with.`,
      `Pass one in its options, as in ${what.replace("()", "")}(spec, { font: sans }).`,
    );
  }

  if (!edges && "draw" in options && options.draw !== undefined) {
    throw new SceneError(`${what} does not support edge draw timelines. Use reveal to animate it.`);
  }
  const { font, textSize: size = 14, weight, colors = defaultColors } = options;

  if (!(size > 0 && Number.isFinite(size))) {
    throw new SceneError(`${what} needs a textSize above 0, got ${size}.`);
  }
  const muted = colors.muted ?? colors.text;
  const washes = new Map<string, Color>();
  const tint = (role: NodeRole): Color => colors.roles?.[role] ?? colors.accent;
  const series = colors.series?.length ? colors.series : [...new Set(ROLES.map(tint))];

  return {
    font,
    size,
    small: Math.round(size * 0.85 * 100) / 100,
    weight,
    colors: {
      background: colors.background,
      text: colors.text,
      line: colors.line,
      accent: colors.accent,
      muted,
      highlight: colors.highlight ?? colors.accent,
    },
    series,
    measure: (text, at, w) => (isFamily(font) ? font.face(w ?? 400) : font).measure(text, at),
    tint,
    wash: (role, share = 0.22) => {
      const key = `${role} ${share}`;
      const known = washes.get(key);

      if (known) {
        return known;
      }
      const made = mix(tint(role), colors.background, 1 - share);
      washes.set(key, made);

      return made;
    },
  };
};

export const isBare = <T extends object>(spec: string | T): spec is string =>
  typeof spec === "string";

export const labelOf = (
  spec: Labelled,
): {
  readonly label: string;
  readonly role: NodeRole;
  readonly shape?: NodeShape;
  readonly style?: NodeStyle;
} =>
  isBare(spec)
    ? { label: spec, role: "task" }
    : { label: spec.label, role: spec.role ?? "task", shape: spec.shape, style: spec.style };

/** What a node's outline, size and edge ends follow: its shape when it has one, else its role. */
export type Form = NodeRole | NodeShape;

export const formOf = (role: NodeRole, shape?: NodeShape): Form => shape ?? role;

export const sizeOf = (l: Look, role: Form, label: string): Size => {
  const text = l.measure(label, l.size, l.weight);
  const [w, h] = [text + l.size * 2.2, Math.round(l.size * 2.8)];

  switch (role) {
    case "input":
      return { w: w + h * 0.7, h };
    case "slantBack":
      return { w: w + h * 0.7, h };
    case "output":
      return { w: w + h * 0.4, h };
    case "hexagon":
      return { w: w + h * 0.6, h };
    case "trapezoid":
    case "trapezoidBack":
      return { w: w + h * 0.6, h };
    case "flag":
      return { w: w + h * 0.4, h };
    case "double":
      return { w: w + h * 0.4 + 2 * RING, h: h + 2 * RING };
    case "tool":
      return { w: w + 16, h };
    case "decision":
      return { w: text * 1.45 + l.size * 4, h: Math.round(l.size * 4.4) };
    case "store":
      return { w, h: h + 10 };
    case "task":
      return { w, h };
  }
};

export const labelSize = (l: Look, text: string): Size => ({
  w: l.measure(text, l.small) + 10,
  h: Math.round(l.small * 1.5),
});

const SKEW = 0.35;
const CORNER = 0.3;
const RING = 4;
const LID = 5;
const K = 0.5523;

export const onOutline = (role: Form, b: Box, end: Point, toward: Point): Point => {
  const [cx, cy] = [b.x + b.w / 2, b.y + b.h / 2];
  const vertical = end.x === toward.x;

  switch (role) {
    case "decision": {
      if (vertical) {
        return {
          x: end.x,
          y:
            cy +
            Math.sign(end.y - cy) * (b.h / 2) * (1 - Math.min(1, Math.abs(end.x - cx) / (b.w / 2))),
        };
      }

      return {
        x:
          cx +
          Math.sign(end.x - cx) * (b.w / 2) * (1 - Math.min(1, Math.abs(end.y - cy) / (b.h / 2))),
        y: end.y,
      };
    }

    case "input": {
      if (vertical) {
        return end;
      }
      const s = b.h * SKEW * (1 - (end.y - b.y) / b.h);

      return { x: end.x < cx ? b.x + s : b.x + b.w - b.h * SKEW + s, y: end.y };
    }

    case "slantBack": {
      if (vertical) {
        return end;
      }
      const s = b.h * SKEW * ((end.y - b.y) / b.h);

      return { x: end.x < cx ? b.x + s : b.x + b.w - b.h * SKEW + s, y: end.y };
    }

    case "trapezoid":
    case "trapezoidBack": {
      if (vertical) {
        return end;
      }
      const t = (end.y - b.y) / b.h;
      const s = b.h * CORNER * (role === "trapezoid" ? 1 - t : t);

      return { x: end.x < cx ? b.x + s : b.x + b.w - s, y: end.y };
    }

    case "hexagon": {
      if (vertical) {
        return end;
      }
      const s = b.h * CORNER * (Math.abs(end.y - cy) / (b.h / 2));

      return { x: end.x < cx ? b.x + s : b.x + b.w - s, y: end.y };
    }

    case "flag": {
      if (vertical || end.x > cx) {
        return end;
      }

      return { x: b.x + b.h * CORNER * (1 - Math.abs(end.y - cy) / (b.h / 2)), y: end.y };
    }

    case "double":
    case "output": {
      const r = b.h / 2;

      if (vertical) {
        const dx = Math.max(0, Math.abs(end.x - cx) - (b.w / 2 - r));

        return {
          x: end.x,
          y: cy + Math.sign(end.y - cy) * Math.sqrt(Math.max(0, r * r - dx * dx)),
        };
      }

      return {
        x:
          cx +
          Math.sign(end.x - cx) * (b.w / 2 - r + Math.sqrt(Math.max(0, r * r - (end.y - cy) ** 2))),
        y: end.y,
      };
    }

    case "store": {
      if (!vertical) {
        return end;
      }
      const bulge = LID * Math.sqrt(Math.max(0, 1 - ((end.x - cx) / (b.w / 2)) ** 2));

      return { x: end.x, y: end.y < cy ? b.y + LID - bulge : b.y + b.h - LID + bulge };
    }

    case "task":
    case "tool":
      return end;
  }
};

const halfEllipse = (
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  from: -1 | 1,
  down: -1 | 1,
) => {
  const [a, b] = [rx * K, ry * K];

  return [
    [
      [cx + from * rx, cy + down * b],
      [cx + from * a, cy + down * ry],
      [cx, cy + down * ry],
    ],
    [
      [cx - from * a, cy + down * ry],
      [cx - from * rx, cy + down * b],
      [cx - from * rx, cy],
    ],
  ] as const satisfies ReadonlyArray<readonly [Vec, Vec, Vec]>;
};

export const outline = (role: Form, w: number, h: number): Geometry => {
  switch (role) {
    case "input": {
      const s = h * SKEW;

      return polygon([s, 0], [w, 0], [w - s, h], [0, h]);
    }

    case "slantBack": {
      const s = h * SKEW;

      return polygon([0, 0], [w - s, 0], [w, h], [s, h]);
    }

    case "trapezoid": {
      const s = h * CORNER;

      return polygon([s, 0], [w - s, 0], [w, h], [0, h]);
    }

    case "trapezoidBack": {
      const s = h * CORNER;

      return polygon([0, 0], [w, 0], [w - s, h], [s, h]);
    }

    case "hexagon": {
      const s = h * CORNER;

      return polygon([s, 0], [w - s, 0], [w, h / 2], [w - s, h], [s, h], [0, h / 2]);
    }

    case "flag":
      return polygon([0, 0], [w, 0], [w, h], [0, h], [h * CORNER, h / 2]);
    case "double":
    case "output":
      return rect(w, h, { radius: h / 2 });
    case "decision":
      return polygon([w / 2, 0], [w, h / 2], [w / 2, h], [0, h / 2]);
    case "store": {
      const [top, bottom] = [
        halfEllipse(w / 2, LID, w / 2, LID, -1, -1),
        halfEllipse(w / 2, h - LID, w / 2, LID, 1, 1),
      ];

      return [...top, ...bottom]
        .reduce(
          (p, [c1, c2, to], i) => (i === 2 ? p.lineTo([w, h - LID]) : p).curveTo(c1, c2, to),
          path().moveTo([0, LID]),
        )
        .close();
    }

    case "tool":
      return rect(w, h, { radius: 3 });
    case "task":
      return rect(w, h, { radius: 8 });
  }
};

export const detailOf = (role: Form, w: number, h: number): Geometry | undefined => {
  if (role === "double") {
    return rect(w - 2 * RING, h - 2 * RING, { radius: (h - 2 * RING) / 2 });
  }

  if (role === "tool") {
    return path()
      .moveTo([8, 0])
      .lineTo([8, h])
      .moveTo([w - 8, 0])
      .lineTo([w - 8, h]);
  }

  if (role !== "store") {
    return undefined;
  }

  return halfEllipse(w / 2, LID, w / 2, LID, -1, 1).reduce(
    (p, [c1, c2, to]) => p.curveTo(c1, c2, to),
    path().moveTo([0, LID]),
  );
};

const round = (value: number): number => Math.round(value * 100) / 100;
export const pop = (when: Span): Layer => enter(when, { from: { opacity: 0, offset: [0, 6] } });
export const fade = (when: Span): Track<number> => track(0).to(1, when);

export interface NodeProps {
  readonly key: string;
  readonly look: Look;
  readonly role: NodeRole;
  readonly shape?: NodeShape;
  readonly style?: NodeStyle;
  readonly label: string;
  readonly box: Box;
  readonly motion?: Layers;
}

export const Node = ({ look: l, ...n }: NodeProps): SceneElement => {
  const form = formOf(n.role, n.shape);
  const tint = n.style?.stroke ?? l.tint(n.role);
  const [w, h] = [round(n.box.w), round(n.box.h)];
  const detail = detailOf(form, w, h);
  const stroke = { paint: tint, width: n.style?.width ?? 1.5, dash: n.style?.dash };

  return (
    <Group key={n.key} offset={[round(n.box.x), round(n.box.y)]} motion={n.motion}>
      <Shape
        key="shape"
        geometry={outline(form, w, h)}
        fill={n.style?.fill ?? l.wash(n.role)}
        stroke={stroke}
      />
      {detail && (
        <Group key="detail" offset={form === "double" ? [RING, RING] : [0, 0]}>
          <Shape geometry={detail} stroke={stroke} />
        </Group>
      )}
      <Text
        key="label"
        font={l.font}
        size={l.size}
        weight={l.weight}
        fill={n.style?.color ?? l.colors.text}
        anchor="center"
        at={[w / 2, round(h / 2 + (form === "store" ? LID / 2 : 0))]}
      >
        {n.label}
      </Text>
    </Group>
  );
};

const HEAD = 8;

export interface EdgeProps {
  readonly key: string;
  readonly look: Look;
  readonly points: ReadonlyArray<Point>;
  readonly color?: Color;
  /** Changes to the default line: width 1.5, round cap and join. */
  readonly stroke?: Partial<StrokeProps>;
  readonly head?: ArrowHead;
  /** A head drawn at the start of the line. Defaults to none. */
  readonly tail?: ArrowHead;
  readonly draw?: Anim<number>;
}

const headOf = (
  head: Exclude<ArrowHead, "none" | "circle">,
  tip: Point,
  ux: number,
  uy: number,
): Geometry => {
  const tipAt = pHelper(tip.x, tip.y);
  const left = pHelper(tip.x - ux * HEAD - uy * HEAD * 0.5, tip.y - uy * HEAD + ux * HEAD * 0.5);
  const right = pHelper(tip.x - ux * HEAD + uy * HEAD * 0.5, tip.y - uy * HEAD - ux * HEAD * 0.5);

  switch (head) {
    case "filled":
      return polygon(tipAt, left, right);
    case "async":
      return line(left, tipAt, right);
    case "cross": {
      const [cx, cy] = [tip.x - ux * HEAD * 0.5, tip.y - uy * HEAD * 0.5];
      const s = HEAD * 0.4;
      const [ax, ay] = [(ux - uy) * s, (uy + ux) * s];
      const [bx, by] = [(ux + uy) * s, (uy - ux) * s];

      return path()
        .moveTo(pHelper(cx - ax, cy - ay))
        .lineTo(pHelper(cx + ax, cy + ay))
        .moveTo(pHelper(cx - bx, cy - by))
        .lineTo(pHelper(cx + bx, cy + by));
    }
  }
};

interface MarkProps {
  readonly key: string;
  readonly look: Look;
  readonly kind: Exclude<ArrowHead, "none">;
  readonly tip: Point;
  readonly ux: number;
  readonly uy: number;
  readonly color: Color;
  readonly stroke: StrokeProps;
  readonly opacity?: Anim<number>;
}

const Mark = ({ look: l, ...m }: MarkProps): SceneElement => {
  if (m.kind === "circle") {
    return (
      <Group
        key={m.key}
        offset={[round(m.tip.x - m.ux * HEAD * 0.5), round(m.tip.y - m.uy * HEAD * 0.5)]}
      >
        <Shape
          geometry={circle(HEAD * 0.5)}
          fill={l.colors.background}
          stroke={m.stroke}
          opacity={m.opacity}
        />
      </Group>
    );
  }

  return (
    <Shape
      key={m.key}
      geometry={headOf(m.kind, m.tip, m.ux, m.uy)}
      fill={m.kind === "filled" ? m.color : undefined}
      stroke={m.kind === "filled" ? undefined : m.stroke}
      opacity={m.opacity}
    />
  );
};

export const Edge = ({ look: l, ...e }: EdgeProps): SceneElement => {
  const color = e.color ?? l.colors.line;
  const head = e.head ?? "filled";
  const tail = e.tail ?? "none";
  // oxlint-disable-next-line typescript/no-non-null-assertion -- Validated part IDs and nonempty label/route construction establish these entries.
  const [a, b] = [e.points.at(-2)!, e.points.at(-1)!];
  const length = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const [ux, uy] = [(b.x - a.x) / length, (b.y - a.y) / length];
  // oxlint-disable-next-line typescript/no-non-null-assertion -- Validated part IDs and nonempty label/route construction establish these entries.
  const [c, d] = [e.points[1]!, e.points[0]!];
  const back = Math.hypot(d.x - c.x, d.y - c.y) || 1;
  const [vx, vy] = [(d.x - c.x) / back, (d.y - c.y) / back];

  const points = [...e.points];

  if (head === "filled") {
    points[points.length - 1] = { x: b.x - ux * (HEAD - 1), y: b.y - uy * (HEAD - 1) };
  }

  if (tail === "filled") {
    points[0] = { x: d.x - vx * (HEAD - 1), y: d.y - vy * (HEAD - 1) };
  }

  const stroke: StrokeProps = {
    paint: color,
    width: 1.5,
    cap: "round",
    join: "round",
    ...e.stroke,
  };

  const mark = {
    paint: color,
    width: stroke.width ?? 1.5,
    cap: "round",
    join: "round",
  } as const;

  const cut = head === "filled" ? HEAD - 1 : 0;
  const reach = Math.min(1, Math.max(0, 1 - (HEAD - cut) / (new Route([points]).length || 1)));

  return (
    <Group key={e.key}>
      <Shape
        key="line"
        geometry={curve(points).geometry}
        stroke={stroke}
        trim={
          e.draw !== undefined && !stroke.dash ? through(e.draw, (d): Vec => [0, d]) : undefined
        }
        opacity={e.draw !== undefined && stroke.dash ? e.draw : undefined}
      />
      {head !== "none" && (
        <Mark
          key="head"
          look={l}
          kind={head}
          tip={b}
          ux={ux}
          uy={uy}
          color={color}
          stroke={mark}
          opacity={
            e.draw === undefined
              ? undefined
              : stroke.dash
                ? e.draw
                : through(e.draw, (t) => (t >= reach ? 1 : 0))
          }
        />
      )}
      {tail !== "none" && (
        <Mark
          key="tail"
          look={l}
          kind={tail}
          tip={d}
          ux={vx}
          uy={vy}
          color={color}
          stroke={mark}
          opacity={e.draw}
        />
      )}
    </Group>
  );
};

export interface ChipProps {
  readonly key: string;
  readonly look: Look;
  readonly box: Box;
  readonly text: string;
  readonly fill?: Color;
  readonly ground?: Color | "none";
  readonly motion?: Layers;
}

export const Chip = ({ look: l, ...c }: ChipProps): SceneElement => (
  <Center
    key={c.key}
    at={[round(c.box.x), round(c.box.y)]}
    width={round(c.box.w)}
    height={round(c.box.h)}
    radius={3}
    fill={c.ground === "none" ? undefined : (c.ground ?? l.colors.background)}
    motion={c.motion}
  >
    <Text font={l.font} size={l.small} fill={c.fill ?? l.colors.muted}>
      {c.text}
    </Text>
  </Center>
);

const isSpan = (value: Reveal<string>): value is Span =>
  typeof value.start === "number" && typeof value.duration === "number";

const given = (value: Span | undefined): value is Span =>
  typeof value === "object" && value !== null && isSpan(value);

export const spanOf = (value: Span | undefined, what: string): Span => {
  if (!given(value)) {
    throw new SceneError(
      `${what} needs a span, got ${String(value)}.`,
      "Write span(start, duration).",
    );
  }

  if (!(value.start >= 0 && value.duration > 0 && Number.isFinite(value.start + value.duration))) {
    throw new SceneError(
      `${what} needs a span that starts at 0 or later and lasts longer than 0, got span(${value.start}, ${value.duration}).`,
    );
  }

  return span(value.start, value.duration);
};

const quoted = (ids: ReadonlyArray<string>): string =>
  ids.length > 8
    ? `${ids
        .slice(0, 8)
        .map((id) => `"${id}"`)
        .join(", ")}, …`
    : ids.map((id) => `"${id}"`).join(", ");

export const beatOf = (beat: Span, i: number): Span =>
  span(Math.round((beat.start + i * beat.duration) * 1e6) / 1e6, beat.duration);

export const schedule = (
  reveal: Reveal<string> | undefined,
  order: ReadonlyArray<string>,
  what: string,
): Map<string, Span | undefined> => {
  const shown = new Map<string, Span | undefined>(order.map((id) => [id, undefined]));

  if (reveal === undefined) {
    return shown;
  }

  if (isSpan(reveal)) {
    const beat = spanOf(reveal, `${what} reveal`);
    order.forEach((id, i) => shown.set(id, beatOf(beat, i)));

    return shown;
  }

  for (const [id, when] of Object.entries(reveal)) {
    if (!shown.has(id)) {
      throw new SceneError(
        `${what} reveal names "${id}", which is not one of its nodes.`,
        `Its nodes are ${quoted(order)}.`,
      );
    }

    if (when !== undefined) {
      shown.set(id, spanOf(when, `${what} reveal for "${id}"`));
    }
  }

  return shown;
};

/** The progress of an edge: its reveal span run once, or the timeline the author gave its id, never both. */
export const drawnBy = (
  draws: Draws | undefined,
  id: string,
  when: Span | undefined,
  what: string,
): Anim<number> | undefined => {
  const own = draws?.[id];

  if (own === undefined) {
    return when && track(0).to(1, when);
  }

  if (when !== undefined) {
    throw new SceneError(
      `${what} draws "${id}" from a draw timeline, but its reveal already draws it.`,
      `Pick one: drop draw["${id}"], or leave the nodes it joins out of reveal.`,
    );
  }

  return own;
};

export const checkDraws = (
  draws: Draws | undefined,
  ids: ReadonlyArray<string>,
  what: string,
): void => {
  for (const id of Object.keys(draws ?? {})) {
    if (!ids.includes(id)) {
      throw new SceneError(
        `${what} draw names "${id}", which is not one of its edges.`,
        `Its edges are ${quoted(ids)}.`,
      );
    }
  }
};

export const extent = (spans: ReadonlyArray<Span | undefined>): Span | undefined => {
  const known = spans.filter((s): s is Span => s !== undefined);

  if (known.length === 0) {
    return undefined;
  }
  const first = Math.min(...known.map((s) => s.start));

  return span(first, Math.max(...known.map((s) => s.start + s.duration)) - first);
};

export const checkIds = (ids: ReadonlyArray<string>, what: string, kind: string): void => {
  if (ids.length === 0) {
    throw new SceneError(`${what} needs at least one ${kind}, got none.`);
  }

  for (const id of ids) {
    if (id === "" || id.includes("/")) {
      throw new SceneError(
        `${what} has a ${kind} named "${id}".`,
        'Name it with no "/", so its part can be found.',
      );
    }
  }
};

export const known = (
  id: string,
  ids: ReadonlySet<string> | ReadonlyArray<string>,
  what: string,
  kind: string,
  where: string,
): string => {
  const all = [...ids];

  if (!all.includes(id)) {
    throw new SceneError(
      `${what} ${where} names "${id}", which is not one of its ${kind}s.`,
      `Its ${kind}s are ${quoted(all)}.`,
    );
  }

  return id;
};

export const edgeKey = (from: string, to: string): string => `${from}->${to}`;

export type EdgeId<E> = E extends readonly [
  infer F extends string,
  infer T extends string,
  ...Array<unknown>,
]
  ? `${F}->${T}`
  : never;

export const keyed = (ids: ReadonlyArray<string>): Array<string> => {
  const seen = new Map<string, number>();

  return ids.map((id) => {
    const n = (seen.get(id) ?? 0) + 1;
    seen.set(id, n);

    return n === 1 ? id : `${id}#${n}`;
  });
};

export interface Parts<Id extends string> {
  readonly ref: Ref;
  part(id: Id): Ref;
  when(id: Id): Span | undefined;
}

export const partsOf = <Id extends string>(
  what: string,
  parts: ReadonlyMap<string, Span | undefined>,
): Parts<Id> => {
  const handle = ref();

  const find = (id: string): string => {
    if (!parts.has(id)) {
      throw new SceneError(
        `${what} has no part "${id}".`,
        `Its parts are ${quoted([...parts.keys()])}.`,
      );
    }

    return id;
  };

  return {
    ref: handle,
    part: (id) => handle.part(find(id)),
    when: (id) => parts.get(find(id)),
  };
};

export class Route {
  readonly points: ReadonlyArray<Vec>;
  readonly geometry: Geometry;
  readonly length: number;
  readonly #lengths: ReadonlyArray<number>;
  constructor(hops: ReadonlyArray<ReadonlyArray<Point>>) {
    if (hops.length === 0 || hops.some((hop) => hop.length === 0)) {
      throw new SceneError("Route needs at least one hop, with at least one point per hop.");
    }
    const curves = hops.map(curve);
    this.points = curves.flatMap((c) => c.samples);
    let geometry: PathBuilder = path();

    for (const c of curves) {
      for (const contour of c.geometry.contours) {
        geometry = geometry.moveTo(contour.start);

        for (const [c1, c2, to] of contour.curves) {
          geometry = geometry.curveTo(c1, c2, to);
        }
      }
    }

    this.geometry = geometry;
    const lengths = [0];

    for (let i = 1; i < this.points.length; i++) {
      // oxlint-disable-next-line typescript/no-non-null-assertion -- Validated part IDs and nonempty label/route construction establish these entries.
      const [a, b] = [this.points[i - 1]!, this.points[i]!];
      // oxlint-disable-next-line typescript/no-non-null-assertion -- Validated part IDs and nonempty label/route construction establish these entries.
      lengths.push(lengths[i - 1]! + Math.hypot(b[0] - a[0], b[1] - a[1]));
    }

    this.#lengths = lengths;
    // oxlint-disable-next-line typescript/no-non-null-assertion -- Validated part IDs and nonempty label/route construction establish these entries.
    this.length = lengths.at(-1)!;
  }
  at(fraction: number): Vec {
    if (!Number.isFinite(fraction)) {
      throw new SceneError(`Route.at() needs finite progress, got ${fraction}.`);
    }
    const goal = Math.min(1, Math.max(0, fraction)) * this.length;

    const i = Math.max(
      1,
      this.#lengths.findIndex((l) => l >= goal),
    );

    if (this.points.length === 1) {
      // oxlint-disable-next-line typescript/no-non-null-assertion -- Validated part IDs and nonempty label/route construction establish these entries.
      return this.points[0]!;
    }
    // oxlint-disable-next-line typescript/no-non-null-assertion -- Validated part IDs and nonempty label/route construction establish these entries.
    const [a, b] = [this.points[i - 1]!, this.points[i]!];
    // oxlint-disable-next-line typescript/no-non-null-assertion -- Validated part IDs and nonempty label/route construction establish these entries.
    const piece = this.#lengths[i]! - this.#lengths[i - 1]!;
    // oxlint-disable-next-line typescript/no-non-null-assertion -- Validated part IDs and nonempty label/route construction establish these entries.
    const share = piece > 0 ? (goal - this.#lengths[i - 1]!) / piece : 1;

    return [round(a[0] + (b[0] - a[0]) * share), round(a[1] + (b[1] - a[1]) * share)];
  }
  travel(when: Span): Track<Vec> {
    const s = spanOf(when, "travel()");

    return sampled((t: number): Vec => this.at(t / s.duration), s, { tolerance: 0.5 });
  }
}
