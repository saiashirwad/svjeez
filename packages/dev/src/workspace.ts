import {
  Session,
  StorageError,
  asEdits,
  assign,
  candidatesFor,
  extract,
  importsOf,
  valuesOf,
  view,
  writeAll,
} from "@svjeez/live";
import type { Builder, Edit, Files, SignalValue, State } from "@svjeez/live";
import {
  Cause,
  Context,
  Duration,
  Effect,
  Exit,
  Fiber,
  FiberHandle,
  FileSystem,
  Layer,
  Path,
  Predicate,
  RcMap,
  Ref,
  Stream,
  SubscriptionRef,
} from "effect";
import { Refused, messageOf } from "./api.ts";
import type { Failure, Preview, Stale, StateView, Variant } from "./api.ts";
import { scenesIn } from "./scenes.ts";
import { controlsOf, previewView, shown, signalsOf, stateView, sweep } from "./views.ts";

/** Dependencies, build output and dot files need no rebuild. */
const IGNORED = /(?:^|\/)(?:node_modules|dist|package-dist|\.[^/]*)(?:\/|$)|\.svg$/;

/** A module a scene may import, so a change to one rebuilds it. */
const MODULE = /\.[cm]?[jt]sx?$/;

const STALE: Stale = { _tag: "Stale" };

export interface WorkspaceOptions {
  readonly root: string;
  readonly mode: "file" | "project";
  /** The scene to open first. */
  readonly file?: string;
}

/** One opened scene: its session, and how long its last build took. */
interface Opened {
  readonly file: string;
  readonly session: Context.Service.Shape<typeof Session>;
  readonly took: Ref.Ref<number>;
}

export interface WorkspaceShape {
  readonly state: Effect.Effect<StateView>;
  /** The state now, then again each time the open scene or the scene list changes. */
  readonly views: Stream.Stream<StateView>;
  /** The open scene's last picture. */
  readonly svg: Effect.Effect<string>;
  readonly open: (file: string) => Effect.Effect<StateView, Failure>;
  /** Builds a control at `value` without keeping it. A newer preview makes this one answer `Stale`. */
  readonly preview: (key: string, value: SignalValue) => Effect.Effect<Preview | Stale, Failure>;
  readonly commit: (key: string, value: SignalValue) => Effect.Effect<StateView, Failure>;
  /** Turns a literal into a constant named `name`: both edits are one entry in the history. */
  readonly extract: (key: string, name: string) => Effect.Effect<StateView, Failure>;
  /** The scene across a control's range. A newer sweep makes this one answer `Stale`. */
  readonly variants: (key: string) => Effect.Effect<ReadonlyArray<Variant> | Stale, Failure>;
  readonly undo: Effect.Effect<StateView, Failure>;
  readonly redo: Effect.Effect<StateView, Failure>;
  /** Files under the root changed on disk: rescan the scenes, and take in what the open scene reads. */
  readonly changed: (paths: ReadonlyArray<string>) => Effect.Effect<void>;
}

const refuse = (message: string) => Effect.fail(new Refused({ message }));

/** The edits that change a file, of `edits` made against `files`. */
const changing = (files: Files, edits: ReadonlyArray<Edit>) =>
  edits.filter((edit) => !(edit.op === "replaceFile" && edit.text === files[edit.file]));

/** The files a set of whole-file edits leaves, by path. */
const filesAfter = (files: Files, edits: ReadonlyArray<Edit>): Files => ({
  ...files,
  ...Object.fromEntries(
    edits.flatMap((edit) => (edit.op === "replaceFile" ? [[edit.file, edit.text]] : [])),
  ),
});

