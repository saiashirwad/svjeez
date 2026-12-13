import { syntax } from "@svjeez/live";
import type { Signal, Signals } from "@svjeez/live";

/** The file the lab edits, as the worker's session and the code window both name it. */
export const SCENE_FILE = "meadow.ts";

interface TokenPiece {
  readonly from: number;
  readonly to: number;
  readonly text: string;
  readonly signal: Signal;
  readonly site: number;
}

export interface NumPiece extends TokenPiece {
  readonly kind: "num";
}

export interface ColorPiece extends TokenPiece {
  readonly kind: "color";
}

export interface EasePiece extends TokenPiece {
  readonly kind: "ease";
}

/** One stretch of a source line: plain or toned text, or a literal a token turns. */
export type Piece =
  | { readonly kind: "text"; readonly from: number; readonly text: string; readonly tone?: string }
  | NumPiece
  | ColorPiece
  | EasePiece;

export interface Line {
  readonly n: number;
  readonly pieces: ReadonlyArray<Piece>;
}

/** A node call with an `id`: where it stands, the lines its props span, and the track steps written inside it. */
export interface Scanned {
  /** The id as written: `"sun"`, or the template text for a generated one. */
  readonly key: string;
  /** The literal id, when the call writes one. */
  readonly id?: string;
  /** The literal head of a template id such as `` `flower-${i}` ``, when it writes one. */
  readonly prefix?: string;
  readonly lines: ReadonlyArray<number>;
  readonly steps: ReadonlyArray<{ readonly line: number; readonly at: number }>;
}

const KEYWORDS = new Set([
  "import",
  "export",
  "const",
  "let",
  "var",
  "default",
  "from",
  "type",
  "typeof",
  "as",
  "new",
  "return",
]);

const PUNCT = new Set(["(", ")", ",", ".", ";", ":", "{", "}", "[", "]", "=", "=>", "<", ">"]);

interface Tone {
  readonly from: number;
  readonly to: number;
  readonly tone: string;
}

/** Syntax tones for the code window, read off the same tree the signals were discovered in. */
const tonesOf = (text: string): ReadonlyArray<Tone> => {
  const spans: Array<Tone> = [];

  syntax(text)
    .cursor()
    .iterate((ref) => {
      const { node, name } = ref;

      if (node.firstChild) {
        return undefined;
      }
      let tone: string | undefined;

      if (KEYWORDS.has(name)) {
        tone = "keyword";
      } else if (name === "String" || name === "TemplateString") {
        tone = "string";
      } else if (name === "Number") {
        tone = "number";
      } else if (name === "LineComment" || name === "BlockComment") {
        tone = "comment";
      } else if (name === "PropertyDefinition") {
        tone = "attr";
      } else if (name === "TypeName") {
        tone = "tag";
      } else if (name === "PropertyName") {
        tone = "fn";
      } else if (name === "VariableName") {
        const parent = node.parent;
        const callee = parent?.name === "CallExpression" && parent.firstChild === node;

        if (callee) {
          tone = "fn";
        }
      } else if (PUNCT.has(name) || name === "ArithOp" || name === "Equals" || name === "Arrow") {
        tone = "punct";
      }

      if (tone) {
        spans.push({ from: ref.from, to: ref.to, tone });
      }

      return undefined;
    });

  return spans;
};

const lineStartsOf = (text: string): ReadonlyArray<number> => [
  0,
  ...Array.from(text.matchAll(/\n/g), (m) => m.index + 1),
];

const lineAt = (starts: ReadonlyArray<number>, offset: number): number => {
  let lo = 0;
  let hi = starts.length - 1;

  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);

    if ((starts[mid] ?? 0) <= offset) {
      lo = mid;
    } else {
      hi = mid - 1;
    }
  }

  return lo + 1;
};

const rank = (origin: Signal["origin"]): number =>
  origin === "param" ? 0 : origin === "chain" ? 1 : origin === "span" ? 2 : 3;

/** The editable literal at each site: a declared param first, then a track step, then a span, then any other signal. */
const sitesOf = (signals: Signals): Map<string, NumPiece | ColorPiece | EasePiece> => {
  const best = new Map<string, { rank: number; piece: NumPiece | ColorPiece | EasePiece }>();

  for (const signal of Object.values(signals)) {
    const kind =
      signal.kind === "color"
        ? "color"
        : signal.kind === "ease"
          ? "ease"
          : signal.kind === "number" || signal.kind === "span" || signal.kind === "vec"
            ? "num"
            : undefined;

    if (!kind) {
      continue;
    }
    signal.sites.forEach((site, index) => {
      const key = `${site.from}:${site.to}`;
      const held = best.get(key);

      if (!held || rank(signal.origin) < held.rank) {
        const base = { from: site.from, to: site.to, text: site.text, signal, site: index };

        best.set(key, {
          rank: rank(signal.origin),
          piece:
            kind === "num"
              ? { kind, ...base }
              : kind === "color"
                ? { kind, ...base }
                : { kind, ...base },
        });
      }
    });
  }

  return new Map([...best.values()].map(({ piece }) => [`${piece.from}:${piece.to}`, piece]));
};

