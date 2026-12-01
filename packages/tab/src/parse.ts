import { SceneError } from "svjeez/render";
import { chordNamed, keyNamed } from "./theory.ts";
import type { Beat, Duration, Measure, Note, Score, Tuplet } from "./types.ts";

const DURATIONS = new Map<string, Duration>([
  ["w", 1],
  ["h", 2],
  ["q", 4],
  ["e", 8],
  ["s", 16],
  ["t", 32],
]);

const NOTE = /^(-|x|\((\d+|x)\)|<(\d+)>|\d+)\/(\d+)(.*)$/;
const SUFFIX = /^(?:[hp^]|s|~|b(\d*\.?\d+)?)/;

/**
 * Reads tab text. Tokens are separated by spaces:
 *
 * ```text
 * w h q e s t        set the note value for the beats after it; add . for a dot
 * 5/3                fret 5 on string 3 (1 is the highest)
 * 0/6+2/5+2/4        a chord
 * r                  a rest
 * |                  a barline
 * 3{ e 5/1 7/1 8/1 } a tuplet: three in the time of two
 * x/5 (5)/3 <12>/2   dead, ghost and harmonic notes; (x)/5 is a ghosted dead note
 * -/3                tied from the last note on string 3
 * 5/3h 7/3           h, p or ^ slurs to the next note on the string; s slides
 * 7/3b 7/3b.5 5/2~   bend a full step or a half, vibrato
 * @Am7 @C/E @-       the chord in effect from the next beat on, drawn above the staff; @- ends it
 * @key:F#m           the key from the next beat on
 * @width:1.5         anywhere in a measure: draw it 1.5 times as wide as it would be (1 or more)
 * # ...              a comment to the end of the line (a # inside a word, as in C#m, is not one)
 * ```
 */
