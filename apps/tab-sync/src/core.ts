/**
 * The score a Durable Object holds and the edits that change it. Measures are the user's tab text, one measure each,
 * cut by `measuresOf`: with the comment lines before it, so `#` comments live in the doc. Every function here is pure;
 * the server (`accept`) and each client (./client.ts) run the same `apply` and `transform`.
 */
import { parse, tuningPitches } from "@svjeez/tab";
import { Schema } from "effect";
import type { ServerMessage, Submit } from "./protocol.ts";

export const Doc = Schema.Struct({
  measures: Schema.Array(Schema.String),
  tuning: Schema.Array(Schema.String),
});
export type Doc = typeof Doc.Type;

/** Removes `count` measures at `from` and inserts `lines` there: an edit, an insert or a delete. */
export const ReplaceMeasures = Schema.TaggedStruct("ReplaceMeasures", {
  from: Schema.Int,
  count: Schema.Int,
  lines: Schema.Array(Schema.String),
});
export const SetTuning = Schema.TaggedStruct("SetTuning", { notes: Schema.Array(Schema.String) });
export const Op = Schema.Union([ReplaceMeasures, SetTuning]);
export type Op = typeof Op.Type;

export type Applied =
  | { readonly ok: true; readonly doc: Doc }
  | { readonly ok: false; readonly reason: string };

export const textOf = (doc: Doc): string => doc.measures.join("\n");

/**
 * Cuts tab text into measures, each the text from the end of the one before through its closing `|`, so the comment
 * and blank lines before a measure are part of it. A comment after a bar, on its line, stays with that measure;
 * comment lines after the last measure join it. `textOf` of the result is `text` but for this whitespace:
 * - spaces at the end of a line, and blank lines at the end of the text, are dropped;
 * - a measure that starts on the line of the one before moves to its own line;
 * - a last measure with no closing bar gets ` |`.
 * A bar that closes no beats, as in `||`, belongs to the measure before it. Nothing is checked: `parse` does that.
 */
export const measuresOf = (text: string): Array<string> => {
  // The text with its comments blanked out, so the bars and beats in it are at the same positions.
  const code = text.replaceAll(/(^|\s)#.*$/gm, (comment, lead: string) =>
    lead.padEnd(comment.length, " "),
  );
  const spans: Array<{ from: number; to: number }> = [];
  let start = 0;

  for (let bar = code.indexOf("|"); bar !== -1; bar = code.indexOf("|", bar + 1)) {
    const last = spans.at(-1);
    const empty = code.slice(start, bar).trim() === "";

    if (empty && last === undefined) {
      continue;
    }
    const newline = code.indexOf("\n", bar);
    const lineEnd = newline === -1 ? code.length : newline;
    // Through the end of the line when only a comment follows the bar there.
    const to = code.slice(bar + 1, lineEnd).trim() === "" ? lineEnd : bar + 1;

    if (empty && last !== undefined) {
      last.to = to;
    } else {
      spans.push({ from: start, to });
    }
    start = to === lineEnd ? lineEnd + 1 : to;
    while (to !== lineEnd && (code[start] === " " || code[start] === "\t")) {
      start++;
    }
    bar = to - 1;
  }
  const rest = code.slice(start).trim() !== "";
  const last = spans.at(-1);

  if (rest) {
    spans.push({ from: start, to: text.length });
  } else if (last !== undefined) {
    last.to = Math.max(last.to, text.length);
  }

  return spans.map(({ from, to }, index) => {
    // An unclosed last measure gets its bar after its last beat, before any comment.
    const beatsEnd = from + code.slice(from, to).trimEnd().length;
    const measure = (
      rest && index === spans.length - 1
        ? `${text.slice(from, beatsEnd)} |${text.slice(beatsEnd, to)}`
        : text.slice(from, to)
    )
      .split("\n")
      .map((line) => line.trimEnd())
      .join("\n");

    return index < spans.length - 1 ? measure : measure.trimEnd();
  });
};

