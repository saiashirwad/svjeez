import { group, scene } from "svjeez";
import type { Font } from "svjeez";
import { boxesOf } from "svjeez/render";
import { measureTab, tab } from "../src/index.ts";
import type { Score, TabProps, TabRow } from "../src/index.ts";

interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

interface Mark {
  readonly kind: string;
  /** The key after the kind: measure, beat and string for most marks. */
  readonly id: string;
  readonly box: Box;
}

const TEXT = new Set(["fret", "num", "tune", "bendlabel", "tuplet", "chordname"]);
/** Groups, whose boxes are the union of their marks. */
const GROUPS = new Set(["line", "beat", "notes"]);

/** Marks text must keep clear of, and by how many pixels. */
const CLEAR_OF_TEXT = new Map([
  ["bar", 2],
  ["rest", 1],
  ["stem", 1],
  ["beam", 1],
  ["flag", 1],
  ["dot", 1],
  ["bracket", 1],
  ["slide", 0.5],
  ["slur", 0.5],
  ["tie", 0.5],
  ["bend", 0.5],
  ["arrow", 0.5],
  ["vib", 0.5],
  ["mark", 0.5],
  ["markedge", 0.5],
]);

/** Pairs of marks that must not touch; a mark never collides with its own beat's marks. */
const APART: ReadonlyArray<readonly [string, string]> = [
  ["rest", "bar"],
  ["rest", "rest"],
  ["rest", "stem"],
  ["rest", "flag"],
  ["rest", "dot"],
  ["rest", "beam"],
  ["flag", "bar"],
  ["flag", "stem"],
  ["flag", "flag"],
  ["flag", "dot"],
  ["dot", "bar"],
  ["dot", "stem"],
  ["dot", "dot"],
  ["vib", "bar"],
  ["vib", "vib"],
  ["vib", "arrow"],
  ["bend", "bar"],
  ["arrow", "bar"],
  ["arrow", "arrow"],
  ["bracket", "bracket"],
  ["mark", "bar"],
  ["mark", "mark"],
  ["markedge", "markedge"],
  ["markedge", "bar"],
  ["mark", "rest"],
  ["tie", "stem"],
  ["tie", "beam"],
  ["bend", "beam"],
  ["bend", "stem"],
  ["bend", "flag"],
  ["bendrun", "bar"],
  ["arrow", "beam"],
  ["arrow", "stem"],
  ["vib", "beam"],
  ["vib", "stem"],
  ["vib", "flag"],
  ["bracket", "beam"],
];

const overlap = (a: Box, b: Box, pad: number) =>
  a.x < b.x + b.width + pad &&
  b.x < a.x + a.width + pad &&
  a.y < b.y + b.height + pad &&
  b.y < a.y + a.height + pad;

const describe = (mark: Mark) =>
  `${mark.kind}.${mark.id} [${mark.box.x.toFixed(1)}, ${mark.box.y.toFixed(1)} ${mark.box.width.toFixed(1)}×${mark.box.height.toFixed(1)}]`;

/**
 * Renders a tab and lists what makes it hard to read: overlaps, marks outside its box, off-center numbers. Given one of
 * its rows, renders just that row in its band, and checks nothing leaves the band.
 */
