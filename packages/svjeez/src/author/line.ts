import { SceneError } from "../model/scene-error";
import type { Seconds } from "../model/time";
import type { Animated, Box, SceneNode } from "../model/ir";
import { countSegment } from "./count";
import type { Tick } from "./count";
import { linesOf, metricsOf, paintsIn, placed, widthOf } from "./live";
import type { Piece, RunLook } from "./live";
import type { TextAlign } from "./text";
import { typedSegment } from "./typed";
import type { Built, Caret, Part } from "./typed";

/** One part of a counting or typing `text()`, once its looks and ticks are settled. */
export type LiveItem =
  | { readonly kind: "text"; readonly pieces: ReadonlyArray<Piece> }
  | {
      readonly kind: "typed";
      readonly parts: ReadonlyArray<Part>;
      readonly caret: Caret | undefined;
      readonly caretOpacity: Animated<number> | undefined;
      readonly ticks: ReadonlyArray<Tick>;
    }
  | {
      readonly kind: "count";
      readonly look: RunLook;
      readonly ticks: ReadonlyArray<Tick>;
    };

export interface LiveLine {
  readonly key: string;
  readonly where: string;
  readonly size: number;
  readonly align: TextAlign;
  readonly duration: Seconds;
}

export interface LiveNodes {
  readonly box: Box;
  readonly baseline: number;
  readonly node: SceneNode;
  /** The whole line as written at each moment it changes. */
  readonly ticks: Array<Tick>;
}

const SHARE: Readonly<Record<TextAlign, number>> = { start: 0, center: 0.5, end: 1 };

const sum = (values: ReadonlyArray<number>): number =>
  values.reduce((total, each) => total + each, 0);

/**
 * A text() that types or counts as one line of nodes. Its parts sit side by side, and what follows a part that changes
 * width moves with it, a step at each moment the line changes: a typed text pushes what comes after it along as it
 * types, and a count's words follow its number as it grows. The strings and runs right before a typed() are drawn in the
 * typed text's own node, so they are on screen as it starts; those around a count() move in its node too.
 */
export const liveNodes = (
  { key, where, size, align, duration }: LiveLine,
  items: ReadonlyArray<LiveItem>,
): LiveNodes => {
  const blocks = items.reduce<Array<LiveItem>>((all, item) => {
    const last = all.at(-1);

    if (item.kind === "text" && last?.kind === "text") {
      all[all.length - 1] = { kind: "text", pieces: [...last.pieces, ...item.pieces] };
    } else {
      all.push(item);
    }

    return all;
  }, []);

  /** Whether the words in block `i` belong to the part after it (they lead it), the one before it (they trail it), or neither. */
  const owner = (i: number): "lead" | "trail" | undefined => {
    const [before, after] = [blocks[i - 1], blocks[i + 1]];

    if (after?.kind === "typed") {
      return "lead";
    }

    if (before?.kind === "count") {
      return "trail";
    }

    return after?.kind === "count" ? "lead" : undefined;
  };

  const wordsAt = (i: number, side: "lead" | "trail"): ReadonlyArray<Piece> => {
    const block = blocks[i];

    return block?.kind === "text" && owner(i) === side ? block.pieces : [];
  };

  for (const block of blocks) {
    if (block.kind === "text" && block.pieces.some((piece) => /[\r\n]/.test(piece.text))) {
      throw new SceneError(
        `${where} types or counts, and live text is one line, but its words hold a line break.`,
        "Put the other lines in a text() of their own.",
      );
    }
  }

  const dynamic = blocks.filter((block) => block.kind !== "text").length;
  let seen = 0;

  const built = blocks.flatMap((block, i): Array<Built> => {
    const name = `${key}/${i + 1}`;
    const own = block.kind === "text" ? name : dynamic === 1 ? key : `${key}/${++seen}`;

    if (block.kind === "typed") {
      return [
        typedSegment(
          {
            key: own,
            where,
            size,
            lead: wordsAt(i - 1, "lead"),
            parts: block.parts,
            caret: block.caret,
            ...(block.caretOpacity !== undefined && { caretOpacity: block.caretOpacity }),
          },
          block.ticks,
          duration,
        ),
      ];
    }

    if (block.kind === "count") {
      return [
        countSegment(
          {
            key: own,
            where,
            size,
            look: block.look,
            lead: wordsAt(i - 1, "lead"),
            trail: wordsAt(i + 1, "trail"),
          },
          block.ticks,
        ),
      ];
    }

    if (owner(i) !== undefined) {
      return [];
    }
    const { top, height } = metricsOf(
      block.pieces.map((piece) => piece.look),
      size,
      where,
    );
    const width = widthOf(block.pieces, size, where);

    return [
      {
        top,
        height,
        spare: 0,
        ticks: undefined,
        width: () => width,
        shown: () => block.pieces.map((piece) => piece.text).join(""),
        node: (at): SceneNode => {
          const box: Box = { x: 0, y: 0, width, height };
          return {
            kind: "text",
            key: name,
            box,
            at,
            origin: [0, 0],
            layers: [],
            effects: [],
            size,
            lines: linesOf(block.pieces, [0, 0], size, where, paintsIn(box)),
          };
        },
      },
    ];
  });

  const baseline = Math.max(...built.map((each) => each.top));
  const height = Math.max(...built.map((each) => baseline - each.top + each.height));

  const times = [
    ...new Set([0, ...built.flatMap((each) => each.ticks?.map((tick) => tick.t) ?? [])]),
  ].sort((a, b) => a - b);

  const rows = times.map((t) => {
    const texts = built.map(
      (each) => each.ticks?.findLast((tick) => tick.t <= t)?.text ?? each.ticks?.[0]?.text ?? "",
    );
    const widths = built.map((each, i) => each.width(texts[i] ?? ""));

    return {
      t,
      widths,
      total: sum(widths),
      text: built.map((each, i) => each.shown(texts[i] ?? "")).join(""),
    };
  });

  const full = Math.max(...rows.map((row) => row.total));
  const spare = Math.max(...built.map((each) => each.spare));
  const box: Box = { x: 0, y: 0, width: full + spare, height };

  const nodes = built.map((each, i) =>
    each.node(
      placed(rows, (row) => [
        (full - row.total) * SHARE[align] + sum(row.widths.slice(0, i)),
        baseline - each.top,
      ]),
    ),
  );

  const [only] = nodes;
  const ticks = rows
    .map(({ t, text }) => ({ t, text }))
    .filter((tick, i, all) => i === 0 || tick.text !== all[i - 1]?.text);

  return {
    box,
    baseline,
    node:
      nodes.length === 1 && only
        ? only
        : {
            kind: "group",
            key: `${key}/line`,
            box,
            at: [0, 0],
            origin: [0, 0],
            layers: [],
            effects: [],
            children: nodes,
          },
    ticks,
  };
};
