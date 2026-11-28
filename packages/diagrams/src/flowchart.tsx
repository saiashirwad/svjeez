/** @jsxImportSource svjeez */
import { Group, Shape, Text, rect, span } from "svjeez";
import type { SceneElement, Span, Child, StrokeProps } from "svjeez";

import { SceneError } from "svjeez/tools";
import { layered } from "./layout/layered.ts";
import { DIRECTIONS, isVertical } from "./layout/box.ts";
import type { Box, Point } from "./layout/box.ts";
import {
  Route,
  checkIds,
  Chip,
  Edge,
  Node,
  checkDraws,
  drawnBy,
  edgeKey,
  extent,
  formOf,
  keyed,
  known,
  labelOf,
  labelSize,
  look,
  onOutline,
  partsOf,
  pop,
  schedule,
  sizeOf,
} from "./kit.tsx";
import type { Diagram, EdgeDiagramOptions, EdgeId, Reveal } from "./kit.tsx";
import type {
  Direction,
  FlowchartEdge,
  FlowchartEdgeOptions,
  FlowchartGroup,
  Labelled,
} from "./types.ts";

export interface FlowchartOptions<N extends string = string> extends EdgeDiagramOptions {
  readonly direction?: Direction;
  readonly reveal?: Reveal<N>;
}

export interface Flowchart<
  N extends string,
  G extends string,
  E extends string = `${N}->${N}`,
> extends Diagram<N | G | E> {
  edge(from: N, to: N): Route;
  route(from: N, to: N): Route;
}

const WHAT = "flowchart()";

const strokeOf = (style: FlowchartEdgeOptions | undefined): Partial<StrokeProps> => {
  const stroke: { -readonly [K in keyof StrokeProps]?: StrokeProps[K] } = {};
  const width = style?.width ?? (style?.line === "thick" ? 3 : undefined);

  if (style?.line === "dotted") {
    stroke.dash = [2, 4];
  }

  if (width !== undefined) {
    stroke.width = width;
  }

  return stroke;
};

export function flowchart<
  const N extends Record<string, Labelled>,
  const E extends ReadonlyArray<FlowchartEdge<NoInfer<keyof N & string>>>,
  const G extends Record<string, FlowchartGroup<NoInfer<keyof N & string>>> = Record<never, never>,
