/** @jsxImportSource svjeez */
import { Group, span } from "svjeez";
import type { SceneElement, Span, Child } from "svjeez";

import { SceneError } from "svjeez/tools";
import { tree as layout } from "./layout/tree.ts";
import type { Point } from "./layout/box.ts";
import {
  Route,
  checkIds,
  Edge,
  Node,
  checkDraws,
  drawnBy,
  edgeKey,
  extent,
  isBare,
  known,
  labelOf,
  look,
  partsOf,
  pop,
  schedule,
  sizeOf,
} from "./kit.tsx";
import type { Diagram, EdgeDiagramOptions, Reveal } from "./kit.tsx";
import type { TreeSpec } from "./types.ts";

const reversedHelper = (points: ReadonlyArray<Point>) => [...points].reverse();

export interface TreeOptions<N extends string = string> extends EdgeDiagramOptions {
  readonly direction?: "TB" | "LR";
  readonly reveal?: Reveal<N>;
}

type TreeEdges<N> = {
  [K in keyof N & string]: N[K] extends {
    readonly parent: infer P extends string;
  }
    ? `${P}->${K}`
    : never;
}[keyof N & string];

export interface Tree<N extends string, E extends string = `${N}->${N}`> extends Diagram<N | E> {
  route(from: N, to: N): Route;
}

const WHAT = "tree()";

export function tree<const N extends Record<string, TreeSpec<string>>>(
  spec: {
    readonly nodes: N & {
      readonly [K in keyof N]: TreeSpec<Exclude<keyof N & string, K>>;
    };
  },
  options: TreeOptions<NoInfer<keyof N & string>>,
): Tree<keyof N & string, TreeEdges<N>> {
  type Id = keyof N & string;

  const l = look(options, WHAT, true);
  const { direction = "TB" } = options;

  if (direction !== "TB" && direction !== "LR") {
    throw new SceneError(`${WHAT} takes direction "TB" or "LR", got "${String(direction)}".`);
  }

  const nodes = Object.entries<TreeSpec<string>>(spec.nodes).map(([id, s]) => ({
    id,
    ...labelOf(s),
    parent: isBare(s) ? undefined : s.parent,
  }));

  const ids = nodes.map((n) => n.id);
  checkIds(ids, WHAT, "node");

  for (const n of nodes) {
    if (n.parent !== undefined) {
      known(n.parent, ids, WHAT, "node", `node "${n.id}"'s parent`);
    }
  }
  const roots = nodes.filter((n) => n.parent === undefined);

  if (roots.length !== 1) {
    throw new SceneError(
      `${WHAT} needs exactly one node with no parent, got ${roots.length === 0 ? "none" : roots.map((n) => `"${n.id}"`).join(", ")}.`,
      "Give every other node a parent.",
    );
  }

  const out = layout({
    direction,
    nodes: nodes.map((n) => ({ id: n.id, parent: n.parent, ...sizeOf(l, n.role, n.label) })),
  });

  const [dx, dy] = [-out.bounds.x, -out.bounds.y];

  const boxes = new Map(
    [...out.nodes].map(([id, b]) => [id, { x: b.x + dx, y: b.y + dy, w: b.w, h: b.h }]),
  );

  const lines = new Map(
    out.edges.map((e) => [e.to, e.points.map((p): Point => ({ x: p.x + dx, y: p.y + dy }))]),
  );

  const shown = schedule(options.reveal, out.order, WHAT);

  const drawn = (from: string, to: string): Span | undefined => {
    const [a, b] = [shown.get(from), shown.get(to)];

    const end = b ?? a;
    if (!end) {
      return undefined;
    }
    const duration = Math.min(0.35, end.duration);

    return span(Math.max(0, a?.start ?? 0, b ? b.start - duration : 0), duration);
  };

  checkDraws(
    options.draw,
    out.edges.map((e) => edgeKey(e.from, e.to)),
    WHAT,
  );

  const parts = new Map<string, Span | undefined>([
    ...out.order.map((id) => [id, shown.get(id)] as const),
    ...out.edges.map((e) => [edgeKey(e.from, e.to), drawn(e.from, e.to)] as const),
  ]);

  const handle = partsOf<Id | TreeEdges<N>>(WHAT, parts);

  /* oxlint-disable typescript/no-non-null-assertion -- Validated diagram IDs and aligned layout/part arrays establish these required entries. */
  const draw = (between?: Child): SceneElement => (
    <Group ref={handle.ref}>
      {out.edges.map((e) => (
        <Edge
          key={edgeKey(e.from, e.to)}
          look={l}
          points={lines.get(e.to)!}
          draw={drawnBy(options.draw, edgeKey(e.from, e.to), drawn(e.from, e.to), WHAT)}
        />
      ))}
      {between}
      {nodes.map((n) => {
        const at = shown.get(n.id);

        return (
          <Node
            key={n.id}
            look={l}
            role={n.role}
            label={n.label}
            box={boxes.get(n.id)!}
            motion={at && pop(at)}
          />
        );
      })}
    </Group>
  );
  /* oxlint-enable typescript/no-non-null-assertion */

  const up = (id: string): Array<string> => {
    const parent = out.parent.get(id);

    return parent === undefined ? [id] : [id, ...up(parent)];
  };

  return {
    node: draw(),
    with: draw,
    size: [Math.ceil(out.bounds.w), Math.ceil(out.bounds.h)],
    span: extent([...parts.values()]),
    ...handle,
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

      const [a, b] = [up(from), up(to)];
      const meet = a.find((id) => b.includes(id));
      if (meet === undefined || meet === null) {
        throw new Error("Expected meet to be present.");
      }

      return new Route([
        // oxlint-disable-next-line typescript/no-non-null-assertion -- Validated diagram IDs and aligned layout/part arrays establish these required entries.
        ...a.slice(0, a.indexOf(meet)).map((id) => reversedHelper(lines.get(id)!)),
        ...b
          .slice(0, b.indexOf(meet))
          .reverse()
          // oxlint-disable-next-line typescript/no-non-null-assertion -- Validated diagram IDs and aligned layout/part arrays establish these required entries.
          .map((id) => lines.get(id)!),
      ]);
    },
  };
}