export const parse = (source: string): Score => {
  const tokens = source
    .replaceAll(/(^|\s)#.*$/gm, "$1")
    .replaceAll(/(\d+)\{/g, " $1{ ")
    .replaceAll(/[}|]/g, " $& ")
    .split(/\s+/)
    .filter((token) => token !== "");

  const measures: Array<Measure> = [];
  let beats: Array<Beat> = [];
  let duration: Duration = 4;
  let dots = 0;
  let tuplet: Tuplet | undefined;
  // Markers wait for the beat they belong to.
  let chord: string | undefined;
  let key: string | undefined;
  let width: number | undefined;
  const last = new Map<number, number | "x">();

  const where = () => `in measure ${measures.length + 1}`;

  /** Says where a bad marker is, keeping the reason. */
  const checked = (read: () => void, token: string) => {
    try {
      read();
    } catch (error) {
      if (!(error instanceof SceneError)) {
        throw error;
      }
      throw new SceneError(
        `"${token}" ${where()}: ${error.problem}`,
        error.fix ??
          "Write @ before a chord symbol, like @Am7, or @key: before a key, like @key:F#m.",
        {},
        { cause: error },
      );
    }
  };

  const close = () => {
    if (beats.length > 0) {
      measures.push({ beats, ...(width !== undefined && { width }) });
      beats = [];
      width = undefined;
    } else if (width !== undefined) {
      throw new SceneError(
        `A @width: ${where()} has no beats to widen.`,
        "Put @width: in a measure that has notes or rests.",
      );
    }
  };

  const note = (text: string): Note => {
    const match = NOTE.exec(text);

    if (!match) {
      throw new SceneError(
        `"${text}" ${where()} is not a note.`,
        "Write a note as fret/string, like 5/3, or a chord as 0/1+1/2.",
      );
    }
    const [, head = "", ghost, harmonic, stringText = "", suffixes = ""] = match;
    const string = Number(stringText);

    if (string < 1) {
      throw new SceneError(
        `"${text}" ${where()} is on string 0.`,
        "Strings count from 1, the highest.",
      );
    }

    const tied = head === "-";
    const fret: number | "x" | undefined = tied
      ? last.get(string)
      : head === "x"
        ? "x"
        : ghost === "x"
          ? "x"
          : Number(ghost ?? harmonic ?? head);

    if (fret === undefined) {
      throw new SceneError(
        `"${text}" ${where()} ties to string ${string}, but no note came before it there.`,
        "Play a note on that string before the tie.",
      );
    }
    last.set(string, fret);

    let rest = suffixes;
    let to: Note["to"];
    let bend: number | undefined;
    let vibrato = false;

    while (rest !== "") {
      const found = SUFFIX.exec(rest);

      if (!found) {
        throw new SceneError(
          `"${text}" ${where()} ends in "${rest}", which is not a technique.`,
          "Use h, p or ^ for a slur, s for a slide, ~ for vibrato, b or b.5 for a bend.",
        );
      }
      const [mark = "", amount] = found;

      if (mark.startsWith("b")) {
        bend = amount === undefined ? 1 : Number(amount);
      } else if (mark === "~") {
        vibrato = true;
      } else {
        to = mark === "s" ? "slide" : "slur";
      }
      rest = rest.slice(mark.length);
    }

    return {
      string,
      fret,
      ...(ghost !== undefined && { ghost: true }),
      ...(harmonic !== undefined && { harmonic: true }),
      ...(tied && { tied: true }),
      ...(to && { to }),
      ...(bend !== undefined && { bend }),
      ...(vibrato && { vibrato: true }),
    };
  };

  for (const token of tokens) {
    const value = /^([whqest])(\.*)$/.exec(token);
    const group = /^(\d+)\{$/.exec(token);

    if (token === "|") {
      close();
    } else if (value) {
      duration = DURATIONS.get(value[1] ?? "") ?? 4;
      dots = value[2]?.length ?? 0;
    } else if (group) {
      const count = Number(group[1]);

      if (tuplet || count < 2) {
        throw new SceneError(
          `"${token}" ${where()} opens a tuplet ${tuplet ? "inside another" : "of fewer than two notes"}.`,
          "Close the tuplet with } before opening one, and give it two or more notes.",
        );
      }
      tuplet = { count, in: 2 ** Math.floor(Math.log2(count - 0.5)) };
    } else if (token === "}") {
      if (!tuplet) {
        throw new SceneError(`A "}" ${where()} closes no tuplet.`, "Open one with 3{ first.");
      }
      tuplet = undefined;
    } else if (token.startsWith("@width:")) {
      const text = token.slice(7);

      if (!/^\d+(\.\d+)?$/.test(text) || Number(text) < 1) {
        throw new SceneError(
          `"${token}" ${where()} is not a width.`,
          "Write @width: and a number of 1 or more, like @width:1.5. A measure only grows.",
        );
      }
      width = Number(text);
    } else if (token.startsWith("@key:")) {
      key = token.slice(5);
      checked(() => {
        keyNamed(key ?? "");
      }, token);
    } else if (token.startsWith("@")) {
      chord = token.slice(1);

      if (chord !== "-") {
        checked(() => {
          chordNamed(chord ?? "");
        }, token);
      }
    } else {
      const notes = token === "r" ? [] : token.split("+").map(note);
      beats.push({
        duration,
        dots,
        ...(tuplet && { tuplet }),
        notes,
        ...(chord !== undefined && { chord }),
        ...(key !== undefined && { key }),
      });
      chord = undefined;
      key = undefined;
    }
  }

  if (tuplet) {
    throw new SceneError(`A tuplet ${where()} is never closed.`, "Close it with }.");
  }
  if (chord !== undefined || key !== undefined) {
    throw new SceneError(
      `A marker ${where()} comes after the last beat.`,
      "Put @ markers before the beat they start on.",
    );
  }
  close();

  return { measures };
};

/** How long a beat lasts, in whole notes. */
export const lengthOf = ({ duration, dots, tuplet }: Beat): number => {
  const dotted = 2 - 0.5 ** dots;

  return (dotted / duration) * (tuplet ? tuplet.in / tuplet.count : 1);
};
