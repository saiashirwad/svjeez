import { Context, Effect, Layer, Match, Result, Semaphore, SubscriptionRef } from "effect";
import type { Stream } from "effect";

import { Builder } from "./builder.ts";
import { describe } from "./describe.ts";
import { edit } from "./edit.ts";
import { Denied, NothingToRedo, NothingToUndo, RenderError, StaleSource } from "./schema.ts";
import type { CompileError, EditError, ParseError, Rejected, StorageError } from "./schema.ts";
import type { Hooks } from "./hooks.ts";
import { NO_PARAMS } from "./param-schema.ts";
import type { Program, Rendered } from "./program.ts";
import { checkEdits } from "./props-check.ts";
import { discover } from "./signals.ts";
import type { Signals } from "./schema.ts";
import { parse } from "./source.ts";
import { hash } from "./text.ts";
import type { Description, Parsed } from "./types.ts";
import type { Edit, Files, JsonObject } from "./schema.ts";

/** What the files read as: indexed by id, described for a form, and their signals; or why they do not parse. */
export type Source =
  | {
      readonly _tag: "Parsed";
      readonly parsed: Parsed;
      readonly describe: Description;
      readonly signals: Signals;
    }
  | { readonly _tag: "Unparsed"; readonly error: ParseError };

/** What the files build to: the program and its picture at default params; or why not, with the last picture that built. */
export type Build =
  | { readonly _tag: "Built"; readonly program: Program; readonly rendered: Rendered }
  | {
      readonly _tag: "Failed";
      readonly error: CompileError | RenderError | ParseError;
      readonly lastGood?: Rendered;
    };

/** One kept batch: the files it changed, as they were before and after it. */
export interface Entry {
  readonly label: string;
  readonly edits: ReadonlyArray<Edit>;
  readonly before: Files;
  readonly after: Files;
}

export interface History {
  readonly entries: ReadonlyArray<Entry>;
  /** How many entries are applied; the ones after it are there to redo. */
  readonly at: number;
}

/** Everything a host reads after a change lands: the files, what they read as, what they build to, and the history. */
export interface State {
  readonly files: Files;
  /** 0 for the files a session opened with, plus one for every change kept. */
  readonly revision: number;
  /** The most recent request ids applied, oldest first, at most 1024. */
  readonly requestIds: ReadonlyArray<string>;
  readonly source: Source;
  readonly build: Build;
  readonly history: History;
}

/** Ceilings that keep a hostile or runaway client in check. A call over one fails with `Denied`, or `RenderError` for `maxSvgBytes`. */
export interface Limits {
  /** Total UTF-8 bytes of all files. */
  readonly maxSourceBytes?: number;
  readonly maxFiles?: number;
  /** Elements with an id. */
  readonly maxNodes?: number;
  readonly maxTreeDepth?: number;
  readonly maxSvgBytes?: number;
  /** Edit batches a session keeps before it refuses more. */
  readonly maxRevisions?: number;
  /** Edits in one call to `apply`. Each one reparses the source, so this bounds the work a call can ask for. */
  readonly maxBatchEdits?: number;
}

export interface ApplyOptions {
  /** What the history calls the batch. Defaults to its edits' ops. */
  readonly label?: string;
  /** A batch with a `requestId` already applied returns the state it made, so a client can retry safely. */
  readonly requestId?: string;
  /** The hashes of the files the edits were planned against, as `parsed.hashes` has them; a mismatch fails with `StaleSource`. */
  readonly hashes?: Readonly<Record<string, string>>;
}

export interface SessionOptions {
  readonly files: Files;
  /** The file the scene renders from: a key of `files`. */
  readonly entry: string;
  readonly limits?: Limits;
  /**
   * What a change whose files do not build does: `"reject"` fails it and keeps the old state, `"keep"` keeps it with
   * `build` Failed. A session opened on files that do not build fails to open under `"reject"`.
   */
  readonly onBuildFailure?: "reject" | "keep";
  /** From a saved `State`, to resume where it left off. */
  readonly revision?: number;
  readonly requestIds?: ReadonlyArray<string>;
}

/** A build of edits the session did not keep: what it draws, and the signals of the files it drew. */
export interface Preview {
  readonly rendered: Rendered;
  readonly signals: Signals;
}

/** Draws what a build made, with `params`; a build that failed fails with why. */
export const renderBuild = (
  build: Build,
  params?: JsonObject,
): Effect.Effect<Rendered, RenderError | CompileError | ParseError> =>
  Match.value(build).pipe(
    Match.tagsExhaustive({
      Built: ({ program }) => program.render(params),
      Failed: ({ error }) => Effect.fail(error),
    }),
  );