/** The shown source as numbered lines of toned text and turnable literals. */
export const linesOf = (text: string, signals: Signals): ReadonlyArray<Line> => {
  const tones = tonesOf(text);
  const tokens = [...sitesOf(signals).values()].sort((a, b) => a.from - b.from);
  const starts = lineStartsOf(text);

  const fill = (pieces: Array<Piece>, from: number, to: number) => {
    let at = from;

    for (const tone of tones) {
      if (tone.from >= to) {
        break;
      }
      if (tone.to <= at) {
        continue;
      }
      const begin = Math.max(tone.from, at);
      const end = Math.min(tone.to, to);

      if (begin > at) {
        pieces.push({ kind: "text", from: at, text: text.slice(at, begin) });
      }
      pieces.push({ kind: "text", from: begin, text: text.slice(begin, end), tone: tone.tone });
      at = end;
    }

    if (at < to) {
      pieces.push({ kind: "text", from: at, text: text.slice(at, to) });
    }
  };

  return starts.map((start, i) => {
    const end = i + 1 < starts.length ? (starts[i + 1] ?? text.length) - 1 : text.length;
    const pieces: Array<Piece> = [];
    let at = start;

    for (const token of tokens) {
      if (token.from >= end) {
        break;
      }
      if (token.from < at || token.to > end) {
        continue;
      }
      fill(pieces, at, token.from);
      pieces.push(token);
      at = token.to;
    }

    fill(pieces, at, end);

    return { n: i + 1, pieces };
  });
};

/** The argument after the callee's `(`, when the call opens with one the walk can name. */
const firstArgOf = (
  text: string,
  call: ReturnType<typeof syntax>["topNode"],
): typeof call | undefined => {
  const args = call.getChild("ArgList");

  if (!args) {
    return undefined;
  }
  for (let at = args.firstChild; at; at = at.nextSibling) {
    if (at.name === "(" || at.name === "," || at.name === ")" || at.name.endsWith("Comment")) {
      continue;
    }

    return at;
  }

  return undefined;
};

/** Whether a rendered id is the one this call writes: its literal id, or its template head. */
export const matchesId = (scanned: Scanned, runtimeId: string): boolean =>
  scanned.id === runtimeId ||
  (scanned.prefix !== undefined && runtimeId.startsWith(scanned.prefix));

/** The scanned call that rendered as `runtimeId`, innermost template or literal match first. */
export const scannedFor = (
  scanned: ReadonlyArray<Scanned>,
  runtimeId: string,
): Scanned | undefined =>
  scanned.find((entry) => entry.id === runtimeId) ??
  scanned.find((entry) => entry.prefix !== undefined && runtimeId.startsWith(entry.prefix));

/**
 * Every node call written with an `id`, literal or template, with the lines its props
 * object spans and the `.to`/`.set` steps written inside it (a step nested in a deeper
 * id'd call belongs to that call). The source is read, never run.
 */
export const scanElements = (text: string): ReadonlyArray<Scanned> => {
  const starts = lineStartsOf(text);
  const calls: Array<{ from: number; to: number; node: ReturnType<typeof syntax>["topNode"] }> = [];
  const steps: Array<{ from: number; line: number }> = [];

  syntax(text)
    .cursor()
    .iterate((ref) => {
      if (ref.name !== "CallExpression") {
        return undefined;
      }
      const { node } = ref;
      calls.push({ from: ref.from, to: ref.to, node });
      const member = node.firstChild;

      if (member?.name === "MemberExpression") {
        const method = member.getChild("PropertyName");
        const name = method ? text.slice(method.from, method.to) : "";

        // The step's line is its method's: the call itself starts back at the chain's first link.
        if ((name === "to" || name === "set") && method) {
          steps.push({ from: method.from, line: lineAt(starts, method.from) });
        }
      }

      return undefined;
    });

  interface Held {
    key: string;
    id?: string;
    prefix?: string;
    lines: ReadonlyArray<number>;
    steps: Array<{ line: number; at: number }>;
    from: number;
    to: number;
  }

  const found: Array<Held> = [];

  for (const call of calls) {
    const props = firstArgOf(text, call.node);

    if (props?.name !== "ObjectExpression") {
      continue;
    }
    let read: Held | undefined;

    for (const property of props.getChildren("Property")) {
      const key = property.firstChild;
      const value = property.lastChild;

      if (!key || !value || value === key || text.slice(key.from, key.to) !== "id") {
        continue;
      }
      const written = text.slice(value.from, value.to);
      const first = lineAt(starts, call.from);
      const last = lineAt(starts, props.to - 1);
      const lines = Array.from({ length: last - first + 1 }, (_, i) => first + i);

      if (value.name === "String") {
        read = {
          key: written.slice(1, -1),
          id: written.slice(1, -1),
          lines,
          steps: [],
          from: call.from,
          to: call.to,
        };
      } else if (value.name === "TemplateString") {
        read = {
          key: written,
          prefix: written.slice(1).split("${")[0] ?? "",
          lines,
          steps: [],
          from: call.from,
          to: call.to,
        };
      }
    }

    if (read) {
      found.push(read);
    }
  }

  for (const step of steps) {
    const owner = found
      .filter((entry) => step.from >= entry.from && step.from < entry.to)
      .sort((a, b) => a.to - a.from - (b.to - b.from))[0];

    owner?.steps.push({ line: step.line, at: step.from });
  }

  for (const entry of found) {
    entry.steps.sort((a, b) => a.at - b.at);
  }

  return found.map(({ from: _from, to: _to, ...entry }) => entry);
};
