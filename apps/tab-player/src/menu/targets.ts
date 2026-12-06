import { beatNear, rangeOf } from "@svjeez/tab";
import type { BeatRange, Timeline } from "@svjeez/tab";
import type { Vec } from "svjeez";

/** A bare numeral label for a range: "3–5", or "7 · beat 2" for one beat (never "m. 7"). */
export const targetLabel = (timeline: Timeline, range: BeatRange): string => {
  const first = timeline.beats[range.from];
  const last = timeline.beats[range.to];

  if (!first || !last) {
    return "";
  }
  if (range.from === range.to) {
    const nth = timeline.beats.filter(
      (b) => b.measure === first.measure && b.index <= first.index,
    ).length;

    return `${first.measure + 1} · beat ${nth}`;
  }

  return first.measure === last.measure
    ? `${first.measure + 1}`
    : `${first.measure + 1}–${last.measure + 1}`;
};

/** How near a click must be to a beat to mean that beat, in scene pixels. */
const REACH = 14;

/**
 * What a right click at a point acts on. Inside the current selection that is the selection. Otherwise it is the beat
 * under the point, or the whole measure when the point is on empty space or above the staff; the shift key grows the
 * selection to take it in.
 */
export const targetAt = (
  timeline: Timeline,
  [x, y]: Vec,
  current: BeatRange | undefined,
  extend: boolean,
): BeatRange | undefined => {
  const beat = beatNear(timeline, [x, y]);

  if (!beat) {
    return current;
  }
  const line = timeline.lines[beat.line];
  const measure =
    timeline.measures.find((m) => m.line === beat.line && x >= m.left && x <= m.right) ??
    timeline.measures.find((m) => m.index === beat.measure);
  const whole = (line !== undefined && y < line.top - 2) || Math.abs(beat.x - x) > REACH;
  const inside = timeline.beats.filter(
    (b) => b.measure === (whole ? measure?.index : beat.measure),
  );
  const target = whole
    ? rangeOf(inside[0]?.index ?? beat.index, inside.at(-1)?.index ?? beat.index)
    : rangeOf(beat.index, beat.index);

  if (extend && current) {
    return rangeOf(Math.min(current.from, target.from), Math.max(current.to, target.to));
  }

  return current && target.from >= current.from && target.to <= current.to ? current : target;
};
