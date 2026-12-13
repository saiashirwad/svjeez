import { Builder, Session, browserRunner } from "@svjeez/live";
import { Effect, Layer, ManagedRuntime } from "effect";
import { SCENE_FILE } from "./source";

const describe = (error: {
  readonly message: string;
  readonly file?: string;
  readonly line?: number;
  readonly col?: number;
}) => `${error.message}${error.file ? ` (${error.file}:${error.line}:${error.col})` : ""}`;

const start = async (source: string) => {
  const runtime = ManagedRuntime.make(
    Session.layer({
      files: { [SCENE_FILE]: source },
      entry: SCENE_FILE,
      onBuildFailure: "keep",
    }).pipe(Layer.provide(Builder.compiled()), Layer.provide(browserRunner())),
  );

  return { runtime, session: await runtime.runPromise(Effect.service(Session)) };
};

let live: Awaited<ReturnType<typeof start>> | undefined;

const ensure = async (source: string) => (live ??= await start(source));

self.onmessage = async ({ data }: MessageEvent<{ id: number; source: string }>) => {
  const t0 = performance.now();

  try {
    const { runtime: run, session: live } = await ensure(data.source);
    const state = await run.runPromise(live.sync({ [SCENE_FILE]: data.source }));
    const build = state.build;

    if (build._tag === "Built") {
      self.postMessage({
        id: data.id,
        ok: true,
        svg: build.rendered.svg,
        ms: Math.round(performance.now() - t0),
      });
    } else {
      self.postMessage({
        id: data.id,
        ok: false,
        error: describe(build.error),
        ms: Math.round(performance.now() - t0),
      });
    }
  } catch (error) {
    self.postMessage({
      id: data.id,
      ok: false,
      error: error instanceof Error ? error.message : String(error),
      ms: Math.round(performance.now() - t0),
    });
  }
};
