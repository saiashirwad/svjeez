import { SceneError } from "svjeez/render";
import type { Box } from "./box.ts";

export interface SankeyInput {
  readonly nodes: ReadonlyArray<string>;
  readonly links: ReadonlyArray<{
    readonly from: string;
    readonly to: string;
    readonly value: number;
  }>;
  /** Distance from the left edge of the first column to the left edge of the last. */
  readonly span: number;
  readonly height: number;
  readonly nodeWidth: number;
  readonly gap: number;
}

export interface SankeyLayout {
  readonly nodes: ReadonlyMap<string, Box>;
  readonly column: ReadonlyMap<string, number>;
  /** The flow through each node. */
  readonly flow: ReadonlyMap<string, number>;
  readonly columns: number;
  /** In input order. `y0` and `y1` are the centers of the band at its source and at its target. */
  readonly links: ReadonlyArray<{
    readonly from: string;
    readonly to: string;
    readonly thickness: number;
    readonly x0: number;
    readonly y0: number;
    readonly x1: number;
    readonly y1: number;
  }>;
  readonly bounds: Box;
}

const PASSES = 6;

/** Columns by longest path, node heights by flow, then a few passes that pull each node level with its bands. */
export function sankey(input: SankeyInput): SankeyLayout {
  const { height, nodeWidth, gap } = input;
  const n = input.nodes.length;
  const index = new Map(input.nodes.map((id, i) => [id, i]));

  if (index.size !== n) {
    throw new SceneError("sankey() node ids must be unique.");
  }

  const links = input.links.map((link) => {
    const [from, to] = [index.get(link.from), index.get(link.to)];

    if (from === undefined || to === undefined) {
      throw new SceneError(
        `sankey() link ${JSON.stringify(link.from)} to ${JSON.stringify(link.to)} names an unknown node.`,
      );
    }

    if (!(link.value > 0 && Number.isFinite(link.value))) {
      throw new SceneError(`sankey() link values must be above 0, got ${link.value}.`);
    }

    return { from, to, value: link.value, thickness: 0, y0: 0, y1: 0 };
  });

  const out = input.nodes.map((): Array<number> => []);
  const into = input.nodes.map((): Array<number> => []);
  links.forEach((link, k) => {
    // oxlint-disable-next-line typescript/no-non-null-assertion -- Validated node/edge IDs and bounded column positions share the dense adjacency-table domain.
    out[link.from]!.push(k);
    // oxlint-disable-next-line typescript/no-non-null-assertion -- Validated node/edge IDs and bounded column positions share the dense adjacency-table domain.
    into[link.to]!.push(k);
  });

  const depth = Array.from({ length: n }, () => 0);
  const pending = into.map((list) => list.length);
  const order = [...pending.keys()].filter((i) => pending[i] === 0);

  for (let q = 0; q < order.length; q++) {
    const i = order[q];
    if (i === undefined || i === null) {
      throw new Error("Expected i to be present.");
    }

    // oxlint-disable-next-line typescript/no-non-null-assertion -- Validated node/edge IDs and bounded column positions share the dense adjacency-table domain.
    for (const k of out[i]!) {
      // oxlint-disable-next-line typescript/no-non-null-assertion -- Validated node/edge IDs and bounded column positions share the dense adjacency-table domain.
      const t = links[k]!.to;
      // oxlint-disable-next-line typescript/no-non-null-assertion -- Validated node/edge IDs and bounded column positions share the dense adjacency-table domain.
      depth[t] = Math.max(depth[t]!, depth[i]! + 1);

      // oxlint-disable-next-line typescript/no-non-null-assertion -- Validated node/edge IDs and bounded column positions share the dense adjacency-table domain.
      if (--pending[t]! === 0) {
        order.push(t);
      }
    }
  }

  if (order.length < n) {
    const stuck = pending.findIndex((p) => p > 0);

    throw new SceneError(
      `sankey() links form a loop through ${JSON.stringify(input.nodes[stuck])}.`,
      "Sankey flows run one way: remove the link that leads back.",
    );
  }

  const columns = Math.max(...depth) + 1;
  // oxlint-disable-next-line typescript/no-non-null-assertion -- Validated node/edge IDs and bounded column positions share the dense adjacency-table domain.
  const column = depth.map((d, i) => (out[i]!.length > 0 ? d : columns - 1));
  const members = Array.from({ length: columns }, (): Array<number> => []);
  // oxlint-disable-next-line typescript/no-non-null-assertion -- Validated node/edge IDs and bounded column positions share the dense adjacency-table domain.
  column.forEach((c, i) => members[c]!.push(i));

  const flow = input.nodes.map((_, i) =>
    Math.max(
      // oxlint-disable-next-line typescript/no-non-null-assertion -- Validated node/edge IDs and bounded column positions share the dense adjacency-table domain.
      into[i]!.reduce((sum, k) => sum + links[k]!.value, 0),
      // oxlint-disable-next-line typescript/no-non-null-assertion -- Validated node/edge IDs and bounded column positions share the dense adjacency-table domain.
      out[i]!.reduce((sum, k) => sum + links[k]!.value, 0),
    ),
  );

  const crowded = Math.max(...members.map((m) => m.length));
  const room = crowded > 1 ? Math.min(gap, height / (crowded * 2)) : gap;

  const scale = Math.min(
    // oxlint-disable-next-line typescript/no-non-null-assertion -- Validated node/edge IDs and bounded column positions share the dense adjacency-table domain.
    ...members.map((m) => (height - (m.length - 1) * room) / m.reduce((s, i) => s + flow[i]!, 0)),
  );

  for (const link of links) {
    link.thickness = link.value * scale;
  }
  const top = input.nodes.map(() => 0);
  const size = flow.map((f) => f * scale);
  const step = columns > 1 ? input.span / (columns - 1) : 0;

  for (const m of members) {
    // oxlint-disable-next-line typescript/no-non-null-assertion -- Validated node/edge IDs and bounded column positions share the dense adjacency-table domain.
    const spare = height - m.reduce((s, i) => s + size[i]!, 0) - (m.length - 1) * room;
    let y = spare / 2;

    for (const i of m) {
      top[i] = y;
      // oxlint-disable-next-line typescript/no-non-null-assertion -- Validated node/edge IDs and bounded column positions share the dense adjacency-table domain.
      y += size[i]! + room;
    }
  }

  // oxlint-disable-next-line typescript/no-non-null-assertion -- Validated node/edge IDs and bounded column positions share the dense adjacency-table domain.
  const center = (i: number): number => top[i]! + size[i]! / 2;
  const [offsetOut, offsetIn] = [links.map(() => 0), links.map(() => 0)];

  const stack = (list: Array<number>, offsets: Array<number>, far: (k: number) => number): void => {
    list.sort((a, b) => center(far(a)) - center(far(b)) || a - b);
    let y = 0;

    for (const k of list) {
      // oxlint-disable-next-line typescript/no-non-null-assertion -- Validated node/edge IDs and bounded column positions share the dense adjacency-table domain.
      offsets[k] = y + links[k]!.thickness / 2;
      // oxlint-disable-next-line typescript/no-non-null-assertion -- Validated node/edge IDs and bounded column positions share the dense adjacency-table domain.
      y += links[k]!.thickness;
    }
  };

  const stackAll = (): void => {
    for (let i = 0; i < n; i++) {
      // oxlint-disable-next-line typescript/no-non-null-assertion -- Validated node/edge IDs and bounded column positions share the dense adjacency-table domain.
      stack(out[i]!, offsetOut, (k) => links[k]!.to);
      // oxlint-disable-next-line typescript/no-non-null-assertion -- Validated node/edge IDs and bounded column positions share the dense adjacency-table domain.
      stack(into[i]!, offsetIn, (k) => links[k]!.from);
    }
  };

  const settle = (m: Array<number>, pull: number, forward: boolean): void => {
    for (const i of m) {
      // oxlint-disable-next-line typescript/no-non-null-assertion -- Validated node/edge IDs and bounded column positions share the dense adjacency-table domain.
      const list = forward ? into[i]! : out[i]!;

      if (list.length === 0) {
        continue;
      }
      let [weighted, weight] = [0, 0];

      for (const k of list) {
        const link = links[k];
        if (link === undefined || link === null) {
          throw new Error("Expected link to be present.");
        }

        const level = forward
          ? // oxlint-disable-next-line typescript/no-non-null-assertion -- Validated node/edge IDs and bounded column positions share the dense adjacency-table domain.
            top[link.from]! + offsetOut[k]! - offsetIn[k]!
          : // oxlint-disable-next-line typescript/no-non-null-assertion -- Validated node/edge IDs and bounded column positions share the dense adjacency-table domain.
            top[link.to]! + offsetIn[k]! - offsetOut[k]!;

        weighted += level * link.thickness;
        weight += link.thickness;
      }

      // oxlint-disable-next-line typescript/no-non-null-assertion -- Validated node/edge IDs and bounded column positions share the dense adjacency-table domain.
      top[i] = top[i]! + (weighted / weight - top[i]!) * pull;
    }

    m.sort((a, b) => center(a) - center(b) || a - b);
    let y = 0;

    for (const i of m) {
      // oxlint-disable-next-line typescript/no-non-null-assertion -- Validated node/edge IDs and bounded column positions share the dense adjacency-table domain.
      top[i] = Math.max(top[i]!, y);
      // oxlint-disable-next-line typescript/no-non-null-assertion -- Validated node/edge IDs and bounded column positions share the dense adjacency-table domain.
      y = top[i] + size[i]! + room;
    }

    y = height;

    for (const i of [...m].reverse()) {
      // oxlint-disable-next-line typescript/no-non-null-assertion -- Validated node/edge IDs and bounded column positions share the dense adjacency-table domain.
      top[i] = Math.min(top[i]!, y - size[i]!);
      y = top[i] - room;
    }
  };

  stackAll();

  for (let pass = 0; pass < PASSES; pass++) {
    const pull = 0.99 ** pass;

    for (let c = columns - 2; c >= 0; c--) {
      // oxlint-disable-next-line typescript/no-non-null-assertion -- Validated node/edge IDs and bounded column positions share the dense adjacency-table domain.
      settle(members[c]!, pull, false);
    }
    stackAll();

    for (let c = 1; c < columns; c++) {
      // oxlint-disable-next-line typescript/no-non-null-assertion -- Validated node/edge IDs and bounded column positions share the dense adjacency-table domain.
      settle(members[c]!, pull, true);
    }
    stackAll();
  }

  // oxlint-disable-next-line typescript/no-non-null-assertion -- Validated node/edge IDs and bounded column positions share the dense adjacency-table domain.
  const x = (i: number): number => column[i]! * step;

  return {
    nodes: new Map(
      // oxlint-disable-next-line typescript/no-non-null-assertion -- Validated node/edge IDs and bounded column positions share the dense adjacency-table domain.
      input.nodes.map((id, i) => [id, { x: x(i), y: top[i]!, w: nodeWidth, h: size[i]! }]),
    ),
    // oxlint-disable-next-line typescript/no-non-null-assertion -- Validated node/edge IDs and bounded column positions share the dense adjacency-table domain.
    column: new Map(input.nodes.map((id, i) => [id, column[i]!])),
    // oxlint-disable-next-line typescript/no-non-null-assertion -- Validated node/edge IDs and bounded column positions share the dense adjacency-table domain.
    flow: new Map(input.nodes.map((id, i) => [id, flow[i]!])),
    columns,
    links: links.map((link, k) => ({
      // oxlint-disable-next-line typescript/no-non-null-assertion -- Validated node/edge IDs and bounded column positions share the dense adjacency-table domain.
      from: input.nodes[link.from]!,
      // oxlint-disable-next-line typescript/no-non-null-assertion -- Validated node/edge IDs and bounded column positions share the dense adjacency-table domain.
      to: input.nodes[link.to]!,
      thickness: link.thickness,
      x0: x(link.from) + nodeWidth,
      // oxlint-disable-next-line typescript/no-non-null-assertion -- Validated node/edge IDs and bounded column positions share the dense adjacency-table domain.
      y0: top[link.from]! + offsetOut[k]!,
      x1: x(link.to),
      // oxlint-disable-next-line typescript/no-non-null-assertion -- Validated node/edge IDs and bounded column positions share the dense adjacency-table domain.
      y1: top[link.to]! + offsetIn[k]!,
    })),
    bounds: { x: 0, y: 0, w: input.span + nodeWidth, h: height },
  };
}
