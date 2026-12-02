import type { Html } from "@effect/ui/html";
import { classOf, nameOf } from "@svjeez/tab";
import type { Chord } from "@svjeez/tab";
import type { TabPlayerMessage } from "../app/state.ts";
import { chordText } from "../doc/score.ts";
import { chordScaleOf, flatsOf, guideMotion, scaleName, spellingOf } from "./harmony.ts";

type H = Html.H<TabPlayerMessage>;

/**
 * The chord the picked note sits in, or else the measure's first: its symbol, its notes with their degrees, the scale
 * it suggests, and the chord after it with how the 3rds and 7ths move to it.
 */
export const StudyChord = (
  h: H,
  options: { readonly chord: Chord | undefined; readonly next: Chord | undefined },
) => {
  const { chord, next } = options;

  if (!chord) {
    return h.section.class("study-chord").children(h.p.class("muted").children("No chord here."));
  }
  const scale = chordScaleOf(chord);
  const motion = next ? guideMotion(chord, next) : [];

  return h.section
    .class("study-chord")
    .children(
      h.h3.children(chordText(chord.name)),
      h.div
        .class("spelling")
        .children(
          spellingOf(chord).map(({ name, degree, role }) =>
            h.span
              .class("spell", role)
              .key(name)
              .children(h.b.children(name), h.span.children(degree)),
          ),
        ),
      h.dl.children(
        h.dt.children("Scale"),
        h.dd.children(
          scaleName(chord),
          h.span
            .class("muted")
            .children(
              ` · ${scale.steps.map((step) => nameOf(classOf(chord.root + step), { octave: false, flats: flatsOf(chord) })).join(" ")}`,
            ),
        ),
        h.dt.children("Next"),
        h.dd.children(
          next ? chordText(next.name) : h.span.class("muted").children("no later chord"),
        ),
        motion.length > 0 && h.dt.children("Guide tones"),
        motion.length > 0 &&
          h.dd.children(
            motion.map(({ from, to }) =>
              h.span.class("chip-static").key(from).children(`${from}→${to}`),
            ),
          ),
      ),
    );
};
