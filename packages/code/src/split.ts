import { SceneError } from "svjeez/render";
import { sourceLines } from "./highlight.ts";
import type { Highlighted, Piece } from "./highlight.ts";

/** One node `code()` draws: its pieces, set at a 1-based line and 0-based column of the source. */
export interface CodePart {
  readonly key: string;
  readonly line: number;
  readonly col: number;
  readonly pieces: ReadonlyArray<Piece>;
}

/** How `code()` cuts highlighted lines into the nodes it draws, and what it keys them by, so a morph can match them. */
export type Split = (code: Highlighted) => ReadonlyArray<CodePart>;

interface Token {
  readonly text: string;
  readonly line: number;
  readonly col: number;
}

const LEX = /[\p{L}\p{N}_]+|[-+*/<>=!&|^~%@.:?#$\\]+|\S/gu;

const lex = (lines: ReadonlyArray<string>): Array<Token> =>
  lines.flatMap((text, line) =>
    [...text.matchAll(LEX)].map((match) => ({ text: match[0], line, col: match.index })),
  );

const textOf = (line: ReadonlyArray<Piece>): string => line.map(([, text]) => text).join("");

const keyOf = (text: string, n: number): string =>
  `${text.replaceAll("%", "%25").replaceAll("/", "%2F")}#${n}`;

const at = <Value>(values: ReadonlyArray<Value>, index: number): Value => {
  const value = values[index];

  if (value === undefined) {
    throw new RangeError(`Missing item at index ${index}.`);
  }

  return value;
};

const slice = (line: ReadonlyArray<Piece>, from: number, to: number): Array<Piece> => {
  let at = 0;

  return line.flatMap(([role, text]): Array<Piece> => {
    const [start, a, b] = [at, Math.max(at, from), Math.min(at + text.length, to)];

    at += text.length;

    return b > a ? [[role, text.slice(a - start, b - start)]] : [];
  });
};

const partsOf = (
  code: Highlighted,
  tokens: ReadonlyArray<Token>,
  keys: ReadonlyArray<string>,
): Array<CodePart> =>
  tokens.map(({ text, line, col }, i) => ({
    key: at(keys, i),
    line: line + 1,
    col,
    pieces: slice(code[line] ?? [], col, col + text.length),
  }));

const occurrences = (tokens: ReadonlyArray<Token>): Array<string> => {
  const seen = new Map<string, number>();

  return tokens.map(({ text }) => {
    const n = seen.get(text) ?? 0;

    seen.set(text, n + 1);

    return keyOf(text, n);
  });
};

/** Pairs of indices into `a` and `b` that a longest common subsequence of their texts matches. */
const common = (
  a: ReadonlyArray<Token>,
  b: ReadonlyArray<Token>,
): Array<readonly [number, number]> => {
  const table = Array.from({ length: a.length + 1 }, () =>
    Array.from({ length: b.length + 1 }, () => 0),
  );

  for (let i = a.length - 1; i >= 0; i--) {
    const row = at(table, i);
    const nextRow = at(table, i + 1);
    const tokenA = at(a, i);

    for (let j = b.length - 1; j >= 0; j--) {
      const tokenB = at(b, j);

      row[j] =
        tokenA.text === tokenB.text
          ? at(nextRow, j + 1) + 1
          : Math.max(at(nextRow, j), at(row, j + 1));
    }
  }
  const pairs: Array<readonly [number, number]> = [];
  let [i, j] = [0, 0];

  while (i < a.length && j < b.length) {
    if (at(a, i).text === at(b, j).text) {
      pairs.push([i++, j++]);
    } else if (at(at(table, i + 1), j) >= at(at(table, i), j + 1)) {
      i++;
    } else {
      j++;
    }
  }

  return pairs;
};

/** Keys for `next` that carry over from `before`: in-order matches first, then a same-text token that moved, nearest line first; the rest get keys no state has used. */
const carried = (
  before: ReadonlyArray<Token>,
  keysBefore: ReadonlyArray<string>,
  next: ReadonlyArray<Token>,
  used: ReadonlySet<string>,
): Array<string> => {
  const keys = Array.from<string | undefined>({ length: next.length });
  const taken = new Set<number>();

  for (const [i, j] of common(before, next)) {
    keys[j] = at(keysBefore, i);
    taken.add(i);
  }

  next.forEach((token, j) => {
    if (keys[j] !== undefined) {
      return;
    }

    const distance = (i: number) => {
      const previous = at(before, i);

      return Math.abs(previous.line - token.line) * 1e4 + Math.abs(previous.col - token.col);
    };

    const nearest = before
      .flatMap((other, i) => (other.text === token.text && !taken.has(i) ? [i] : []))
      .toSorted((a, b) => distance(a) - distance(b))[0];

    if (nearest === undefined) {
      return;
    }
    keys[j] = at(keysBefore, nearest);
    taken.add(nearest);
  });

  const mine = new Set(keys.flatMap((key) => key ?? []));

  return next.map((token, j) => {
    const kept = keys[j];

    if (kept !== undefined) {
      return kept;
    }
    let n = 0;

    while (used.has(keyOf(token.text, n)) || mine.has(keyOf(token.text, n))) {
      n++;
    }
    mine.add(keyOf(token.text, n));

    return keyOf(token.text, n);
  });
};

const signature = (tokens: ReadonlyArray<Token>): string =>
  tokens.map(({ text }) => text).join("\n");

/** The default: one node per line that has any text, keyed `line-1`, `line-2`… by its 1-based number. */
export const lines: Split = (code) =>
  code.flatMap((line, index) =>
    textOf(line).trim() === ""
      ? []
      : [{ key: `line-${index + 1}`, line: index + 1, col: 0, pieces: line }],
  );

/** Sources morphed through, keyed together: tokens a diff of each source against the one before it matches keep one key, so they move. */
const across = (...sources: ReadonlyArray<string>): Split => {
  const known = new Map<string, ReadonlyArray<string>>();
  const used = new Set<string>();
  let before:
    | { readonly tokens: ReadonlyArray<Token>; readonly keys: ReadonlyArray<string> }
    | undefined;

  for (const source of sources) {
    const tokens = lex(sourceLines(source));
    const seen = known.get(signature(tokens));

    const keys =
      seen ?? (before ? carried(before.tokens, before.keys, tokens, used) : occurrences(tokens));

    keys.forEach((key) => used.add(key));
    known.set(signature(tokens), keys);
    before = { tokens, keys };
  }

  return (code) => {
    const tokens = lex(code.map(textOf));
    const keys = known.get(signature(tokens));

    if (keys === undefined) {
      throw new SceneError(
        "This code()'s source is not one of the sources given to codeTokens.across().",
        "Pass every source the morph goes through, in order: by: codeTokens.across(before, after).",
      );
    }

    return partsOf(code, tokens, keys);
  };
};

/**
 * One node per token (a word, a run of operator characters, or one other character), keyed by its text and
 * how many times that text came before it in the source (`let#0`, `let#1`…), so a morph moves tokens both sources share.
 * `codeTokens.across(a, b, …)` keys by a diff of the sources instead, so a rewrite that adds or drops a repeated token keeps the rest in place.
 */
export const codeTokens: Split & { readonly across: typeof across } = Object.assign(
  (code: Highlighted): ReadonlyArray<CodePart> => {
    const found = lex(code.map(textOf));

    return partsOf(code, found, occurrences(found));
  },
  { across },
);