/** The control `key` of a scene, and the edits that set it to `value`. */
const editsFor = (now: State, key: string, value: SignalValue) =>
  Effect.gen(function* () {
    const signals = signalsOf(now);
    const { controls } = controlsOf(now);
    const control = Object.hasOwn(controls, key) ? controls[key] : undefined;

    if (!control) {
      return yield* refuse("The scene has no control " + key + " now. It may have been renamed.");
    }
    const updates = yield* Effect.try({
      try: () => assign(control, value, valuesOf(signals)),
      catch: (error) =>
        new Refused({
          message:
            key + ": its set threw: " + (error instanceof Error ? error.message : String(error)),
        }),
    });
    const edits = yield* asEdits(now.files, yield* writeAll(signals, updates));

    return { control, edits: changing(now.files, edits) };
  });

/** Waits for a fiber of a latest-wins handle: `Stale` when a newer one interrupted it. */
const latest = <A, E>(fiber: Fiber.Fiber<A, E>): Effect.Effect<A | Stale, E> =>
  Effect.flatMap(Fiber.await(fiber), (exit): Effect.Effect<A | Stale, E> =>
    Exit.isFailure(exit) && Cause.hasInterruptsOnly(exit.cause) ? Effect.succeed(STALE) : exit,
  );

/**
 * The scenes under the root and one live `Session` per scene opened, kept while the server runs so a scene opened
 * again has its history. Each session writes what it keeps to disk; a watcher hands back what changed there.
 */
