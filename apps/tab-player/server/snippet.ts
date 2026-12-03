import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { format, parse, tuningPitches } from "@svjeez/tab";
import type { Score } from "@svjeez/tab";
import { Option, Schema } from "effect";

/** Beats `from` to `to`, counted across the score from 0, both included. */
const BeatRange = Schema.Struct({ from: Schema.Int, to: Schema.Int });

// The whole module is what a snippet sees as `tab`.
const tab = await import("@svjeez/tab");

/** What a snippet sees, besides `tab`. */
export interface SnippetInput {
  readonly score: Score;
  /** The tuning's names, highest string first. */
  readonly tuning: ReadonlyArray<string>;
  readonly range: typeof BeatRange.Type | null;
}

/** What a snippet returned: a Score, tab text, a JSON value, or nothing; and what it logged, one entry per call. */
export interface Ran {
  readonly score?: Score;
  readonly text?: string;
  readonly value?: Schema.Json;
  readonly logs: ReadonlyArray<string>;
}

/** A snippet that threw. `message` has the error and where in the snippet it came from. */
export class SnippetError extends Error {
  readonly logs: ReadonlyArray<string>;

  constructor(message: string, logs: ReadonlyArray<string>) {
    super(message);
    this.logs = logs;
  }
}

const TIMEOUT_MS = 10_000;

const Position = Schema.Struct({ position: Schema.Struct({ line: Schema.Finite }) });
/** What a snippet may return, as far as this module cares. Anything else is turned into JSON or its text. */
type Returned = Schema.Json | Score | undefined;

const Snippet = Schema.Struct({
  default: Schema.declare(
    (u): u is (...args: ReadonlyArray<unknown>) => Promise<Returned> => typeof u === "function",
  ),
});
const HasMeasures = Schema.Struct({ measures: Schema.Array(Schema.Unknown) });
const JsonText = Schema.fromJsonString(Schema.Json);

const isScore = (value: unknown): value is Score => Schema.is(HasMeasures)(value);

/** The error and the snippet's own lines from its stack; the snippet starts on line 2 of the file it runs from. */
const describe = (error: unknown, file: string) => {
  if (!(error instanceof Error)) {
    return String(error);
  }
  const line = Option.map(Schema.decodeUnknownOption(Position)(error), (p) => p.position.line);
  const frames = (error.stack ?? "").split("\n").flatMap((frame) => {
    const at = frame.includes(file) ? /:(\d+):\d+\)?$/.exec(frame)?.[1] : undefined;

    return at === undefined ? [] : [`  at snippet line ${Number(at) - 1}`];
  });
  const where = Option.match(line, {
    onNone: () => [],
    onSome: (n) => [`  at snippet line ${n - 1}`],
  });

  return [`${error.name}: ${error.message}`, ...where, ...frames].join("\n");
};

/** A returned value JSON can't hold, such as a function, becomes its text. */
const plain = (_: string, v: unknown) =>
  typeof v === "function" || typeof v === "bigint" ? String(v) : v;

/**
 * Runs `code`, the body of an async function, in this process with `score`, `tab`, `tuning`, `open`, `range` and a
 * `console` in scope. The `console` is a logger that collects what the snippet logs. It runs from a file under the
 * temp directory, so errors carry line numbers.
 */
export const runSnippet = async (code: string, input: SnippetInput): Promise<Ran> => {
  const dir = await mkdtemp(join(tmpdir(), "tab-run-"));
  const file = join(dir, "snippet.ts");
  const logs: Array<string> = [];
  const log = (...args: ReadonlyArray<unknown>) =>
    logs.push(
      args.map((a) => (typeof a === "string" ? a : (JSON.stringify(a) ?? String(a)))).join(" "),
    );
  const logger = { log, info: log, warn: log, error: log, debug: log };

  try {
    await writeFile(
      file,
      `export default async (score, tab, tuning, open, range, console) => {\n${code}\n}\n`,
    );
    const loaded: unknown = await import(file);
    const result = await Schema.decodeUnknownSync(Snippet)(loaded).default(
      input.score,
      tab,
      input.tuning,
      tuningPitches(input.tuning),
      input.range,
      logger,
    );

    if (result === undefined) {
      return { logs };
    }
    if (isScore(result)) {
      return { score: result, logs };
    }

    return typeof result === "string"
      ? { text: result, logs }
      : {
          value: Schema.decodeSync(JsonText)(JSON.stringify(result, plain) ?? "null"),
          logs,
        };
  } catch (error) {
    throw new SnippetError(describe(error, file), logs);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
};

/**
 * A snippet's answer, as it crosses out of the subprocess: `text` when it returned a Score (as tab text) or tab text,
 * `value` for anything else. A Score goes as text because beats of one tuplet share their `tuplet` object, and JSON
 * would split them.
 */
export const Answer = Schema.Struct({
  text: Schema.optionalKey(Schema.String),
  value: Schema.optionalKey(Schema.Json),
  logs: Schema.Array(Schema.String),
});

/** The score as the page has it, as tab text, with the tuning and range a snippet sees. */
export const IsolatedInput = Schema.Struct({
  text: Schema.String,
  tuning: Schema.Array(Schema.String),
  range: Schema.NullOr(BeatRange),
});

/** What worker.ts reads: a snippet and its input. */
export const Request = Schema.Struct({ code: Schema.String, ...IsolatedInput.fields });

/** What worker.ts prints: an answer, or why the snippet failed. */
export const Reply = Schema.Union([
  Schema.Struct({ error: Schema.String, logs: Schema.Array(Schema.String) }),
  Answer,
]);

/** Runs a snippet as worker.ts does: on the parsed text, answering in text. */
export const answerSnippet = async (
  code: string,
  input: typeof IsolatedInput.Type,
): Promise<typeof Answer.Type> => {
  const { score, ...ran } = await runSnippet(code, { ...input, score: parse(input.text) });

  return score === undefined ? ran : { ...ran, text: format(score) };
};

/** Runs a snippet in a Bun subprocess (see worker.ts) and gives up after ten seconds. */
export const runSnippetIsolated = async (
  code: string,
  input: typeof IsolatedInput.Type,
): Promise<typeof Answer.Type> => {
  const child = Bun.spawn(
    ["bun", "--conditions", "@svjeez/source", join(import.meta.dir, "worker.ts")],
    {
      cwd: join(import.meta.dir, ".."),
      stdin: new Blob([JSON.stringify({ code, ...input })]),
      stdout: "pipe",
      stderr: "pipe",
      timeout: TIMEOUT_MS,
    },
  );
  const [out, err] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);

  if (child.signalCode !== null) {
    throw new SnippetError(
      `The snippet ran for more than ${TIMEOUT_MS / 1000} seconds and was stopped.`,
      [],
    );
  }
  const line = out.trim().split("\n").at(-1) ?? "";
  const reply = Schema.decodeOption(Schema.fromJsonString(Reply))(line);

  if (Option.isNone(reply)) {
    throw new SnippetError(`The snippet process failed.\n${err || out}`.trim(), []);
  }
  if ("error" in reply.value) {
    throw new SnippetError(reply.value.error, reply.value.logs);
  }

  return reply.value;
};