export const problemsOf = (props: TabProps, face: Font, row?: TabRow): ReadonlyArray<string> => {
  const { size } = measureTab(props);
  const [width, height] = [Math.ceil(size[0]), row?.height ?? Math.ceil(size[1])];
  const made = scene({ size: [width, height], title: "Tab", duration: 1 }, () =>
    row ? group({ offset: [0, -row.top] }, [row.draw()]) : group([tab(props)]),
  );
  const { ascent, descent } = face.metrics;
  const capHeight = face.metrics.capHeight ?? 0.7;
  const problems: Array<string> = [];

  const marks: Array<Mark> = Object.entries(boxesOf(made, 0)).flatMap(([path, box]) => {
    const last = path.split("/").at(-1) ?? "";
    const dot = last.indexOf(".");

    if (dot < 0 || GROUPS.has(last.slice(0, dot))) {
      return [];
    }
    const kind = last.slice(0, dot);
    const id = last.slice(dot + 1);

    if (!TEXT.has(kind)) {
      return [{ kind, id, box }];
    }
    // A text box is its line box; its ink, for digits and capitals, is the band from the baseline up to cap height.
    const textSize = box.height / (ascent + descent);
    const baseline = box.y + ascent * textSize;
    const ink = {
      x: box.x,
      width: box.width,
      y: baseline - capHeight * textSize,
      height: capHeight * textSize,
    };

    return [{ kind, id, box: ink }];
  });

  const texts = marks.filter((m) => TEXT.has(m.kind));

  for (const m of marks) {
    const { x, y, width: w, height: h } = m.box;

    if (x < -0.5 || y < -0.5 || x + w > width + 0.5 || y + h > height + 0.5) {
      problems.push(`outside ${width}×${height}: ${describe(m)}`);
    }
  }

  for (const [i, a] of texts.entries()) {
    for (const b of texts.slice(i + 1)) {
      if (overlap(a.box, b.box, 0.5)) {
        problems.push(`text on text: ${describe(a)} and ${describe(b)}`);
      }
    }
    for (const b of marks) {
      const pad = CLEAR_OF_TEXT.get(b.kind);

      // A note's own mark sits behind it by design.
      const own =
        (b.kind === "mark" || b.kind === "markedge") && a.kind === "fret" && b.id === a.id;

      if (pad !== undefined && !own && overlap(a.box, b.box, pad)) {
        problems.push(`text on ${b.kind}: ${describe(a)} and ${describe(b)}`);
      }
    }
  }

  for (const [one, other] of APART) {
    const as = marks.filter((m) => m.kind === one);
    const bs = marks.filter((m) => m.kind === other);

    for (const a of as) {
      for (const b of bs) {
        if (
          a !== b &&
          (one !== other || a.id < b.id) &&
          // Marks of one beat, `measure.beat`, may touch.
          a.id.split(".").slice(0, 2).join(".") !== b.id.split(".").slice(0, 2).join(".") &&
          overlap(a.box, b.box, 0.5)
        ) {
          problems.push(`${one} on ${other}: ${describe(a)} and ${describe(b)}`);
        }
      }
    }
  }

  // A connector too short to see reads as nothing.
  for (const m of marks.filter(
    (m) => m.kind === "slide" || m.kind === "slur" || m.kind === "tie",
  )) {
    if (m.box.width < 0.4 * (props.size ?? 12)) {
      problems.push(`too short to see: ${describe(m)}`);
    }
  }

  const lines = marks
    .filter((m) => m.kind === "strings")
    .flatMap(({ box }) => {
      const count = (props.tuning ?? ["E", "B", "G", "D", "A", "E"]).length;
      const step = (box.height - 1) / Math.max(1, count - 1);

      return Array.from({ length: count }, (_, i) => box.y + 0.5 + i * step);
    });

  for (const m of marks.filter((m) => m.kind === "fret")) {
    const center = m.box.y + m.box.height / 2;
    const nearest = Math.min(...lines.map((y) => Math.abs(y - center)));

    if (nearest > 0.75) {
      problems.push(`off its string by ${nearest.toFixed(1)}px: ${describe(m)}`);
    }
  }

  return problems;
};

/** The tab text for a score, to paste into the playground. */
export const textOf = (score: Score): string =>
  score.measures
    .map(({ beats }) => {
      let open: unknown;

      return beats
        .map((beat) => {
          const value = `${"whqest"[Math.log2(beat.duration)] ?? "q"}${".".repeat(beat.dots)}`;
          const notes =
            beat.notes.length === 0
              ? "r"
              : beat.notes
                  .map((n) => {
                    const fret = n.tied
                      ? "-"
                      : n.ghost
                        ? `(${n.fret})`
                        : n.harmonic
                          ? `<${n.fret}>`
                          : String(n.fret);
                    const marks = `${n.to === "slur" ? "^" : n.to === "slide" ? "s" : ""}${n.bend === undefined ? "" : `b${n.bend}`}${n.vibrato ? "~" : ""}`;

                    return `${fret}/${n.string}${marks}`;
                  })
                  .join("+");
          const opens = beat.tuplet && beat.tuplet !== open ? `${beat.tuplet.count}{ ` : "";
          const closes = open && beat.tuplet !== open ? "} " : "";
          open = beat.tuplet;

          return `${closes}${opens}${value} ${notes}`;
        })
        .join(" ")
        .concat(open ? " }" : "");
    })
    .join(" | ");