>(
  spec: {
    readonly nodes: N;
    readonly groups?: G;
    readonly edges: E;
  },
  options: FlowchartOptions<NoInfer<keyof N & string>>,
): Flowchart<keyof N & string, keyof G & string, EdgeId<E[number]>> {
  type Id = keyof N & string;

  const l = look(WHAT, true, options);
  const { direction = "TB" } = options;

  if (!DIRECTIONS.includes(direction)) {
    throw new SceneError(
      `${WHAT} takes direction "TB", "LR", "BT" or "RL", got "${String(direction)}".`,
    );
  }
  const nodes = Object.entries<Labelled>(spec.nodes).map(([id, s]) => ({ id, ...labelOf(s) }));
  const ids = nodes.map((n) => n.id);
  checkIds(ids, WHAT, "node");
  const forms = new Map(nodes.map((n) => [n.id, formOf(n.role, n.shape)]));

  const edges = spec.edges.map(([from, to, label, style]: FlowchartEdge<string>, i) => ({
    from: known(from, ids, WHAT, "node", `edge ${i + 1}`),
    to: known(to, ids, WHAT, "node", `edge ${i + 1}`),
    label,
    style,
  }));

  const groups = Object.entries<FlowchartGroup<string>>(spec.groups ?? {});
  checkIds(groups.length === 0 ? ["-"] : groups.map(([id]) => id), WHAT, "group");
  const member = new Map<string, string>();

  for (const [id, g] of groups) {
    if (ids.includes(id)) {
      throw new SceneError(
        `${WHAT} has a group and a node both named "${id}".`,
        "Give the group another name.",
      );
    }

    if (g.nodes.length === 0) {
      throw new SceneError(
        `${WHAT} group "${id}" holds no nodes.`,
        "List its nodes, or leave the group out.",
      );
    }

    for (const n of g.nodes) {
      known(n, ids, WHAT, "node", `group "${id}"`);
      const other = member.get(n);

      if (other) {
        throw new SceneError(
          `${WHAT} puts node "${n}" in two groups, "${other}" and "${id}".`,
          "A node sits in one group at most.",
        );
      }
      member.set(n, id);
    }
  }

  const out = layered({
    direction,
    nodes: nodes.map((n) => ({ id: n.id, ...sizeOf(l, formOf(n.role, n.shape), n.label) })),
    edges: edges.map((e) => ({
      from: e.from,
      to: e.to,
      label: e.label === undefined ? undefined : labelSize(l, e.label),
    })),
    groups: groups.map(([id, g]) => ({
      id,
      members: g.nodes,
      label: { w: l.measure(g.label, l.small), h: l.small * 1.2 },
    })),
  });

  const [dx, dy] = [-out.bounds.x, -out.bounds.y];
  const move = (b: Box): Box => ({ x: b.x + dx, y: b.y + dy, w: b.w, h: b.h });
  const boxes = new Map([...out.nodes].map(([id, b]) => [id, move(b)]));

  const lines = out.edges.map((e, i) => {
    const points: Array<Point> = e.points.map((p) => ({ x: p.x + dx, y: p.y + dy }));
    // oxlint-disable-next-line typescript/no-non-null-assertion -- Validated diagram IDs and aligned layout/part arrays establish these required entries.
    points[0] = onOutline(forms.get(e.from)!, boxes.get(e.from)!, points[0]!, points[1]!);
    points[points.length - 1] = onOutline(
      // oxlint-disable-next-line typescript/no-non-null-assertion -- Validated diagram IDs and aligned layout/part arrays establish these required entries.
      forms.get(e.to)!,
      // oxlint-disable-next-line typescript/no-non-null-assertion -- Validated diagram IDs and aligned layout/part arrays establish these required entries.
      boxes.get(e.to)!,
      // oxlint-disable-next-line typescript/no-non-null-assertion -- Validated diagram IDs and aligned layout/part arrays establish these required entries.
      points.at(-1)!,
      // oxlint-disable-next-line typescript/no-non-null-assertion -- Validated diagram IDs and aligned layout/part arrays establish these required entries.
      points.at(-2)!,
    );

    // oxlint-disable-next-line typescript/no-non-null-assertion -- Validated diagram IDs and aligned layout/part arrays establish these required entries.
    return { ...edges[i]!, points, box: e.label && move(e.label) };
  });

  const cross = (b: Box) => (isVertical(direction) ? b.x : b.y);

  const order = [...ids].sort(
    // oxlint-disable-next-line typescript/no-non-null-assertion -- Validated diagram IDs and aligned layout/part arrays establish these required entries.
    (a, b) => out.rank.get(a)! - out.rank.get(b)! || cross(boxes.get(a)!) - cross(boxes.get(b)!),
  );

  const shown = schedule(options.reveal, order, WHAT);
  const LABEL = 0.25;

  const drawn = (from: string, to: string): Span | undefined => {
    const [a, b] = [shown.get(from), shown.get(to)];

    const end = b ?? a;
    if (!end) {
      return undefined;
    }
    const duration = Math.min(0.4, end.duration);

    return span(Math.max(0, a?.start ?? 0, b ? b.start - duration : 0), duration);
  };

  const groupAt = (g: FlowchartGroup<string>): Span | undefined => {
    const spans = g.nodes.map((n) => shown.get(n));

    if (!spans.every((s) => s !== undefined)) {
      return undefined;
    }

    return span(Math.min(...spans.map((s) => s.start)), 0.4);
  };

  const edgeKeys = keyed(lines.map((e) => edgeKey(e.from, e.to)));
  const timed = lines.map((e) => drawn(e.from, e.to));
  checkDraws(options.draw, edgeKeys, WHAT);

  const parts = new Map<string, Span | undefined>([
    ...order.map((id) => [id, shown.get(id)] as const),
    ...groups.map(([id, g]) => [id, groupAt(g)] as const),
    ...lines.map((e, i) => {
      const t = timed[i];

      // oxlint-disable-next-line typescript/no-non-null-assertion -- Validated diagram IDs and aligned layout/part arrays establish these required entries.
      return [edgeKeys[i]!, t && (e.box ? span(t.start, t.duration + LABEL) : t)] as const;
    }),
  ]);

  const handle = partsOf<Id | (keyof G & string) | EdgeId<E[number]>>(WHAT, parts);

  /* oxlint-disable typescript/no-non-null-assertion -- Validated diagram IDs and aligned layout/part arrays establish these required entries. */
  const draw = (between?: Child): SceneElement => (
    <Group ref={handle.ref}>
      {groups.map(([id, g]) => {
        const b = move(out.groups.get(id)!);
        const at = groupAt(g);

        return (
          <Group key={id} offset={[b.x, b.y]} motion={at && pop(at)}>
            <Shape
              key="frame"
              geometry={rect(b.w, b.h, { radius: 10 })}
              stroke={{ paint: l.colors.line, width: 1, dash: [4, 3] }}
            />
            <Text
              key="label"
              font={l.font}
              size={l.small}
              fill={l.colors.muted}
              at={[12, direction === "BT" ? b.h - l.small * 1.2 - 6 : 6]}
            >
              {g.label}
            </Text>
          </Group>
        );
      })}
      {lines.map(
        (e, i) =>
          e.style?.line !== "invisible" && (
            <Edge
              key={edgeKeys[i]!}
              look={l}
              points={e.points}
              draw={drawnBy(options.draw, edgeKeys[i]!, timed[i], WHAT)}
              color={e.style?.color}
              stroke={strokeOf(e.style)}
              head={e.style?.head}
              tail={e.style?.tail}
            />
          ),
      )}
      {between}
      {nodes.map((n) => {
        const at = shown.get(n.id);

        return (
          <Node
            key={n.id}
            look={l}
            role={n.role}
            shape={n.shape}
            style={n.style}
            label={n.label}
            box={boxes.get(n.id)!}
            motion={at && pop(at)}
          />
        );
      })}
      {lines.map((e, i) => {
        const t = timed[i];

        return (
          e.box &&
          e.label !== undefined &&
          e.style?.line !== "invisible" && (
            <Chip
              key={`${edgeKeys[i]!}:label`}
              look={l}
              box={e.box}
              text={e.label}
              motion={t && pop(span(t.start + t.duration, LABEL))}
            />
          )
        );
      })}
    </Group>
  );
  /* oxlint-enable typescript/no-non-null-assertion */

  const find = (from: string, to: string) => {
    const line = lines.find((e) => e.from === from && e.to === to);

    if (!line) {
      throw new SceneError(`${WHAT} has no edge from "${from}" to "${to}".`);
    }

    return line;
  };

  return {
    node: draw(),
    with: draw,
    size: [Math.ceil(out.bounds.w), Math.ceil(out.bounds.h)],
    span: extent([...parts.values()]),
    ...handle,
    edge: (from, to) =>
      new Route([
        find(known(from, ids, WHAT, "node", "edge()"), known(to, ids, WHAT, "node", "edge()"))
          .points,
      ]),
    route: (from, to) => {
      known(from, ids, WHAT, "node", "route()");
      known(to, ids, WHAT, "node", "route()");

      if (from === to) {
        const b = boxes.get(from);
        if (b === undefined || b === null) {
          throw new Error("Expected b to be present.");
        }

        return new Route([[{ x: b.x + b.w / 2, y: b.y + b.h / 2 }]]);
      }

      const via = new Map<string, (typeof lines)[number]>();

      for (const queue: Array<string> = [from]; queue.length > 0 && !via.has(to);) {
        const here = queue.shift();
        if (here === undefined || here === null) {
          throw new Error("Expected here to be present.");
        }

        for (const line of lines) {
          if (line.from !== here || line.to === from || via.has(line.to)) {
            continue;
          }
          via.set(line.to, line);
          queue.push(line.to);
        }
      }

      if (!via.has(to)) {
        throw new SceneError(
          `${WHAT} has no way from "${from}" to "${to}" along its edges.`,
          "Route between nodes an edge path joins.",
        );
      }
      const hops: Array<(typeof lines)[number]> = [];

      // oxlint-disable-next-line typescript/no-non-null-assertion -- Validated diagram IDs and aligned layout/part arrays establish these required entries.
      for (let at: string = to; at !== from; at = hops[0]!.from) {
        // oxlint-disable-next-line typescript/no-non-null-assertion -- Validated diagram IDs and aligned layout/part arrays establish these required entries.
        hops.unshift(via.get(at)!);
      }

      return new Route(hops.map((h) => h.points));
    },
  };
}
