import { center, group, shape, text, circle, ease, line, rect, span, track } from "svjeez";
import type { SceneElement, Span, Child, Hex } from "svjeez";

import { SceneError } from "svjeez/render";
import { sequence as layout } from "./layout/sequence.ts";
import type { SequenceRow } from "./layout/sequence.ts";
import type { Box, Size } from "./layout/box.ts";
import {
  Route,
  checkIds,
  drawChip,
  drawEdge,
  checkDraws,
  drawnBy,
  fade,
  drawNode,
  extent,
  known,
  labelOf,
  labelSize,
  look,
  mix,
  partsOf,
  pop,
  sizeOf,
  schedule,
} from "./kit.ts";
import type { Diagram, EdgeDiagramOptions, Reveal } from "./kit.ts";
import type { ArrowHead, Labelled, SequenceBox, SequenceMessage } from "./types.ts";

const drawOfHelper = (beat: Span) => span(beat.start, Math.min(0.5, beat.duration * 0.7));

const fadeOfHelper = (beat: Span) => span(beat.start, Math.min(0.25, beat.duration));

const padHelper = (b: Box): Box => ({ x: b.x - 3, y: b.y - 1, w: b.w + 6, h: b.h + 2 });

export interface SequenceOptions extends EdgeDiagramOptions {
  /** One span plays the rows one after another; a record times the rows it names, by id ("message-1", "note-2", counted over messages and notes together). */
  readonly reveal?: Reveal<RowId>;
}

export type RowId = `message-${number}` | `note-${number}`;

export interface Sequence<A extends string> extends Diagram<A> {
  message(index: number): {
    readonly span: Span | undefined;
    readonly route: Route;
  };
}

const WHAT = "sequence()";

interface Leaf {
  readonly kind: "message" | "note";
  readonly text: string;
  readonly reply: boolean;
  readonly head: ArrowHead | undefined;
  readonly number: number | undefined;
}

interface Frame {
  readonly keyword: string;
  readonly label: string | undefined;
  readonly sections: ReadonlyArray<string | undefined>;
  readonly color: Hex | undefined;
  readonly opacity: number;
}