/** Whether `text` is exactly one measure, as `measuresOf` cuts it. */
const oneMeasure = (text: string): boolean => {
  try {
    const cut = measuresOf(text);

    return cut.length === 1 && cut[0] === text && parse(text).measures.length === 1;
  } catch {
    return false;
  }
};

/**
 * Applies an op, or says why not: a range out of bounds, a line that is not one measure, a score or tuning that does
 * not read. The measures are cut again from the joined text, so a comment that trailed the last measure leads the one
 * now after it: the count of measures does not change.
 */
export const apply = (doc: Doc, op: Op): Applied => {
  const spliced: Doc =
    op._tag === "SetTuning"
      ? { measures: doc.measures, tuning: op.notes }
      : {
          measures: [
            ...doc.measures.slice(0, op.from),
            ...op.lines,
            ...doc.measures.slice(op.from + op.count),
          ],
          tuning: doc.tuning,
        };

  if (op._tag === "ReplaceMeasures") {
    if (op.from < 0 || op.count < 0 || op.from + op.count > doc.measures.length) {
      return {
        ok: false,
        reason: `measures ${op.from}..${op.from + op.count} are out of range (${doc.measures.length} measures)`,
      };
    }
    const bad = op.lines.findIndex((line) => !oneMeasure(line));

    if (bad !== -1) {
      return { ok: false, reason: `inserted line ${bad + 1} is not exactly one measure` };
    }
  }
  if (spliced.tuning.length === 0) {
    return { ok: false, reason: "tuning has no strings" };
  }
  const next: Doc = { measures: measuresOf(textOf(spliced)), tuning: spliced.tuning };

  if (next.measures.length !== spliced.measures.length) {
    return { ok: false, reason: "the measures do not read back one by one" };
  }
  try {
    tuningPitches(next.tuning);
    parse(textOf(next));
  } catch (error) {
    return {
      ok: false,
      reason: error instanceof Error ? error.message : "the score does not read",
    };
  }

  return { ok: true, doc: next };
};

/**
 * Rewrites `op`, made on a doc before `against` was applied, to apply after it. SetTuning on either side is
 * unchanged: the later one wins by being applied later. Two ReplaceMeasures, with op at [from, from+count) and against
 * at [af, af+ac) replaced by `against.lines`:
 * - against ends at or before op starts (af+ac <= from): op shifts by the length change. Two inserts at one index
 *   keep their arrival order: the later goes after.
 * - against starts at or after op ends (af >= from+count): unchanged.
 * - otherwise they overlap and the later op wins. A replace takes the union of its span and against's inserted
 *   lines: it starts at min(from, af) and ends where its own last measure, or against's last line if op ends inside
 *   against's range, now is. An insert inside against's range goes after against's lines.
 * An op left with nothing to remove or insert (a delete of what is already gone) is undefined: dropped.
 */
export const transform = (op: Op, against: Op): Op | undefined => {
  if (op._tag === "SetTuning" || against._tag === "SetTuning") {
    return op;
  }
  const delta = against.lines.length - against.count;
  const end = op.from + op.count;
  const againstEnd = against.from + against.count;

  if (againstEnd <= op.from) {
    return { ...op, from: op.from + delta };
  }
  if (against.from >= end) {
    return op;
  }
  if (op.count === 0) {
    return { ...op, from: against.from + against.lines.length };
  }
  const from = Math.min(op.from, against.from);
  const to = end >= againstEnd ? end + delta : against.from + against.lines.length;

  return to === from && op.lines.length === 0 ? undefined : { ...op, from, count: to - from };
};

/**
 * The ops that undo `op`, which turned `before` into `after`: the inserted measures back to the removed ones, or the
 * tuning back. When `apply` moved a comment across the op's edge, the difference of the two docs instead.
 */
