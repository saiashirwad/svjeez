import { required } from "../../required.ts";
import { group, morph, sequence, shape, text, ease, enter, rect, span, track } from "svjeez";
import type { SceneElement, Vec } from "svjeez";
import { badge } from "./badge";
import {
  SALES_AFTER,
  SALES_BEFORE,
  SALES_DIFF,
  SALES_SIZE,
  salesChart,
  salesSource,
} from "./demos";
import { SHOTS, STAGE, geist, header, shown, theme } from "./kit";
import { morphingListing, typedLayout } from "./listing";
import { plural } from "./measure";

const SIZE = 14;
const CODE: Vec = [STAGE.x, 136];
const TILE = { x: 720, y: 136, w: STAGE.x + STAGE.w - 720, h: 400 } as const;

const before = salesSource(SALES_BEFORE);
const after = salesSource(SALES_AFTER);

/** The one value the edit changes, before and after, where the listing draws it. */
const changedIndex = SALES_BEFORE.findIndex((n, i) => n !== SALES_AFTER[i]);
const was = String(required(SALES_BEFORE[changedIndex]));
const now = String(required(SALES_AFTER[changedIndex]));
const style = { source: before, size: SIZE, at: CODE };
const old = typedLayout(style).find(`, ${was},`);
const fresh = typedLayout({ ...style, source: after }).find(`, ${now},`);

/** Where a value found with ", " before it and "," after it starts and ends, in a mono font. */
const valueOf = (box: typeof old, value: string) => {
  const advance = box.width / (value.length + 3);

  return { start: box.x + 2 * advance, end: box.x + box.width - advance };
};
const oldValue = valueOf(old, was);
const newValue = valueOf(fresh, now);

/** When the caret comes, when the value is retyped, when the chart follows, when the counts come in. */
const caret = 1.8;
const typed = 3.0;
const follows = 3.4;
const counted = 4.8;

/** The caret: in after the old value, then after the new one, blinking until it leaves. */
const cursor = (): SceneElement =>
  shape({
    geometry: rect(2, old.height * 0.8),
    at: track<Vec>([oldValue.end, old.y + old.height * 0.1]).to(
      [newValue.end, fresh.y + fresh.height * 0.1],
      span(typed, 0.15),
      { curve: ease.linear },
    ),
    fill: theme.blue,
    opacity: track(0)
      .to(1, span(caret, 0.05))
      .to(0, span(caret + 0.5, 0.05))
      .to(1, span(caret + 0.9, 0.05))
      .to(0, span(caret + 1.0, 0.05))
      .to(1, span(typed - 0.1, 0.05))
      .to(0, span(typed + 0.8, 0.05))
      .to(1, span(typed + 1.2, 0.05))
      .to(0, span(typed + 1.7, 0.2)),
  });

/** The old value, selected, just before it is retyped. */
const selection = (): SceneElement =>
  shape({
    geometry: rect(oldValue.end - oldValue.start + 4, old.height, { radius: 3 }),
    at: [oldValue.start - 2, old.y],
    fill: theme.blue,
    opacity: track(0)
      .to(0.3, span(caret + 0.6, 0.1))
      .to(0, span(typed, 0.05)),
  });

/** Shot 3, ten seconds: one number in a scene changes, and the bars, the colors and the total all follow. */
export const editShot = (): SceneElement => {
  const { duration } = SHOTS.edit;

  return group([
    header({ title: "change one number, not the coordinates", duration }),
    group({ motion: shown(duration, 0.2) }, [
      selection(),
      morphingListing({
        name: "sales.ts",
        states: [before, after],
        steps: [span(typed, 0.2)],
        edits: 1,
        size: SIZE,
        full: { at: CODE },
      }),
      cursor(),
      group({ offset: [TILE.x, TILE.y] }, [
        shape({
          geometry: rect(TILE.w, TILE.h, { radius: 12 }),
          fill: theme.surface,
          stroke: { paint: theme.line, width: 1 },
        }),
        group(
          { offset: [(TILE.w - SALES_SIZE[0]) / 2, (TILE.h - SALES_SIZE[1]) / 2] },
          sequence(
            { when: span(0, duration - 0.1) },
            morph(salesChart(SALES_BEFORE), salesChart(SALES_AFTER), span(follows, 0.9), {
              curve: ease.inOut,
            }),
          ),
        ),
      ]),
      badge({
        at: [TILE.x, TILE.y + TILE.h + 20],
        width: TILE.w,
        when: span(counted, 0.4),
        rows: [
          { name: "sales.ts", value: `${plural(SALES_DIFF.source, "line")} changed` },
          {
            name: "sales.svg",
            value: `${plural(SALES_DIFF.svg, "line")} changed`,
            paint: theme.blue,
          },
        ],
      }),
      text(
        {
          font: geist,
          size: 22,
          letterSpacing: -0.4,
          at: [STAGE.x, 690],
          anchor: "baseline-left",
          fill: theme.muted,
          motion: enter(span(counted + 1.2, 0.5), {
            from: { opacity: 0, offset: [0, 8] },
            curve: ease.out,
          }),
        },
        "the agent edits data; svjeez works out every coordinate again",
      ),
    ]),
  ]);
};