export function sequence<const A extends Record<string, Labelled>>(
  spec: {
    readonly actors: A;
    readonly messages: ReadonlyArray<SequenceMessage<NoInfer<keyof A & string>>>;
    readonly title?: string;
    readonly boxes?: ReadonlyArray<SequenceBox<NoInfer<keyof A & string>>>;
  },
  options: SequenceOptions,
): Sequence<keyof A & string> {
  type Id = keyof A & string;

  const l = look(WHAT, true, options);
  const actors = Object.entries<Labelled>(spec.actors).map(([id, s]) => ({ id, ...labelOf(s) }));
  const ids = actors.map((a) => a.id);
  checkIds(ids, WHAT, "actor");

  const stream: Array<SequenceRow> = [];
  const leaves: Array<Leaf> = [];
  const frames: Array<Frame> = [];
  let counting: number | false = false;

  const tag = (text: string): Size => ({
    w: l.measure(text, l.small) + 14,
    h: Math.round(l.small * 1.6),
  });

  const bracket = (text: string | undefined): Size | undefined => {
    if (text === undefined || text === "") {
      return undefined;
    }
    const t = `[${text}]`;

    return { w: l.measure(t, l.small), h: Math.round(l.small * 1.4) };
  };

  const walk = (items: ReadonlyArray<SequenceMessage<string>>): void => {
    for (const m of items) {
      const where = `message ${leaves.length + 1}`;

      if ("block" in m) {
        const plain = m.block === "rect";

        if (plain && m.color === undefined) {
          throw new SceneError(
            `${WHAT} rect needs a color.`,
            'Give the block { block: "rect", color: "#bfdfff" }.',
          );
        }

        frames.push({
          keyword: m.block,
          label: m.label,
          sections: (m.sections ?? []).map((x) => x.label),
          color: m.color,
          opacity: m.opacity ?? 1,
        });
        stream.push({
          kind: "open",
          tab: plain ? undefined : tag(m.block),
          label: plain ? undefined : bracket(m.label),
        });
        walk(m.messages);

        for (const section of m.sections ?? []) {
          stream.push({ kind: "divider", label: bracket(section.label) });
          walk(section.messages);
        }

        stream.push({ kind: "close" });
      } else if ("activate" in m) {
        stream.push({ kind: "activate", actor: known(m.activate, ids, WHAT, "actor", where) });
      } else if ("deactivate" in m) {
        stream.push({ kind: "deactivate", actor: known(m.deactivate, ids, WHAT, "actor", where) });
      } else if ("autonumber" in m) {
        counting = m.autonumber;
      } else if ("note" in m) {
        const [first, second] = [m.note].flat();

        if (second !== undefined && m.side) {
          throw new SceneError(
            `${WHAT} note ${leaves.length + 1} has two actors and a side.`,
            "Give a note over two actors no side, or name one actor to put it beside.",
          );
        }

        stream.push({
          kind: "note",
          // oxlint-disable-next-line typescript/no-non-null-assertion -- Validated diagram IDs and aligned layout/part arrays establish these required entries.
          actor: known(first!, ids, WHAT, "actor", `note ${leaves.length + 1}`),
          to:
            second === undefined
              ? undefined
              : known(second, ids, WHAT, "actor", `note ${leaves.length + 1}`),
          side: m.side,
          size: { w: l.measure(m.text, l.small) + 20, h: Math.round(l.small * 1.4 + 12) },
        });
        leaves.push({
          kind: "note",
          text: m.text,
          reply: false,
          head: undefined,
          number: undefined,
        });
      } else {
        const [from, to, text, extra] = m;

        stream.push({
          kind: "message",
          from: known(from, ids, WHAT, "actor", where),
          to: known(to, ids, WHAT, "actor", where),
          label: labelSize(l, text),
          activate: extra?.activate,
          deactivate: extra?.deactivate,
        });
        leaves.push({
          kind: "message",
          text,
          reply: extra?.reply ?? false,
          head: extra?.head,
          number: counting === false ? undefined : counting,
        });

        if (counting !== false) {
          counting += 1;
        }
      }
    }
  };

  walk(spec.messages);

  for (const box of spec.boxes ?? []) {
    for (const id of box.actors) {
      known(id, ids, WHAT, "actor", "box");
    }
  }

  const heading = spec.title ? l.measure(spec.title, l.size * 1.15, l.weight) : undefined;

  const out = layout({
    actors: actors.map((a) => ({ id: a.id, ...sizeOf(l, a.role, a.label) })),
    rows: stream,
    title: heading === undefined ? undefined : { w: heading, h: Math.round(l.size * 1.6) },
    boxes: (spec.boxes ?? []).map((b) => ({ actors: b.actors, label: bracket(b.label) })),
  });

  const [dx, dy] = [-out.bounds.x, -out.bounds.y];
  const move = (b: Box): Box => ({ x: b.x + dx, y: b.y + dy, w: b.w, h: b.h });
  const heads = new Map([...out.heads].map(([id, b]) => [id, move(b)]));

  const placed = out.rows.map((r) => ({
    points: r.points.map((p) => ({ x: p.x + dx, y: p.y + dy })),
    box: move(r.box),
  }));

  const rowIds = leaves.map((row, i) => `${row.kind}-${i + 1}`);
  const shown = schedule(options.reveal, rowIds, WHAT);
  const beats: ReadonlyArray<Span | undefined> = rowIds.map((id) => shown.get(id));

  checkDraws(
    options.draw,
    leaves.flatMap((row, i) => (row.kind === "note" ? [] : [`message-${i + 1}`])),
    WHAT,
  );

  /** A frame or divider shows with the first row after it, a bar with the row that starts it. */
  const next = (count: number): Span | undefined => {
    const beat = beats[Math.min(count, beats.length - 1)];

    return beat && fadeOfHelper(beat);
  };

  const prior = (count: number): Span | undefined => {
    const beat = beats[Math.max(count - 1, 0)];

    return beat && fadeOfHelper(beat);
  };

  /** A bar grows from the row that starts it to the row that ends it. */
  const grow = (from: number, until: number, b: Box) => {
    const [first, last] = [beats[Math.max(from - 1, 0)], beats[Math.max(until - 1, 0)]];

    if (!first || !last) {
      return rect(b.w, b.h);
    }
    const end = drawOfHelper(last);

    return track(rect(b.w, 0)).to(
      rect(b.w, b.h),
      span(first.start, Math.max(end.start + end.duration - first.start, 0.05)),
      { curve: ease.linear },
    );
  };

  const noteTint = mix(l.colors.accent, l.colors.background, 0.88);
  const edgeLine = l.colors.muted;
  const widest = Math.max(1, ...leaves.map((x) => x.number ?? 0));
  const badge = Math.max(8, Math.ceil(l.measure(String(widest), l.small) / 2) + 4);

  /* oxlint-disable typescript/no-non-null-assertion -- Validated diagram IDs and aligned layout/part arrays establish these required entries. */
  const draw = (between?: Child): SceneElement =>
    group({ ref: handle.ref }, [
      out.boxes.map((g, i) => {
        const b = move(g.box);
        const given = spec.boxes![i];
        if (given === undefined || given === null) {
          throw new Error("Expected given to be present.");
        }

        return group({ key: `box-${i}` }, [
          shape({
            key: "frame",
            geometry: rect(b.w, b.h, { radius: 6 }),
            at: [b.x, b.y],
            anchor: "top-left",
            fill: given.color
              ? mix(given.color, l.colors.background, 1 - (given.opacity ?? 1) * 0.12)
              : mix(l.colors.line, l.colors.background, 0.88),
            stroke: { paint: l.colors.line, width: 1 },
          }),
          g.label &&
            given.label !== undefined &&
            text(
              {
                key: "label",
                font: l.font,
                size: l.small,
                fill: l.colors.muted,
                anchor: "top-left",
                at: [move(g.label).x, move(g.label).y],
              },
              [`[${given.label}]`],
            ),
        ]);
      }),
      frames.map((f, i) => {
        if (f.keyword !== "rect") {
          return undefined;
        }
        const b = move(out.frames[i]!.box);
        const beat = next(out.frames[i]!.at);

        return shape({
          key: `rect-${i}`,
          geometry: rect(b.w, b.h),
          at: [b.x, b.y],
          fill: mix(f.color!, l.colors.background, 1 - f.opacity),
          opacity: beat && fade(beat),
        });
      }),
      [...out.lifelines].map(([id, [a, b]]) =>
        shape({
          key: `${id}:life`,
          geometry: line([a.x + dx, a.y + dy], [b.x + dx, b.y + dy]),
          stroke: { paint: l.colors.line, width: 1, dash: [3, 4] },
        }),
      ),
      actors.map((a) =>
        drawNode({ key: a.id, look: l, role: a.role, label: a.label, box: heads.get(a.id)! }),
      ),
      heading !== undefined &&
        out.title &&
        text(
          {
            key: "title",
            font: l.font,
            size: l.size * 1.15,
            weight: l.weight,
            fill: l.colors.text,
            anchor: "center",
            at: [move(out.title).x + heading / 2, move(out.title).y + out.title.h / 2],
          },
          [spec.title],
        ),
      out.bars.map((bar, i) => {
        const b = move(bar.box);
        const beat = prior(bar.at);

        return shape({
          key: `bar-${i}`,
          geometry: grow(bar.at, bar.until, b),
          at: [b.x, b.y],
          anchor: "top-left",
          fill: mix(l.colors.accent, l.colors.background, 0.75),
          stroke: { paint: l.colors.accent, width: 1 },
          opacity: beat && fade(beat),
        });
      }),
      frames.map((f, i) => {
        if (f.keyword === "rect") {
          return undefined;
        }
        const g = out.frames[i];
        if (g === undefined || g === null) {
          throw new Error("Expected g to be present.");
        }
        const b = move(g.box);
        const beat = next(g.at);

        return group({ key: `frame-${i}`, opacity: beat && fade(beat) }, [
          shape({
            key: "frame",
            geometry: rect(b.w, b.h, { radius: 3 }),
            at: [b.x, b.y],
            anchor: "top-left",
            stroke: { paint: edgeLine, width: 1 },
          }),
          g.tab &&
            center(
              {
                key: "tab",
                at: [move(g.tab).x, move(g.tab).y],
                anchor: "top-left",
                width: g.tab.w,
                height: g.tab.h,
                radius: 3,
                fill: noteTint,
                stroke: { paint: edgeLine, width: 1 },
              },
              [
                text({ font: l.font, size: l.small, weight: l.weight, fill: l.colors.text }, [
                  f.keyword,
                ]),
              ],
            ),
          g.label &&
            f.label !== undefined &&
            drawChip({
              key: "label",
              look: l,
              box: padHelper(move(g.label)),
              text: `[${f.label}]`,
            }),
          g.dividers.map((d, k) => {
            const text = f.sections[k];
            const mark = next(d.at);

            return group({ key: `divider-${k}`, opacity: mark && fade(mark) }, [
              shape({
                key: "rule",
                geometry: line([b.x, d.y + dy], [b.x + b.w, d.y + dy]),
                stroke: { paint: edgeLine, width: 1, dash: [5, 4] },
              }),
              d.label &&
                text !== undefined &&
                drawChip({
                  key: "label",
                  look: l,
                  box: padHelper(move(d.label)),
                  text: `[${text}]`,
                }),
            ]);
          }),
        ]);
      }),
      between,
      leaves.map((row, i) => {
        const { points, box } = placed[i]!;
        const beat = beats[i];

        if (row.kind === "note") {
          return center(
            {
              key: `note-${i + 1}`,
              at: [box.x, box.y],
              anchor: "top-left",
              width: box.w,
              height: box.h,
              radius: 4,
              fill: noteTint,
              stroke: { paint: l.colors.accent, width: 1 },
              motion: beat && pop(fadeOfHelper(beat)),
            },
            [text({ font: l.font, size: l.small, fill: l.colors.text }, [row.text])],
          );
        }

        return group({ key: `message-${i + 1}` }, [
          drawEdge({
            key: "arrow",
            look: l,
            points,
            head: row.head ?? "filled",
            stroke: row.reply ? { dash: [5, 4] } : undefined,
            draw: drawnBy(options.draw, `message-${i + 1}`, beat && drawOfHelper(beat), WHAT),
          }),
          drawChip({
            key: "label",
            look: l,
            box,
            text: row.text,
            fill: l.colors.text,
            motion: beat && pop(fadeOfHelper(beat)),
          }),
          row.number !== undefined &&
            group(
              {
                key: "number",
                at: [points[0]!.x, points[0]!.y],
                motion: beat && pop(fadeOfHelper(beat)),
              },
              [
                shape({ key: "dot", geometry: circle(badge), fill: l.colors.text }),
                text(
                  {
                    key: "n",
                    font: l.font,
                    size: l.small,
                    fill: l.colors.background,
                    anchor: "center",
                    at: [0, 0],
                  },
                  [String(row.number)],
                ),
              ],
            ),
        ]);
      }),
    ]);
  /* oxlint-enable typescript/no-non-null-assertion */

  const parts = new Map<string, Span | undefined>(ids.map((id) => [id, undefined]));
  const handle = partsOf<Id>(WHAT, parts);

  return {
    node: draw(),
    with: draw,
    size: [Math.ceil(out.bounds.w), Math.ceil(out.bounds.h)],
    span: extent(
      // oxlint-disable-next-line typescript/no-non-null-assertion -- Validated diagram IDs and aligned layout/part arrays establish these required entries.
      beats.map((b, i) => b && (leaves[i]!.kind === "note" ? fadeOfHelper(b) : drawOfHelper(b))),
    ),
    ...handle,
    message: (index) => {
      const row = placed[index];

      if (!Number.isInteger(index) || !row) {
        throw new SceneError(
          `${WHAT} has no message ${index}.`,
          `Count from 0: it has ${leaves.length}.`,
        );
      }

      return { span: beats[index], route: new Route([row.points]) };
    },
  };
}