export const invert = (before: Doc, op: Op, after: Doc): ReadonlyArray<Op> => {
  const inverse: Op =
    op._tag === "SetTuning"
      ? { _tag: "SetTuning", notes: before.tuning }
      : {
          _tag: "ReplaceMeasures",
          from: op.from,
          count: op.lines.length,
          lines: before.measures.slice(op.from, op.from + op.count),
        };
  const undone = apply(after, inverse);

  return undone.ok && JSON.stringify(undone.doc) === JSON.stringify(before)
    ? [inverse]
    : diffOps(after, before);
};

/** The smallest ops that turn `before` into `after`: one ReplaceMeasures, past their common first and last measures, and SetTuning if the tuning changed. */
export const diffOps = (before: Doc, after: Doc): ReadonlyArray<Op> => {
  const ops: Array<Op> = [];
  const shortest = Math.min(before.measures.length, after.measures.length);
  let head = 0;

  while (head < shortest && before.measures[head] === after.measures[head]) {
    head++;
  }
  let tail = 0;

  while (
    tail < shortest - head &&
    before.measures[before.measures.length - 1 - tail] ===
      after.measures[after.measures.length - 1 - tail]
  ) {
    tail++;
  }
  const count = before.measures.length - head - tail;
  const lines = after.measures.slice(head, after.measures.length - tail);

  if (count > 0 || lines.length > 0) {
    ops.push({ _tag: "ReplaceMeasures", from: head, count, lines });
  }
  if (before.tuning.join(" ") !== after.tuning.join(" ")) {
    ops.push({ _tag: "SetTuning", notes: after.tuning });
  }

  return ops;
};

/** One applied op in the server's log. */
export interface Entry {
  readonly seq: number;
  readonly id: string;
  readonly client: string;
  readonly op: Op;
}

/** What the server holds for a score: the doc, its sequence number and every op applied, in order. */
export interface ServerState {
  readonly doc: Doc;
  readonly seq: number;
  readonly log: ReadonlyArray<Entry>;
}

export interface Accepted {
  readonly server: ServerState;
  readonly reply: ServerMessage;
  /** Whether `reply` goes to every client or only the sender. */
  readonly broadcast: boolean;
}

/**
 * The server's answer to a Submit from `client`: the new state, the message `reply`, and whether it goes to every
 * client (an Applied that is new) or only the sender (a Rejected, or an Applied the sender already caused, which a
 * resent Submit gets back). The op is transformed against every logged op with a seq above `submit.base`.
 */
export const accept = (
  server: ServerState,
  client: string,
  submit: typeof Submit.Type,
): Accepted => {
  const seen = server.log.find((entry) => entry.id === submit.id);

  if (seen) {
    return {
      server,
      reply: { _tag: "Applied", seq: seen.seq, id: seen.id, client: seen.client, op: seen.op },
      broadcast: false,
    };
  }
  if (submit.base < 0 || submit.base > server.seq) {
    return {
      server,
      reply: {
        _tag: "Rejected",
        id: submit.id,
        reason: `base ${submit.base} is not a seq the server has`,
      },
      broadcast: false,
    };
  }
  let op: Op | undefined = submit.op;

  for (const entry of server.log) {
    if (op !== undefined && entry.seq > submit.base) {
      op = transform(op, entry.op);
    }
  }
  if (op === undefined) {
    return {
      server,
      reply: { _tag: "Rejected", id: submit.id, reason: "superseded by another edit" },
      broadcast: false,
    };
  }
  const applied = apply(server.doc, op);

  if (!applied.ok) {
    return {
      server,
      reply: { _tag: "Rejected", id: submit.id, reason: applied.reason },
      broadcast: false,
    };
  }
  const entry: Entry = { seq: server.seq + 1, id: submit.id, client, op };

  return {
    server: { doc: applied.doc, seq: entry.seq, log: [...server.log, entry] },
    reply: { _tag: "Applied", seq: entry.seq, id: entry.id, client, op },
    broadcast: true,
  };
};
