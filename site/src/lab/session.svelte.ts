import { Builder, Session, asEdits, browserRunner, write } from "@svjeez/live";
import type { SignalValue, State } from "@svjeez/live";
import { Effect, Fiber, Layer, ManagedRuntime, Stream, SubscriptionRef } from "effect";
import { onMount } from "svelte";
import { seek } from "svjeez/page";

/** Keep the editable source, controls and playback on the same compiled revision. */
export function openScene(file: string, text: string, first: { svg?: string; duration: number }) {
  let state = $state.raw<State>();
  let picture = $state<HTMLDivElement>();
  let time = $state(0);
  let paused = $state(false);
  let draft = $state(text);
  let pending: ReturnType<typeof setTimeout> | undefined;
  let failure = $state<string>();
  const build = $derived(state?.build);
  const rendered = $derived(build?._tag === "Built" ? build.rendered : build?.lastGood);
  const duration = $derived(rendered?.clock?.duration ?? first.duration);
  const changes = new Map<string, SignalValue>();
  let writing = false;

  const runtime = ManagedRuntime.make(
    Session.layer({ files: { [file]: text }, entry: file, onBuildFailure: "keep" }).pipe(
      Layer.provide(Builder.compiled()),
      Layer.provide(browserRunner()),
    ),
  );

  function report(error: unknown) {
    failure = String(error);
  }

  // Each edit uses offsets from the last completed revision. Coalesce rapid drags per control.
  async function applyChanges() {
    if (writing) {
      return;
    }
    writing = true;
    try {
      const session = await runtime.runPromise(Effect.service(Session));
      for (const [key, value] of changes) {
        changes.delete(key);
        const current = await runtime.runPromise(SubscriptionRef.get(session.state));
        const signal = current.source._tag === "Parsed" && current.source.signals[key];
        if (!signal || JSON.stringify(signal.value) === JSON.stringify(value)) {
          continue;
        }
        const splices = await runtime.runPromise(write(signal, value));
        const edits = await runtime.runPromise(asEdits(current.files, splices));
        await runtime.runPromise(session.apply(edits, { label: `set ${key}` }));
      }
    } finally {
      writing = false;
    }
  }

  function sync() {
    if (!pending) {
      return;
    }
    clearTimeout(pending);
    pending = undefined;
    const source = draft;
    runtime
      .runPromise(Effect.flatMap(Session, (session) => session.sync({ [file]: source })))
      .catch(report);
  }

  onMount(() => {
    const fiber = runtime.runFork(
      Effect.gen(function* () {
        const session = yield* Session;
        yield* Stream.runForEach(session.changes, (next) =>
          Effect.sync(() => {
            state = next;
            failure = undefined;
            if (!pending) {
              draft = next.files[file] ?? draft;
            }
          }),
        );
      }),
    );

    let last = performance.now();
    const tick = (now: number) => {
      if (!paused && duration > 0) {
        time = (time + (now - last) / 1000) % duration;
      }
      last = now;
      frame = requestAnimationFrame(tick);
    };
    let frame = requestAnimationFrame(tick);
    return () => {
      clearTimeout(pending);
      cancelAnimationFrame(frame);
      runtime
        .runPromise(Fiber.interrupt(fiber))
        .then(() => runtime.dispose())
        .catch(report);
    };
  });

  $effect(() => {
    void rendered;
    if (picture) {
      seek(time, picture);
    }
  });

  return {
    get source() {
      return state?.source;
    },
    get svg() {
      return rendered?.svg ?? first.svg ?? "";
    },
    get error() {
      return failure ?? (build?._tag === "Failed" ? build.error.message : undefined);
    },
    get duration() {
      return duration;
    },
    get time() {
      return time;
    },
    set time(value: number) {
      time = value;
    },
    get paused() {
      return paused;
    },
    set paused(value: boolean) {
      paused = value;
    },
    get picture() {
      return picture;
    },
    set picture(value: HTMLDivElement | undefined) {
      picture = value;
    },
    get draft() {
      return draft;
    },
    edit(value: string) {
      draft = value;
      clearTimeout(pending);
      pending = setTimeout(sync, 300);
    },
    sync,
    history(redo: boolean) {
      runtime
        .runPromise(
          Effect.gen(function* () {
            const session = yield* Session;
            if (redo) {
              yield* session.redo;
            } else {
              yield* session.undo;
            }
          }),
        )
        .catch(report);
    },
    set(key: string, value: SignalValue) {
      sync();
      changes.set(key, value);
      applyChanges().catch(report);
    },
  };
}