const makeWorkspace = (options: WorkspaceOptions) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const { root, mode } = options;
    const services = Effect.provideService(FileSystem.FileSystem, fs);

    const scenes = yield* SubscriptionRef.make<ReadonlyArray<string>>(
      options.file === undefined ? [] : [path.relative(root, options.file)],
    );
    const current = yield* SubscriptionRef.make<Opened | undefined>(undefined);
    const previews = yield* FiberHandle.make();
    const sweeps = yield* FiberHandle.make();

    /** The local files a scene imports, one level, and what those re-export: `import { theme } from "../theme"` reads colors.ts. */
    const localFiles = (file: string, text: string): Effect.Effect<Files> =>
      Effect.gen(function* () {
        const found: Record<string, string> = {};

        const visit = (from: string, source: string, imports: boolean): Effect.Effect<void> =>
          Effect.gen(function* () {
            const listed = importsOf(source);

            for (const specifier of imports
              ? [...listed.imports, ...listed.reexports]
              : listed.reexports) {
              for (const candidate of candidatesFor(from, specifier)) {
                if (candidate === file || Object.hasOwn(found, candidate)) {
                  break;
                }

                const contents = yield* fs
                  .readFileString(candidate)
                  .pipe(Effect.orElseSucceed(() => undefined));

                if (contents === undefined) {
                  continue;
                }
                found[candidate] = contents;

                if (Object.keys(found).length < 64) {
                  yield* visit(candidate, contents, false);
                }
                break;
              }
            }
          });

        yield* visit(file, text, true);

        return found;
      });

    /** Runs a step that builds, and keeps how long it took for the page. */
    const timed = <A, E>(opened: Opened, effect: Effect.Effect<A, E>) =>
      Effect.timed(effect).pipe(
        Effect.tap(([took]) => Ref.set(opened.took, Duration.toMillis(took))),
        Effect.map(([, value]) => value),
      );

    /** Dev writes whole files, so every edit a session keeps is a file to write back. */
    const afterEdit = (next: State, change: { readonly edits: ReadonlyArray<Edit> }) =>
      Effect.forEach(
        change.edits,
        (edit) =>
          edit.op === "replaceFile"
            ? fs.writeFileString(edit.file, next.files[edit.file] ?? edit.text).pipe(
                Effect.mapError(
                  (error) =>
                    new StorageError({
                      reason: "Cannot write " + edit.file + ": " + error.message,
                    }),
                ),
              )
            : Effect.void,
        { discard: true },
      );

    const sessions = yield* RcMap.make({
      lookup: (file: string) =>
        Effect.gen(function* () {
          const text = yield* fs
            .readFileString(file)
            .pipe(
              Effect.mapError(
                (error) => new Refused({ message: "Cannot read " + file + ": " + error.message }),
              ),
            );
          const files = { ...(yield* localFiles(file, text)), [file]: text };
          const [took, context] = yield* Effect.timed(
            Layer.build(
              Session.layer({ files, entry: file, onBuildFailure: "keep", hooks: { afterEdit } }),
            ),
          );

          return {
            file,
            session: Context.get(context, Session),
            took: yield* Ref.make(Duration.toMillis(took)),
          } satisfies Opened;
        }),
      idleTimeToLive: Duration.infinity,
    });

    /**
     * Takes into a session what changed on disk: the files it holds whose text is not what it has (its own writes
     * are), and the files its scene now imports. A changed module it does not hold rebuilds it as it is.
     */
    const refresh = (opened: Opened, paths: ReadonlyArray<string>) =>
      Effect.gen(function* () {
        const { files } = yield* SubscriptionRef.get(opened.session.state);
        const changed: Record<string, string> = {};

        for (const file of paths.filter((each) => Object.hasOwn(files, each))) {
          const disk = yield* fs.readFileString(file).pipe(Effect.orElseSucceed(() => undefined));

          if (disk !== undefined && disk !== files[file]) {
            changed[file] = disk;
          }
        }

        if (
          Object.keys(changed).length === 0 &&
          !paths.some((each) => !Object.hasOwn(files, each) && MODULE.test(each))
        ) {
          return;
        }
        const imported = yield* localFiles(
          opened.file,
          changed[opened.file] ?? files[opened.file] ?? "",
        );
        const added = Object.fromEntries(
          Object.entries(imported).filter(([file]) => !Object.hasOwn(files, file)),
        );

        yield* timed(opened, opened.session.sync({ ...added, ...changed }));
      });

    const viewOf = (opened: Opened | undefined) =>
      Effect.gen(function* () {
        const scope = { root, mode, scenes: yield* SubscriptionRef.get(scenes) };

        return opened
          ? stateView(scope, {
              file: opened.file,
              state: yield* SubscriptionRef.get(opened.session.state),
              ms: yield* Ref.get(opened.took),
            })
          : stateView(scope);
      });

    const state = Effect.flatMap(SubscriptionRef.get(current), viewOf);

    const opened = SubscriptionRef.get(current).pipe(
      Effect.filterOrElse(Predicate.isNotUndefined, () => refuse("No scene is open. Pick one.")),
    );

    /** What the open scene reads as now, with the session that holds it. */
    const reading = Effect.gen(function* () {
      const open = yield* opened;
      const now = yield* SubscriptionRef.get(open.session.state);

      return { open, now, signals: signalsOf(now), controls: controlsOf(now).controls };
    });

    const rescan = Effect.gen(function* () {
      if (mode !== "project") {
        return;
      }
      const found = yield* scenesIn(root).pipe(
        services,
        Effect.provideService(Path.Path, path),
        Effect.orElseSucceed((): ReadonlyArray<string> => []),
      );
      const before = yield* SubscriptionRef.get(scenes);

      if (found.join("\n") !== before.join("\n")) {
        yield* SubscriptionRef.set(scenes, found);
      }
    });

    const open = (file: string) =>
      Effect.gen(function* () {
        const target = path.resolve(root, file);

        if (
          mode === "project" &&
          !(yield* SubscriptionRef.get(scenes)).includes(path.relative(root, target))
        ) {
          return yield* refuse(file + " is not one of the scenes under " + root + ".");
        }
        const scene = yield* RcMap.get(sessions, target).pipe(Effect.scoped);
        const { files } = yield* SubscriptionRef.get(scene.session.state);

        yield* refresh(scene, Object.keys(files));
        yield* SubscriptionRef.set(current, scene);

        return yield* state;
      });

    const changed = (paths: ReadonlyArray<string>) =>
      Effect.gen(function* () {
        yield* rescan;
        const open = yield* SubscriptionRef.get(current);

        if (open) {
          yield* refresh(open, paths);
        }
      });

    yield* rescan;

    if (options.file !== undefined) {
      yield* open(options.file);
    }

    const pending = new Set<string>();

    yield* fs.watch(root, { recursive: true }).pipe(
      Stream.map((event) => path.resolve(root, event.path)),
      Stream.filter((file) => !IGNORED.test(path.relative(root, file))),
      Stream.tap((file) => Effect.sync(() => pending.add(file))),
      Stream.debounce(Duration.millis(80)),
      Stream.runForEach(() => {
        const paths = [...pending];

        pending.clear();

        return changed(paths);
      }),
      Effect.catch((error) => Effect.logWarning("Stopped watching " + root + ": " + error.message)),
      Effect.forkScoped,
    );

    const workspace: WorkspaceShape = {
      state,
      views: Stream.merge(
        SubscriptionRef.changes(current).pipe(
          Stream.switchMap((open) => (open ? open.session.changes : Stream.make(undefined))),
        ),
        SubscriptionRef.changes(scenes),
      ).pipe(Stream.mapEffect(() => state)),
      svg: Effect.map(state, (now) => now.svg ?? ""),
      open,
      preview: (key, value) =>
        Effect.gen(function* () {
          const { open, now } = yield* reading;
          const { edits } = yield* editsFor(now, key, value);

          yield* FiberHandle.clear(sweeps);
          const answer = yield* latest(
            yield* Effect.timed(open.session.preview(edits)).pipe(FiberHandle.run(previews)),
          );

          if ("_tag" in answer) {
            return answer;
          }
          const [took, made] = answer;

          return previewView(
            made.rendered,
            filesAfter(now.files, edits),
            open.file,
            made.signals,
            Duration.toMillis(took),
          );
        }),
      commit: (key, value) =>
        Effect.gen(function* () {
          const { open, now, signals } = yield* reading;
          const { control, edits } = yield* editsFor(now, key, value);

          if (edits.length > 0) {
            const was = view(key, control, signals, valuesOf(signals)).value;

            yield* timed(
              open,
              open.session.apply(edits, {
                label: (control.label || key) + ": " + shown(was) + " → " + shown(value),
              }),
            );
          }

          return yield* state;
        }),
      extract: (key, name) =>
        Effect.gen(function* () {
          const { open, now, signals } = yield* reading;
          const signal = Object.hasOwn(signals, key) ? signals[key] : undefined;

          if (!signal) {
            return yield* refuse("The scene has no literal " + key + " now.");
          }
          const edits = yield* asEdits(now.files, yield* extract(now.files, signal, name));

          yield* timed(
            open,
            open.session.apply(edits, { label: "extract " + name + " from " + signal.label }),
          );

          return yield* state;
        }),
      variants: (key) =>
        Effect.gen(function* () {
          const { open, now, signals, controls } = yield* reading;
          const control = Object.hasOwn(controls, key) ? controls[key] : undefined;

          if (!control) {
            return yield* refuse(
              "The scene has no control " + key + " now. It may have been renamed.",
            );
          }
          const values = sweep(view(key, control, signals, valuesOf(signals)), signals);
          const each = (value: SignalValue) =>
            editsFor(now, key, value).pipe(
              Effect.flatMap(({ edits }) => open.session.preview(edits)),
              Effect.map((made): Variant => ({ value, svg: made.rendered.svg })),
              Effect.catch((error) => Effect.succeed<Variant>({ value, error: messageOf(error) })),
            );

          return yield* latest(yield* Effect.forEach(values, each).pipe(FiberHandle.run(sweeps)));
        }),
      undo: Effect.flatMap(opened, (open) => Effect.andThen(timed(open, open.session.undo), state)),
      redo: Effect.flatMap(opened, (open) => Effect.andThen(timed(open, open.session.redo), state)),
      changed,
    };

    return workspace;
  });

/** The workspace a dev server serves. */
export class Workspace extends Context.Service<Workspace, WorkspaceShape>()(
  "@svjeez/dev/Workspace",
) {
  static layer = (
    options: WorkspaceOptions,
  ): Layer.Layer<Workspace, Failure, Builder | FileSystem.FileSystem | Path.Path> =>
    Layer.effect(Workspace, makeWorkspace(options));
}
