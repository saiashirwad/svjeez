/** @jsxImportSource svjeez */
import { Group, Shape, Text, circle, ease, enter, line, polygon, rect, span, track } from "svjeez";
import type { SceneElement, Span, Child, When } from "svjeez";

import { SceneError } from "svjeez/tools";
import { lanes as layout } from "./layout/lanes.ts";
import {
  Route,
  checkIds,
  Chip,
  Edge,
  checkDraws,
  drawnBy,
  extent,
  known,
  labelOf,
  labelSize,
  look,
  mix,
  partsOf,
  pop,
} from "./kit.tsx";
import type { Diagram, EdgeDiagramOptions } from "./kit.tsx";
import type { LaneBar, LaneEvent, LaneLink, Labelled } from "./types.ts";

export interface LanesOptions extends EdgeDiagramOptions {
  readonly scale: number;
  /** `span(start, duration)` fits the lanes' timeline into that duration; an open `span(start)` plays it at its own rate. */
  readonly reveal?: When;
}

export interface Lanes<L extends string> extends Diagram<L> {
  x(t: number): number;
}

const WHAT = "lanes()";
const BAR = 18;

export function lanes<const L extends Record<string, Labelled>>(
  spec: {
    readonly lanes: L;
    readonly spans?: ReadonlyArray<LaneBar<NoInfer<keyof L & string>>>;
    readonly events?: ReadonlyArray<LaneEvent<NoInfer<keyof L & string>>>;
    readonly links?: ReadonlyArray<LaneLink<NoInfer<keyof L & string>>>;
  },
  options: LanesOptions,
): Lanes<keyof L & string> {
  type Id = keyof L & string;

  const l = look(options, WHAT, true);
  const { scale, reveal } = options;

  if (!(scale > 0 && Number.isFinite(scale))) {
    throw new SceneError(`${WHAT} needs a scale above 0, in pixels per second, got ${scale}.`);
  }
  const rows = Object.entries<Labelled>(spec.lanes).map(([id, s]) => ({ id, ...labelOf(s) }));
  const ids = rows.map((r) => r.id);
  checkIds(ids, WHAT, "lane");
  const [bars, events, links] = [spec.spans ?? [], spec.events ?? [], spec.links ?? []];
  bars.forEach((s, i) => {
    known(s.lane, ids, WHAT, "lane", `span ${i + 1}`);

    if (!(s.at >= 0 && s.duration > 0 && Number.isFinite(s.at + s.duration))) {
      throw new SceneError(
        `${WHAT} span ${i + 1} needs an at of 0 or later and a duration above 0, got at ${s.at} and duration ${s.duration}.`,
      );
    }
  });
  events.forEach((e, i) => {
    known(e.lane, ids, WHAT, "lane", `event ${i + 1}`);

    if (!(e.at >= 0 && Number.isFinite(e.at))) {
      throw new SceneError(`${WHAT} event ${i + 1} needs an at of 0 or later, got ${e.at}.`);
    }
  });
  links.forEach((k, i) => {
    known(k.from, ids, WHAT, "lane", `link ${i + 1}`);
    known(k.to, ids, WHAT, "lane", `link ${i + 1}`);

    if (k.from === k.to) {
      throw new SceneError(
        `${WHAT} link ${i + 1} runs from "${k.from}" to itself.`,
        "Link two different lanes.",
      );
    }

    if (!(k.at >= 0 && Number.isFinite(k.at))) {
      throw new SceneError(`${WHAT} link ${i + 1} needs an at of 0 or later, got ${k.at}.`);
    }
  });

  const out = layout({
    lanes: rows.map((r) => ({
      id: r.id,
      label: { w: l.measure(r.label, l.size, l.weight) + 16, h: l.size },
    })),
    spans: bars.map((s) => ({ lane: s.lane, from: s.at, to: s.at + s.duration })),
    events: events.map((e) => ({
      ...e,
      label: e.label === undefined ? undefined : labelSize(l, e.label),
    })),
    links,
    scale,
    bar: BAR,
  });

  const [dx, dy] = [-out.bounds.x, -out.bounds.y];

  if (
    reveal !== undefined &&
    !(
      reveal.start >= 0 &&
      Number.isFinite(reveal.start) &&
      (reveal.duration === undefined || reveal.duration > 0)
    )
  ) {
    throw new SceneError(
      `${WHAT} reveal needs a start of 0 or later and a duration above 0, got span(${reveal.start}, ${reveal.duration}).`,
    );
  }
  const rate = reveal?.duration === undefined ? 1 : reveal.duration / out.end;
  const when = (t: number): number => (reveal?.start ?? 0) + t * rate;
  const at = (t: number, duration: number): Span => span(when(t), duration * rate);
  // oxlint-disable-next-line typescript/no-non-null-assertion -- Validated diagram IDs and aligned layout/part arrays establish these required entries.
  const role = (lane: string) => rows.find((r) => r.id === lane)!.role;
  checkDraws(
    options.draw,
    links.map((_, i) => `link-${i + 1}`),
    WHAT,
  );

  const area = { x: out.track.x + dx, y: out.track.y + dy, w: out.track.w, h: out.track.h };
  const stripe = mix(l.colors.line, l.colors.background, 0.92);

  const busy = (lane: string): Span | undefined =>
    reveal &&
    extent([
      ...bars.filter((s) => s.lane === lane).map((s) => at(s.at, s.duration)),
      ...events.filter((e) => e.lane === lane).map((e) => at(e.at, 0.3)),
      ...links.filter((k) => k.from === lane || k.to === lane).map((k) => at(k.at, 0.3)),
    ]);

  const parts = new Map<string, Span | undefined>(ids.map((id) => [id, busy(id)]));
  const handle = partsOf<Id>(WHAT, parts);

  const draw = (between?: Child): SceneElement => (
    <Group ref={handle.ref}>
      {rows.map((r, i) => {
        const b = out.rows.get(r.id);
        if (b === undefined || b === null) {
          throw new Error("Expected b to be present.");
        }
        const label = out.labels.get(r.id);
        if (label === undefined || label === null) {
          throw new Error("Expected label to be present.");
        }
        const mid = b.y + dy + b.h / 2;

        return (
          <Group key={r.id}>
            {i % 2 === 0 && (
              <Shape
                key="stripe"
                geometry={rect(b.w, b.h)}
                at={[b.x + dx, b.y + dy]}
                fill={stripe}
              />
            )}
            <Shape
              key="dot"
              geometry={circle(4)}
              anchor="center"
              at={[label.x + dx + 5, label.y + dy]}
              fill={l.tint(r.role)}
            />
            <Text
              key="label"
              font={l.font}
              size={l.size}
              weight={l.weight}
              fill={l.colors.text}
              anchor="left"
              at={[label.x + dx + 16, label.y + dy]}
            >
              {r.label}
            </Text>
            <Shape
              key="track"
              geometry={line([area.x, mid], [area.x + area.w, mid])}
              stroke={{ paint: l.colors.line, width: 1, dash: [2, 4] }}
            />
          </Group>
        );
      })}
      {out.ticks.map(({ t, x }, i) => (
        <Group key={`tick-${i}`}>
          <Shape
            geometry={line([x + dx, area.y], [x + dx, area.y + area.h + 4])}
            stroke={{ paint: l.colors.line, width: 1 }}
            opacity={0.4}
          />
          <Text
            font={l.font}
            size={l.small}
            fill={l.colors.muted}
            anchor="top"
            at={[x + dx, area.y + area.h + 6]}
          >{`${+t.toFixed(1)}s`}</Text>
        </Group>
      ))}
      {bars.map((s, i) => {
        const b = out.spans[i];
        if (b === undefined || b === null) {
          throw new Error("Expected b to be present.");
        }
        const tint = l.tint(s.role ?? role(s.lane));

        return (
          <Group key={`span-${i + 1}`} offset={[b.x + dx, b.y + dy]}>
            <Shape
              key="bar"
              geometry={
                reveal
                  ? track(rect(0, b.h, { radius: 4 })).to(
                      rect(b.w, b.h, { radius: 4 }),
                      at(s.at, s.duration),
                      { curve: ease.linear },
                    )
                  : rect(b.w, b.h, { radius: 4 })
              }
              fill={mix(tint, l.colors.background, 0.75)}
              stroke={{ paint: tint, width: 1 }}
            />
            {s.label !== undefined && (
              <Text
                key="label"
                font={l.font}
                size={l.small}
                fill={l.colors.muted}
                at={[8, b.h + 3]}
                motion={reveal && enter(at(s.at, 0.2))}
              >
                {s.label}
              </Text>
            )}
          </Group>
        );
      })}
      {links.map((k, i) => {
        /* oxlint-disable typescript/no-non-null-assertion -- Validated diagram IDs and aligned layout/part arrays establish these required entries. */
        const [a, b] = out.links[i]!;
        /* oxlint-enable typescript/no-non-null-assertion */

        const points = [
          { x: a.x + dx, y: a.y + dy },
          { x: b.x + dx, y: b.y + dy },
        ];

        const fire = at(k.at, 0.3);

        return (
          <Group key={`link-${i + 1}`}>
            <Edge
              key="arrow"
              look={l}
              points={points}
              draw={drawnBy(options.draw, `link-${i + 1}`, reveal && fire, WHAT)}
            />
            {reveal && (
              <Shape
                key="pulse"
                geometry={circle(4)}
                anchor="center"
                fill={l.colors.highlight}
                at={new Route([points]).travel(fire)}
                opacity={track(0)
                  .set(1, fire)
                  .set(0, span(fire.start + fire.duration))}
              />
            )}
          </Group>
        );
      })}
      {between}
      {events.map((e, i) => {
        /* oxlint-disable typescript/no-non-null-assertion -- Validated diagram IDs and aligned layout/part arrays establish these required entries. */
        const { at: p, label } = out.events[i]!;
        /* oxlint-enable typescript/no-non-null-assertion */
        const tint = l.tint(e.role ?? role(e.lane));
        const r = BAR / 2 + 1;

        /* oxlint-disable typescript/no-non-null-assertion -- Validated diagram IDs and aligned layout/part arrays establish these required entries. */
        return (
          <Group key={`event-${i + 1}`}>
            <Shape
              key="mark"
              geometry={polygon([0, -r], [r, 0], [0, r], [-r, 0])}
              anchor="center"
              at={[p.x + dx, p.y + dy]}
              fill={tint}
              stroke={{ paint: l.colors.background, width: 1 }}
              motion={
                reveal &&
                enter(at(e.at, 0.3), { from: { opacity: 0, scale: 0.3 }, curve: ease.pop })
              }
            />
            {label && (
              <Chip
                key="label"
                look={l}
                box={{ x: label.x + dx, y: label.y + dy, w: label.w, h: label.h }}
                text={e.label!}
                fill={l.colors.text}
                ground="none"
                motion={reveal && pop(at(e.at, 0.25))}
              />
            )}
          </Group>
        );
        /* oxlint-enable typescript/no-non-null-assertion */
      })}
      {reveal && (
        <Shape
          key="playhead"
          geometry={line([0, 0], [0, area.h])}
          stroke={{ paint: l.colors.highlight, width: 1.5 }}
          at={track([area.x, area.y]).to([area.x + area.w, area.y], at(0, out.end), {
            curve: ease.linear,
          })}
        />
      )}
    </Group>
  );

  return {
    node: draw(),
    with: draw,
    size: [Math.ceil(out.bounds.w), Math.ceil(out.bounds.h)],
    span: reveal && at(0, out.end),
    ...handle,
    x: (t) => out.x(t) + dx,
  };
}