const bytes = (text: string): number => new TextEncoder().encode(text).length;

const denyAbove = (
  what: string,
  count: number,
  max: number | undefined,
): Effect.Effect<void, Denied> =>
  max !== undefined && count > max
    ? Effect.fail(new Denied({ reason: `${what}: ${count} is over the limit of ${max}.` }))
    : Effect.void;

/** An upper bound on how many bytes an edit adds to the source, from the edit alone. */
const growth = (e: Edit, parsed: Parsed): number => {
  switch (e.op) {
    case "set":
    case "insert":
    case "replaceFile":
      return bytes(JSON.stringify(e));
    case "rename":
      return bytes(e.to) * (1 + parsed.refs.length);
    case "unset":
    case "remove":
    case "move":
      return 0;
  }
};

/** The hash a file has in `files`, or `""` when it is not there. */
const hashIn = (files: Files, file: string): string =>
  Object.hasOwn(files, file) ? hash(files[file] ?? "") : "";

/** The last picture a build drew. */
const lastGoodOf = (build: Build): Rendered | undefined =>
  build._tag === "Built" ? build.rendered : build.lastGood;

/** What a description and a props check read when nothing built: no schemas, no params. */
const UNBUILT: Pick<Program, "components" | "params"> = { components: {}, params: NO_PARAMS };

/** Files that differ between `before` and `after`, by name. */
const changed = (before: Files, after: Files): ReadonlyArray<string> =>
  Object.keys(after).filter((file) => before[file] !== after[file]);

const pick = (files: Files, names: ReadonlyArray<string>): Files =>
  Object.fromEntries(
    names.flatMap((name) => (Object.hasOwn(files, name) ? [[name, files[name] ?? ""]] : [])),
  );

/** Edits that write `files` back whole. */
const restoring = (files: Files): ReadonlyArray<Edit> =>
  Object.entries(files).map(([file, text]) => ({ op: "replaceFile", file, text }));

/** Under `"reject"`, a change that does not build fails with why. */
const refuse = (build: Build, mode: SessionOptions["onBuildFailure"]) =>
  build._tag === "Failed" && mode === "reject" ? Effect.fail(build.error) : Effect.void;

/** What the state's files parse to; edits need it. */
const parsedOf = (state: State): Effect.Effect<Parsed, ParseError> =>
  Match.value(state.source).pipe(
    Match.tagsExhaustive({
      Parsed: ({ parsed }) => Effect.succeed(parsed),
      Unparsed: ({ error }) => Effect.fail(error),
    }),
  );

type ApplyError =
  | EditError
  | Denied
  | Rejected
  | StorageError
  | CompileError
  | RenderError
  | ParseError;

/**
 * One scene under edit. It holds the current `State`, applies edit batches one at a time through the host's hooks,
 * keeps a history to undo and redo them, takes in files changed outside it, and previews edits without keeping them.
 * Builds go to the `Builder` in the environment.
 */
export class Session extends Context.Service<
  Session,
  {
    readonly state: SubscriptionRef.SubscriptionRef<State>;
    /** The current state, then each state a kept change makes. */
    readonly changes: Stream.Stream<State>;
    readonly apply: (
      edits: ReadonlyArray<Edit>,
      opts?: ApplyOptions,
    ) => Effect.Effect<State, ApplyError>;
    /** Writes back the files the last applied batch changed, unless one has changed since. */
    readonly undo: Effect.Effect<State, ApplyError | NothingToUndo>;
    readonly redo: Effect.Effect<State, ApplyError | NothingToRedo>;
    /** Builds and draws `edits` without keeping them. It does not wait for, or hold up, an `apply`. */
    readonly preview: (
      edits: ReadonlyArray<Edit>,
    ) => Effect.Effect<Preview, EditError | ParseError | CompileError | RenderError>;
    /**
     * Files that changed outside the session, on disk: replaces them and rebuilds. A failure to parse or build lands in
     * the state, not the result. No history entry, no hooks.
     */
    readonly sync: (files: Files) => Effect.Effect<State>;
    readonly render: (
      params?: JsonObject,
    ) => Effect.Effect<Rendered, RenderError | CompileError | ParseError>;
  }
