import { required } from "../../required.ts";

/** Bytes in a UTF-8 file with this text. */
export const bytesOf = (text: string): number => new TextEncoder().encode(text).length;

/** A size the way the badges print it: 1.2 KB. */
export const kb = (bytes: number): string => `${(bytes / 1024).toFixed(1)} KB`;

export const linesOf = (text: string): number => text.split("\n").length;

/**
 * How many lines an edit changed, the way a diff counts them: lines outside the longest common subsequence of the two
 * texts, a replaced line counting once.
 */
export const changedLines = (before: string, after: string): number => {
  const [a, b] = [before.split("\n"), after.split("\n")];
  let row = Array.from({ length: b.length + 1 }, () => 0);

  for (const line of a) {
    const next = [0];

    b.forEach((other, j) => {
      next.push(
        line === other ? required(row[j]) + 1 : Math.max(required(row[j + 1]), required(next[j])),
      );
    });
    row = next;
  }
  const common = required(row[b.length]);

  return Math.max(a.length - common, b.length - common);
};

export const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? "" : "s"}`;
