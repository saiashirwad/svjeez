import { SceneError } from "svjeez/render";
import { distanceOf, fingerings } from "./fretting.ts";
import type { Fretted } from "./fretting.ts";
import { parse } from "./parse.ts";
import { nameOf, pitchOf } from "./theory.ts";
import type { Pitch } from "./theory.ts";
import type { Score } from "./types.ts";

export interface NotesOptions {
  /** The fret the hand starts around. Without it, the first beat takes the easiest fingering. */
  readonly near?: number;
  /** The strings to use, as numbered from 1 (the highest): `[1, 3]` keeps to the top three. */
  readonly strings?: readonly [number, number];
}

/** A pitch with its octave, a leading `-` for a tie, and the techniques after it: `-Bb3`, `D4h`, `G#2b.5`. */
const PITCH = /^(-?)([A-Ga-g][#b]?\d+)(.*)$/;
/** Tokens that mean what they mean in tab text: note values, rests, barlines, tuplets and `@` markers. */
const SAME = /^(?:[whqest]\.*|\||\d+\{|\}|r|@\S*)$/;
const MAX_FRET = 24;
/** How many ways of fingering the line so far are kept, and how many fingerings each is extended by. */
const KEPT = 8;
const TRIED = 6;
/** How much a fret of straying from the line's position costs, against a fret of moving the hand. */
const STRAY = 0.5;

/** A way of fingering the beats so far. */
interface Path {
  /** How far the hand has moved, and strayed from where the line has sat so far. */
  readonly cost: number;
  /** The fretted positions of the beats so far, summed and counted. */
  readonly sum: number;
  readonly count: number;
  readonly tokens: ReadonlyArray<string>;
  /** Where the hand is: the last beat's notes. */
  readonly hand: ReadonlyArray<Fretted>;
  readonly before: ReadonlyArray<{ readonly pitch: Pitch } & Fretted>;
  /** The string a slur or slide from the last beat goes on along. */
  readonly slurred: number | undefined;
}

/**
 * Reads tab text written in pitches, and frets it for a tuning. A note is a name and an octave instead of
 * `fret/string`, so the same line works on any tuning: `@Dm7 q D4+F4+A4+C5 e E5 F5 G5 A5 |`. Everything else is as
 * in `parse()`: note values, `r`, `|`, tuplets, `@` markers and the techniques after a note (`D4h`, `E5~`, `G4b`). A
 * `-` before a pitch ties it to the same pitch in the beat before (`-D4`), staying on its string.
 *
 * Every beat is fingered within a hand's reach (four frets, else five), and the line as a whole is fingered to move the
 * hand as little as it can. A note that slurs or slides stays on its string for the next note when it can. Every beat
 * that can't be played is named in one error.
 */
export const parseNotes = (
  source: string,
  open: ReadonlyArray<Pitch>,
  { near, strings }: NotesOptions = {},
): Score => {
  const first = strings ? Math.min(...strings) : 1;
  const last = strings ? Math.max(...strings) : open.length;
  // Strings outside the range, or already taken, get a pitch no note can reach.
  const usable = (taken: ReadonlyArray<number>, only?: number) =>
    open.map((pitch, i) =>
      i + 1 < first ||
      i + 1 > last ||
      taken.includes(i + 1) ||
      (only !== undefined && i + 1 !== only)
        ? Infinity
        : pitch,
    );
  const tokens = source
    .replaceAll(/(^|\s)#.*$/gm, "$1")
    .replaceAll(/(\d+)\{/g, " $1{ ")
    .replaceAll(/[}|]/g, " $& ")
    .split(/\s+/)
    .filter((token) => token !== "");
  const problems: Array<string> = [];
  let measure = 1;
  let paths: ReadonlyArray<Path> = [
    {
      cost: 0,
      sum: 0,
      count: 0,
      tokens: [],
      hand: near === undefined ? [] : [{ string: 0, fret: Math.max(1, near) }],
      before: [],
      slurred: undefined,
    },
  ];

  for (const token of tokens) {
    if (SAME.test(token)) {
      paths = paths.map((path) => ({
        ...path,
        tokens: [...path.tokens, token === "|" ? "|\n" : token],
        ...(token === "r" && { before: [], slurred: undefined }),
      }));
      measure += token === "|" ? 1 : 0;
      continue;
    }
    const parts = token.split("+").map((part) => PITCH.exec(part));
    const bad = token.split("+").find((_, i) => parts[i] === null);

    if (bad !== undefined) {
      problems.push(
        `"${bad}" in measure ${measure} is not a pitch: write a note name and octave, like D4 or Bb3.`,
      );
      continue;
    }
    const notes = parts.map((match) => ({
      tied: match?.[1] === "-",
      name: match?.[2] ?? "",
      pitch: pitchOf(match?.[2] ?? ""),
      suffix: match?.[3] ?? "",
    }));
    const fresh = notes.filter((n) => !n.tied);
    const pitches = fresh.map((n) => n.pitch);
    const suffixes = new Map(notes.map((n) => [n.pitch, n.suffix]));

    const extended = paths.flatMap((path): ReadonlyArray<Path> => {
      const held = notes.map((n) =>
        n.tied ? path.before.find((b) => b.pitch === n.pitch) : undefined,
      );
      const missing = notes.filter((n, i) => n.tied && held[i] === undefined);

      if (missing.length > 0) {
        problems.push(
          `${missing.map((n) => n.name).join(", ")} in measure ${measure} is tied to a note the beat before doesn't play.`,
        );

        return [];
      }
      const heldNotes = held.flatMap((h) => (h ? [h] : []));
      const taken = heldNotes.map((h) => h.string);
      // A hammer-on or slide goes on along the same string, when the next note can be played there.
      const along =
        path.slurred !== undefined && fresh.length === 1
          ? fingerings(pitches, usable(taken, path.slurred))
          : [];
      const ways = (reach: ReadonlyArray<Pitch>) => {
        const all = fingerings(pitches, reach);

        return all.length > 0 ? all : fingerings(pitches, reach, { span: 5 });
      };
      const options = fresh.length === 0 ? [[]] : along.length > 0 ? along : ways(usable(taken));

      return options
        .map((fingering) => ({
          fingering,
          move: distanceOf(path.hand, [...fingering, ...heldNotes]),
        }))
        .sort((a, b) => a.move - b.move)
        .slice(0, TRIED)
        .map(({ fingering, move }) => {
          const placed = [
            ...fingering.map((f) => ({ ...f, pitch: (open[f.string - 1] ?? 0) + f.fret })),
            ...heldNotes,
          ].sort((a, b) => a.string - b.string);
          const only = placed.length === 1 ? placed[0] : undefined;
          const fretted = placed.filter((p) => p.fret > 0);
          const position =
            fretted.reduce((sum, p) => sum + p.fret, 0) / Math.max(1, fretted.length);
          // A line should stay put: straying from where it has sat costs, as moving the hand does.
          const stray =
            fretted.length === 0 || path.count === 0
              ? 0
              : STRAY * Math.abs(position - path.sum / path.count);

          return {
            cost: path.cost + move + stray,
            sum: path.sum + (fretted.length === 0 ? 0 : position),
            count: path.count + (fretted.length === 0 ? 0 : 1),
            tokens: [
              ...path.tokens,
              placed
                .map(
                  (p) =>
                    `${heldNotes.includes(p) ? "-" : p.fret}/${p.string}${suffixes.get(p.pitch) ?? ""}`,
                )
                .join("+"),
            ],
            hand: placed,
            before: placed,
            slurred:
              only !== undefined && /[hp^s]/.test(notes[0]?.suffix ?? "") ? only.string : undefined,
          };
        });
    });

    if (extended.length === 0) {
      const reach = usable([]);
      const unreachable = fresh.filter(
        (n) => !reach.some((base) => n.pitch - base >= 0 && n.pitch - base <= MAX_FRET),
      );

      // A tie with nothing to tie to is already named.
      if (fresh.length === notes.length) {
        problems.push(
          unreachable.length > 0
            ? `${unreachable.map((n) => n.name).join(", ")} in measure ${measure} is out of reach of strings ${first}-${last} (open ${open
                .slice(first - 1, last)
                .map((p) => nameOf(p))
                .join(" ")}, ${MAX_FRET} frets).`
            : `${fresh.map((n) => n.name).join("+")} in measure ${measure} can't be played together: too far apart for one hand, or not enough free strings.`,
        );
      }
      continue;
    }
    paths = extended.toSorted((a, b) => a.cost - b.cost).slice(0, KEPT);
  }
  if (problems.length > 0) {
    throw new SceneError(
      [...new Set(problems)].join("\n"),
      "Use pitches the tuning can reach, keep each chord within a hand's span, or change 'strings'.",
    );
  }

  return parse(paths.reduce((best, p) => (p.cost < best.cost ? p : best)).tokens.join(" "));
};
