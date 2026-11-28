import { SceneError } from "svjeez/render";
import { around, flip, simplify, union } from "./box.ts";
import type { Box, Direction, Point, Size } from "./box.ts";

interface TreeInput {
  readonly nodes: ReadonlyArray<{ readonly id: string; readonly parent?: string } & Size>;
  readonly direction?: Direction;
  readonly levelGap?: number;
  readonly siblingGap?: number;
}

export interface TreeLayout {
  readonly nodes: ReadonlyMap<string, Box>;
  readonly parent: ReadonlyMap<string, string>;
  readonly order: ReadonlyArray<string>;
  readonly edges: ReadonlyArray<{
    readonly from: string;
    readonly to: string;
    readonly points: ReadonlyArray<Point>;
  }>;
  readonly bounds: Box;
}

type Contour = Array<[number, number]>;

export function tree(input: TreeInput): TreeLayout {
  const { direction = "TB", levelGap = 40, siblingGap = 24 } = input;
  const lr = direction === "LR";
  const index = new Map(input.nodes.map((n, i) => [n.id, i]));

  if (index.size !== input.nodes.length) {
    throw new SceneError("tree() node ids must be unique.");
  }
  const size = input.nodes.map((n) => (lr ? { w: n.h, h: n.w } : { w: n.w, h: n.h }));
  const children = input.nodes.map((): Array<number> => []);
  const roots: Array<number> = [];
  input.nodes.forEach((n, i) => {
    if (n.parent === undefined) {
      return roots.push(i);
    }
    const p = index.get(n.parent);

    if (p === undefined) {
      throw new SceneError(
        `tree() node ${JSON.stringify(n.id)} has an unknown parent ${JSON.stringify(n.parent)}.`,
      );
    }
    // oxlint-disable-next-line typescript/no-non-null-assertion -- The validated rooted tree supplies every child/ancestor index into its parallel node tables.
    children[p]!.push(i);
  });

  if (roots.length !== 1) {
    throw new SceneError(`tree() needs exactly one root, got ${roots.length}.`);
  }

  // oxlint-disable-next-line typescript/no-non-null-assertion -- The validated rooted tree supplies every child/ancestor index into its parallel node tables.
  const order = [roots[0]!];
  const depth = Array.from({ length: input.nodes.length }, () => 0);

  for (let k = 0; k < order.length; k++) {
    // oxlint-disable-next-line typescript/no-non-null-assertion -- The validated rooted tree supplies every child/ancestor index into its parallel node tables.
    for (const c of children[order[k]!]!) {
      // oxlint-disable-next-line typescript/no-non-null-assertion -- The validated rooted tree supplies every child/ancestor index into its parallel node tables.
      depth[c] = depth[order[k]!]! + 1;
      order.push(c);
    }
  }

  if (order.length !== input.nodes.length) {
    throw new SceneError("tree() parents form a cycle.");
  }

  const offset = Array.from({ length: input.nodes.length }, () => 0);

  const lay = (v: number): Contour => {
    // oxlint-disable-next-line typescript/no-non-null-assertion -- The validated rooted tree supplies every child/ancestor index into its parallel node tables.
    const own: [number, number] = [-size[v]!.w / 2, size[v]!.w / 2];
    const kids = children[v];
    if (kids === undefined || kids === null) {
      throw new Error("Expected kids to be present.");
    }

    if (kids.length === 0) {
      return [own];
    }
    let merged: Contour = [];
    kids.forEach((c) => {
      const contour = lay(c);

      const shift =
        merged.length === 0
          ? 0
          : Math.max(
              // oxlint-disable-next-line typescript/no-non-null-assertion -- The validated rooted tree supplies every child/ancestor index into its parallel node tables.
              ...contour.slice(0, merged.length).map(([lo], d) => merged[d]![1] + siblingGap - lo),
            );

      offset[c] = shift;
      merged = Array.from({ length: Math.max(merged.length, contour.length) }, (_, d) => {
        const [a, b] = [merged[d], contour[d]];

        return b
          ? [
              Math.min(a?.[0] ?? Infinity, b[0] + shift),
              Math.max(a?.[1] ?? -Infinity, b[1] + shift),
            ]
          : // oxlint-disable-next-line typescript/no-non-null-assertion -- The validated rooted tree supplies every child/ancestor index into its parallel node tables.
            a!;
      });
    });
    // oxlint-disable-next-line typescript/no-non-null-assertion -- The validated rooted tree supplies every child/ancestor index into its parallel node tables.
    const mid = (offset[kids[0]!]! + offset[kids.at(-1)!]!) / 2;

    for (const c of kids) {
      // oxlint-disable-next-line typescript/no-non-null-assertion -- The validated rooted tree supplies every child/ancestor index into its parallel node tables.
      offset[c]! -= mid;
    }

    return [own, ...merged.map(([a, b]): [number, number] => [a - mid, b - mid])];
  };

  // oxlint-disable-next-line typescript/no-non-null-assertion -- The validated rooted tree supplies every child/ancestor index into its parallel node tables.
  lay(roots[0]!);

  const x = Array.from({ length: input.nodes.length }, () => 0);

  for (const v of order.slice(1)) {
    // oxlint-disable-next-line typescript/no-non-null-assertion -- The validated rooted tree supplies every child/ancestor index into its parallel node tables.
    x[v] = x[index.get(input.nodes[v]!.parent!)!]! + offset[v]!;
  }
  // oxlint-disable-next-line typescript/no-non-null-assertion -- The validated rooted tree supplies every child/ancestor index into its parallel node tables.
  const left = Math.min(...order.map((v) => x[v]! - size[v]!.w / 2));
  const levels = Math.max(...depth) + 1;

  const thick = Array.from({ length: levels }, (_, d) =>
    // oxlint-disable-next-line typescript/no-non-null-assertion -- The validated rooted tree supplies every child/ancestor index into its parallel node tables.
    Math.max(...order.flatMap((v) => (depth[v] === d ? [size[v]!.h] : []))),
  );

  const top: Array<number> = [];
  // oxlint-disable-next-line typescript/no-non-null-assertion -- The validated rooted tree supplies every child/ancestor index into its parallel node tables.
  thick.forEach((_, d) => top.push(d === 0 ? 0 : top[d - 1]! + thick[d - 1]! + levelGap));

  const box = (v: number): Box => ({
    // oxlint-disable-next-line typescript/no-non-null-assertion -- The validated rooted tree supplies every child/ancestor index into its parallel node tables.
    x: x[v]! - left - size[v]!.w / 2,
    // oxlint-disable-next-line typescript/no-non-null-assertion -- The validated rooted tree supplies every child/ancestor index into its parallel node tables.
    y: top[depth[v]!]! + (thick[depth[v]!]! - size[v]!.h) / 2,
    // oxlint-disable-next-line typescript/no-non-null-assertion -- The validated rooted tree supplies every child/ancestor index into its parallel node tables.
    ...size[v]!,
  });

  const out = (b: Box) => (lr ? flip(b) : b);

  const edges = order.slice(1).map((c) => {
    // oxlint-disable-next-line typescript/no-non-null-assertion -- The validated rooted tree supplies every child/ancestor index into its parallel node tables.
    const p = index.get(input.nodes[c]!.parent!);
    if (p === undefined || p === null) {
      throw new Error("Expected p to be present.");
    }
    const [a, b] = [box(p), box(c)];
    // oxlint-disable-next-line typescript/no-non-null-assertion -- The validated rooted tree supplies every child/ancestor index into its parallel node tables.
    const mid = top[depth[p]!]! + thick[depth[p]!]! + levelGap / 2;

    const points = simplify([
      { x: a.x + a.w / 2, y: a.y + a.h },
      { x: a.x + a.w / 2, y: mid },
      { x: b.x + b.w / 2, y: mid },
      { x: b.x + b.w / 2, y: b.y },
    ]);

    return {
      // oxlint-disable-next-line typescript/no-non-null-assertion -- The validated rooted tree supplies every child/ancestor index into its parallel node tables.
      from: input.nodes[p]!.id,
      // oxlint-disable-next-line typescript/no-non-null-assertion -- The validated rooted tree supplies every child/ancestor index into its parallel node tables.
      to: input.nodes[c]!.id,
      points: lr ? points.map(flip) : points,
    };
  });

  const nodes = new Map(input.nodes.map((n, i) => [n.id, out(box(i))]));

  return {
    nodes,
    parent: new Map(
      input.nodes.flatMap((n) => (n.parent === undefined ? [] : [[n.id, n.parent] as const])),
    ),
    // oxlint-disable-next-line typescript/no-non-null-assertion -- The validated rooted tree supplies every child/ancestor index into its parallel node tables.
    order: order.map((v) => input.nodes[v]!.id),
    edges,
    bounds: union([...nodes.values(), ...edges.map((e) => around(e.points))]),
  };
}
