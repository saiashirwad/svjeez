import { SceneError } from "svjeez/render";
import { chordNamed, keyNamed } from "./theory.ts";

/** What a lead sheet reads as: its bars (each a list of chords), and the tab text that plays it. */
export interface LeadSheet {
  readonly key: string | undefined;
  readonly bars: ReadonlyArray<ReadonlyArray<string>>;
  /** Tab text, one measure per line, each ending in `|`. */
  readonly measures: ReadonlyArray<string>;
}

/** The note value of each chord, by how many chords share a 4/4 bar. */
const VALUES = [["w"], ["h", "h"], ["h", "q", "q"], ["q", "q", "q", "q"]] as const;

/**
 * Reads a lead sheet: chord changes with no notes.
 *
 * ```text
 * key: C
 * 4/4
 * | Dm7 G7 | Cmaj7 | % |
 * ```
 *
 * Bars are separated by `|`, a newline also ends a bar line. Chords in a bar share it evenly (one, two or four; three
 * fit as a half and two quarters), `%` repeats the previous bar. The time can only be 4/4. `#` starts a comment.
 * Each bar becomes rests with `@` chord markers, such as `@Dm7 h r @G7 h r |`.
 * Throws a `SceneError` that says what is wrong and in which bar.
 */
export const leadsheet = (source: string): LeadSheet => {
  let key: string | undefined;
  const chunks: Array<string> = [];

  for (const raw of source.split("\n")) {
    const line = raw.replace(/(^|\s)#.*$/, "$1").trim();
    const header = /^(key|time)\s*:\s*(.*)$/i.exec(line);

    if (header?.[1]?.toLowerCase() === "key") {
      const name = header[2]?.trim() ?? "";

      try {
        keyNamed(name);
      } catch {
        throw new SceneError(
          `"${name}" is not a key: write a tonic, and m for minor, such as C or F#m`,
        );
      }
      key = name;
    } else if (header !== null || /^\d+\s*\/\s*\d+$/.test(line)) {
      const time = (header?.[2] ?? line).replaceAll(/\s/g, "");

      if (time !== "4/4") {
        throw new SceneError(`Only 4/4 is supported, not ${time}`);
      }
    } else {
      chunks.push(line);
    }
  }
  const bars: Array<ReadonlyArray<string>> = [];

  for (const text of chunks.join("|").split("|")) {
    const words = text.split(/\s+/).filter((word) => word !== "");

    if (words.length === 0) {
      continue;
    }
    const number = bars.length + 1;

    if (words.includes("%")) {
      const previous = bars.at(-1);

      if (words.length > 1) {
        throw new SceneError(`Bar ${number}: % stands alone`);
      }
      if (previous === undefined) {
        throw new SceneError(`Bar ${number}: % has no bar before it to repeat`);
      }
      bars.push(previous);
      continue;
    }
    if (words.length > 4) {
      throw new SceneError(`Bar ${number}: at most 4 chords fit in a bar, got ${words.length}`);
    }
    for (const word of words) {
      try {
        chordNamed(word);
      } catch {
        throw new SceneError(`Bar ${number}: "${word}" is not a chord`);
      }
    }
    bars.push(words);
  }
  if (bars.length === 0) {
    throw new SceneError("No bars: write chords between | bars, such as | Dm7 G7 | Cmaj7 |");
  }

  return {
    key,
    bars,
    measures: bars.map((chords, index) => {
      const values = VALUES[chords.length - 1] ?? [];
      const first = index === 0 && key !== undefined ? `@key:${key} ` : "";

      return `${first}${chords.map((chord, i) => `@${chord} ${values[i]} r`).join(" ")} |`;
    }),
  };
};