>()("@svjeez/live/Session") {
  static layer = <R = never>(
    options: SessionOptions & { readonly hooks?: Hooks<R> },
  ): Layer.Layer<Session, ParseError | CompileError | RenderError | Denied, Builder | R> =>
    Layer.effect(Session, makeSession(options));
}

const makeSession = <R>({
  hooks = {},
  onBuildFailure = "reject",
  ...options
}: SessionOptions & { readonly hooks?: Hooks<R> }) =>
  Effect.gen(function* () {
    const builder = yield* Builder;
    const context = yield* Effect.context<R>();
    const { limits = {}, entry } = options;
    const lock = yield* Semaphore.make(1);

    const withHooks = <A, E>(effect: Effect.Effect<A, E, R>) =>
      effect.pipe(Effect.provideContext(context));

    /** Checks `files` and what they parse to against the limits. */
    const within = Effect.fn("Session.within")(function* (files: Files, parsed: Parsed) {
      const names = Object.keys(files);

      yield* denyAbove("files", names.length, limits.maxFiles);
      yield* denyAbove(
        "source bytes",
        names.reduce((sum, name) => sum + bytes(files[name] ?? ""), 0),
        limits.maxSourceBytes,
      );
      yield* denyAbove("nodes", parsed.order.length, limits.maxNodes);
      yield* denyAbove("tree depth", parsed.maxDepth, limits.maxTreeDepth);
    });

    /** The program for `files`, its renders held to `maxSvgBytes`, and its picture at default params. */
    const built = Effect.fn("Session.built")(function* (files: Files) {
      const compiled = yield* builder.build(files, entry);

      const program: Program = {
        ...compiled,
        render: (params) =>
          Effect.filterOrFail(
            compiled.render(params),
            (rendered) =>
              limits.maxSvgBytes === undefined || bytes(rendered.svg) <= limits.maxSvgBytes,
            (rendered) =>
              new RenderError({
                message: `The SVG is ${bytes(rendered.svg)} bytes, over the limit of ${limits.maxSvgBytes}.`,
              }),
          ),
      };

      return { program, rendered: yield* program.render() };
    });

    /** What `files` read as and build to. A failure is recorded, with the last picture `previous` drew. */
    const settle = Effect.fn("Session.settle")(function* (
      files: Files,
      read: Result.Result<Parsed, ParseError>,
      previous: Build | undefined,
    ) {
      const lastGood = previous && lastGoodOf(previous);

      const failed = (error: CompileError | RenderError | ParseError): Build => ({
        _tag: "Failed",
        error,
        ...(lastGood && { lastGood }),
      });

      if (Result.isFailure(read)) {
        return {
          source: { _tag: "Unparsed", error: read.failure } satisfies Source,
          build: failed(read.failure),
        };
      }

      const build: Build = yield* built(files).pipe(
        Effect.map((made): Build => ({ _tag: "Built", ...made })),
        Effect.catch((error) => Effect.succeed(failed(error))),
      );

      const source: Source = {
        _tag: "Parsed",
        parsed: read.success,
        describe: describe(read.success, build._tag === "Built" ? build.program : UNBUILT),
        signals: discover(files, entry),
      };

      return { source, build };
    });

    const opened = yield* Effect.gen(function* () {
      const read = yield* Effect.result(parse(options.files));

      if (Result.isSuccess(read)) {
        yield* within(options.files, read.success);
      } else if (onBuildFailure === "reject") {
        return yield* read.failure;
      }
      const settled = yield* settle(options.files, read, undefined);

      yield* refuse(settled.build, onBuildFailure);

      return {
        files: options.files,
        revision: options.revision ?? 0,
        requestIds: options.requestIds ?? [],
        history: { entries: [], at: 0 },
        ...settled,
      } satisfies State;
    });

    const ref = yield* SubscriptionRef.make<State>(opened);

    /**
     * Applies `edits` to the current state and keeps the result, through the hooks. `history` says where the batch
     * goes in the history: a new entry, or a step back or forward.
     */
    const attempt = Effect.fn("Session.attempt")(function* (
      edits: ReadonlyArray<Edit>,
      opts: Omit<ApplyOptions, "label">,
      history: (current: History, entry: Entry) => History,
      label: string | undefined,
    ) {
      const current = yield* SubscriptionRef.get(ref);

      for (const [file, expected] of Object.entries(opts.hashes ?? {})) {
        const actual = hashIn(current.files, file);

        if (actual !== expected) {
          return yield* new StaleSource({ file, expected, actual });
        }
      }

      yield* denyAbove("revisions", current.revision + 1, limits.maxRevisions);
      yield* denyAbove("edits in a batch", edits.length, limits.maxBatchEdits);

      const parsed = yield* parsedOf(current);

      const rewritten = yield* Effect.forEach(edits, (e) =>
        hooks.beforeEdit ? withHooks(hooks.beforeEdit(e, current)) : Effect.succeed(e),
      );

      if (limits.maxSourceBytes !== undefined) {
        const size = Object.values(current.files).reduce((sum, text) => sum + bytes(text), 0);

        yield* denyAbove(
          "source bytes after the edits",
          rewritten.reduce((sum, e) => sum + growth(e, parsed), size),
          limits.maxSourceBytes,
        );
      }

      const change = yield* edit(parsed, rewritten);

      yield* within(change.files, change.parsed);
      yield* checkEdits(
        change.parsed,
        current.build._tag === "Built" ? current.build.program : UNBUILT,
        rewritten,
      );

      const settled = yield* settle(change.files, Result.succeed(change.parsed), current.build);

      yield* refuse(settled.build, onBuildFailure);

      const names = changed(current.files, change.files);

      const next: State = {
        files: change.files,
        revision: current.revision + 1,
        requestIds:
          opts.requestId === undefined
            ? current.requestIds
            : [...current.requestIds, opts.requestId].slice(-1024),
        ...settled,
        history: history(current.history, {
          label: label ?? rewritten.map((e) => e.op).join(", "),
          edits: rewritten,
          before: pick(current.files, names),
          after: pick(change.files, names),
        }),
      };

      if (hooks.validate) {
        yield* withHooks(hooks.validate(next));
      }

      yield* Effect.uninterruptible(
        Effect.gen(function* () {
          if (hooks.afterEdit) {
            yield* withHooks(
              hooks.afterEdit(next, {
                diff: change.diff,
                edits: rewritten,
                ...(opts.requestId !== undefined && { requestId: opts.requestId }),
              }),
            );
          }
          yield* SubscriptionRef.set(ref, next);
        }),
      );

      return next;
    });

    /** Steps through the history: writes back one side of an entry, if the files are still as the other side left them. */
    const step = <E>(by: -1 | 1, nothing: () => E) =>
      lock.withPermit(
        Effect.gen(function* () {
          const { history } = yield* SubscriptionRef.get(ref);
          const entry = history.entries[by === -1 ? history.at - 1 : history.at];

          if (!entry) {
            return yield* Effect.failSync(nothing);
          }
          const [from, to] = by === -1 ? [entry.after, entry.before] : [entry.before, entry.after];

          return yield* attempt(
            restoring(to),
            {
              hashes: Object.fromEntries(
                Object.keys(entry.after).map((file) => [file, hashIn(from, file)]),
              ),
            },
            (now) => ({ ...now, at: now.at + by }),
            entry.label,
          );
        }),
      );

    return Session.of({
      state: ref,
      changes: SubscriptionRef.changes(ref),
      apply: (edits, { label, ...opts } = {}) =>
        lock.withPermit(
          Effect.filterOrElse(
            SubscriptionRef.get(ref),
            (current) =>
              opts.requestId !== undefined && current.requestIds.includes(opts.requestId),
            () =>
              attempt(
                edits,
                opts,
                (history, entry) => {
                  const entries = [...history.entries.slice(0, history.at), entry];

                  return { entries, at: entries.length };
                },
                label,
              ),
          ),
        ),
      undo: step(-1, () => new NothingToUndo()),
      redo: step(1, () => new NothingToRedo()),
      preview: Effect.fn("Session.preview")(function* (edits) {
        const current = yield* SubscriptionRef.get(ref);
        const { files } = yield* edit(yield* parsedOf(current), edits);
        const { rendered } = yield* built(files);

        return { rendered, signals: discover(files, entry) };
      }),
      sync: (files) =>
        lock.withPermit(
          Effect.gen(function* () {
            const current = yield* SubscriptionRef.get(ref);
            const merged = { ...current.files, ...files };
            const read = yield* Effect.result(parse(merged));

            const next: State = {
              ...current,
              files: merged,
              revision: current.revision + 1,
              ...(yield* settle(merged, read, current.build)),
            };

            yield* SubscriptionRef.set(ref, next);

            return next;
          }),
        ),
      render: (params) =>
        Effect.flatMap(SubscriptionRef.get(ref), ({ build }) => renderBuild(build, params)),
    });
  });
