import { createServer } from "node:http";
import { basename, dirname, resolve } from "node:path";
import { NodeHttpServer } from "@effect/platform-node";
import {
  Console,
  Data,
  Deferred,
  Effect,
  Exit,
  Fiber,
  FileSystem,
  PubSub,
  Queue,
  Schema,
  Stream,
} from "effect";
import type { Scope } from "effect";
import { HttpServerRequest, HttpServerResponse } from "effect/http";
import type { HttpServer, HttpServerError } from "effect/http";
import { ChildProcess, ChildProcessSpawner } from "effect/process";
import { loopLength, seek } from "./page";
import { escapeText } from "./model/format";

export interface DevOptions {
  readonly file: string;
  /** The argv that runs the CLI, executable first: node or bun and the script, or a compiled svjeez on its own. */
  readonly command: ReadonlyArray<string>;
  readonly args?: ReadonlyArray<string>;
  readonly files?: ReadonlyArray<string>;
  readonly dirs?: ReadonlyArray<string>;
  readonly port?: number;
  readonly out?: string;
}

interface Build {
  readonly version: number;
  readonly error?: string;
}

const Source = Schema.Struct({
  file: Schema.String,
  line: Schema.Finite,
  column: Schema.optional(Schema.Finite),
});

const LaneReport = Schema.Struct({
  key: Schema.String,
  lane: Schema.String,
  backend: Schema.Literals(["css", "smil"]),
  spans: Schema.Array(Schema.Struct({ start: Schema.Finite, duration: Schema.Finite })),
  period: Schema.optional(Schema.Finite),
  source: Schema.optional(Source),
});

const Preview = Schema.Struct({
  svg: Schema.String,
  warnings: Schema.Array(Schema.String),
  lanes: Schema.Array(LaneReport),
  clock: Schema.optional(
    Schema.Struct({
      duration: Schema.Finite,
      loop: Schema.Boolean,
      stages: Schema.optional(
        Schema.Array(
          Schema.Struct({ name: Schema.String, start: Schema.Finite, end: Schema.Finite }),
        ),
      ),
    }),
  ),
});

type Preview = typeof Preview.Type;

/** Checks the shape without decoding, so /build passes on the svg command's JSON as it came. */
const isPreview = Schema.is(Preview);

/** Throws JSON.parse's own error for text that is not JSON, so the page shows it as the CLI printed it. */
const parsePreview = (output: string): Preview => {
  const next: unknown = JSON.parse(output);

  if (!isPreview(next)) {
    throw new Error("The SVG command returned an invalid preview.");
  }

  return next;
};

/** Why a rebuild failed, printed and shown on the page as it is. */
class BuildFailed extends Data.TaggedError("BuildFailed")<{ readonly message: string }> {}

const page = (title: string) => `<!doctype html>
<meta charset="utf-8">
<title>${escapeText(title)}</title>
<style>
  :root { color-scheme: light dark; font: 13px ui-monospace, Menlo, monospace }
  body { margin: 24px auto; width: min(96%, 76rem); display: grid; gap: 16px; background: Canvas; color: CanvasText }
  #stage { display: grid; justify-items: center }
  #stage > svg { max-width: 100%; height: auto }
  #controls { display: flex; gap: 12px; align-items: center }
  #scrub { flex: 1; min-width: 0 }
  #stages { display: flex; flex-wrap: wrap; gap: 4px; margin-block: 4px }
  .stage { font: inherit; font-size: 12px; padding: 1px 6px }
  #error, #findings { white-space: pre-wrap; overflow-wrap: anywhere }
  #error:empty, #warnings:empty { display: none }
  #warnings { padding-inline-start: 22px; margin: 0 }
  #error { color: #e5484d }
  #tracks { display: grid; gap: 5px; max-height: 19rem; overflow: auto; margin-block: 12px }
  .track { display: grid; grid-template-columns: minmax(10ch, 1fr) minmax(12ch, 3fr); gap: 6px; align-items: center }
  .label { text-overflow: ellipsis; overflow: hidden; white-space: nowrap }
  .spans { height: 1.25em; position: relative; background: color-mix(in srgb, CanvasText 10%, Canvas); border-radius: 3px }
  .span { position: absolute; padding: 0; border: 0; height: 100%; min-width: 4px; background: Highlight; border-radius: 3px }
  .finding { display: block; margin-block: 6px; text-align: start; font: inherit }
  button, summary { cursor: pointer }
  @media (max-width: 480px) { .track { grid-template-columns: minmax(9ch, 1fr) minmax(10ch, 2fr) } }
</style>
<div id="stage"></div>
<div id="controls"><button id="toggle">pause</button><input id="scrub" aria-label="Scene time" type="range" min="0" step="any" value="0"><span id="clock"></span></div>
<div id="stages" aria-label="Timeline stages"></div>
<pre id="error" role="alert"></pre>
<ul id="warnings" aria-label="Compiler warnings"></ul>
<details id="inspector">
  <summary>Timeline</summary>
  <div id="tracks"></div>
  <button id="check">Check layout</button>
  <div id="findings" aria-live="polite"></div>
</details>
<script>
  const seek = ${seek.toString()};
  const loopLength = ${loopLength.toString()};
  const byId = (id) => document.getElementById(id);
  const stage = byId("stage"), toggle = byId("toggle"), scrub = byId("scrub");
  const clock = byId("clock"), error = byId("error"), tracks = byId("tracks");
  const stagesBar = byId("stages");
  const warnings = byId("warnings"), check = byId("check"), findings = byId("findings");
  let duration = 1, rate = 1, time = 0, playing = true, loop = true, last = performance.now();
  let version = 0, request = 0, lanes = [];
  const root = () => stage.querySelector("svg");
  const show = () => { scrub.value = time; clock.textContent = time.toFixed(2) + "s / " + duration.toFixed(2) + "s"; };
  const frame = (now) => {
    if (playing) {
      const next = time + (now - last) * rate / 1000;
      time = loop ? next % duration : Math.min(duration, next);
      if (!loop && time === duration) pause();
      show();
    }
    last = now;
    requestAnimationFrame(frame);
  };
  const play = () => {
    if (!loop && time === duration) time = 0;
    playing = true; toggle.textContent = "pause";
    last = performance.now();
    const svg = root();
    if (!svg) return;
    seek(time, stage);
    for (const animation of svg.getAnimations({ subtree: true })) animation.play();
    svg.unpauseAnimations();
  };
  const pause = () => { playing = false; toggle.textContent = "play"; seek(time, stage); };
  const jump = (at) => { time = Math.min(at, duration); pause(); show(); };
  toggle.onclick = () => (playing ? pause() : play());
  scrub.oninput = () => jump(Number(scrub.value));
  const text = (tag, value, className = "") => {
    const node = document.createElement(tag);
    node.textContent = value;
    node.className = className;
    return node;
  };
  const fillTracks = () => {
    tracks.replaceChildren();
    if (!lanes.length) tracks.append(text("p", "No compiled tracks for this SVG."));
    for (const { key, lane, source: place, spans, period } of lanes) {
      const label = key + " · " + lane, source = place ? place.file + ":" + place.line : "";
      const line = text("div", "", "track"), name = text("span", label, "label");
      const windows = text("div", "", "spans");
      name.title = [label, source].filter(Boolean).join(" · ");
      const cycles = period ? Math.min(24, Math.ceil(duration / period)) : 1;
      for (let i = 0; i < cycles; i++) {
        for (const span of spans) {
          const at = span.start + i * (period ?? 0);
          if (at > duration) continue;
          const button = text("button", "", "span");
          button.title = [label, at.toFixed(3) + "s", source].filter(Boolean).join(" · ");
          button.setAttribute("aria-label", button.title);
          button.style.left = Math.min(99, at / duration * 100) + "%";
          button.style.width = Math.min(span.duration, duration - at) / duration * 100 + "%";
          button.onclick = () => jump(at);
          windows.append(button);
        }
      }
      line.append(name, windows);
      tracks.append(line);
    }
  };
  byId("inspector").ontoggle = () => {
    if (byId("inspector").open) fillTracks();
  };
  const load = async () => {
    const current = ++request;
    const data = await (await fetch("/build")).json();
    if (current !== request) return;
    version = data.version;
    check.disabled = false;
    findings.replaceChildren();
    error.textContent = data.error ?? "";
    if (data.error) { check.disabled = true; return; }
    stage.innerHTML = data.svg;
    duration = data.clock?.duration || loopLength(stage) || 1;
    loop = data.clock?.loop ?? true;
    rate = Number(root()?.getAttribute("data-playback-rate")) || 1;
    scrub.max = duration;
    time = loop ? time % duration : Math.min(time, duration);
    lanes = data.lanes;
    stagesBar.replaceChildren(...(data.clock?.stages ?? []).map((stage) => {
      const button = text("button", stage.name, "stage");
      button.title = stage.name + " · " + stage.start.toFixed(2) + "s to " + stage.end.toFixed(2) + "s";
      button.onclick = () => jump(stage.start);
      return button;
    }));
    warnings.replaceChildren(...data.warnings.map((warning) => text("li", warning)));
    if (byId("inspector").open) fillTracks();
    playing ? play() : pause();
    show();
  };
  check.onclick = async () => {
    const checked = version;
    check.disabled = true;
    findings.textContent = "Checking…";
    try {
      const { problems: found, error: message } = await (await fetch("/check?version=" + checked)).json();
      if (checked !== version) return;
      findings.replaceChildren();
      if (message || !found.length) {
        findings.textContent = message || "No problems.";
        return;
      }
      for (const { source, code, severity, message, fix, times } of found) {
        const place = source ? source.file + ":" + source.line : "";
        const button = text("button", [place, severity, code, message, fix].filter(Boolean).join(" · "), "finding");
        button.onclick = () => jump(times?.[0] ?? 0);
        findings.append(button);
      }
    } catch {
      if (checked === version) findings.textContent = "Could not check the scene.";
    } finally {
      if (checked === version) check.disabled = false;
    }
  };
  new EventSource("/events").onmessage = load;
  load();
  requestAnimationFrame(frame);
</script>`;

interface Ran {
  readonly output: string;
  readonly log: string;
  readonly code: number | null;
}

const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

/** Runs the CLI again with --json. A process that cannot start, or ends on a signal, gives no output and a null code. */
const run = Effect.fn("run")(function* (
  cli: ReadonlyArray<string>,
  command: string,
  file: string,
  args: ReadonlyArray<string>,
  extra: ReadonlyArray<string> = [],
) {
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const [executable = process.execPath, ...prefix] = cli;

  return yield* Effect.scoped(
    Effect.gen(function* () {
      const child = yield* spawner.spawn(
        ChildProcess.make(executable, [...prefix, command, file, "--json", ...extra, ...args], {
          stdin: "ignore",
          stdout: "pipe",
          stderr: "pipe",
        }),
      );
      const [output, log, code] = yield* Effect.all(
        [
          Stream.mkString(Stream.decodeText(child.stdout)),
          Stream.mkString(Stream.decodeText(child.stderr)),
          child.exitCode.pipe(
            Effect.map(Number),
            Effect.orElseSucceed(() => null),
          ),
        ],
        { concurrency: "unbounded" },
      );

      return { output, log: log.trim(), code } satisfies Ran;
    }),
  ).pipe(
    Effect.catch((error) => Effect.succeed<Ran>({ output: "", log: messageOf(error), code: null })),
  );
});

const IGNORED = /(^|[\\/])(node_modules|\.[^\\/]*)([\\/]|$)|\.svg$/;

const CHANGED = "The scene changed. Check the new build.";

const isBusy = (cause: unknown): boolean =>
  cause instanceof Error && "code" in cause && cause.code === "EADDRINUSE";

/**
 * Builds the scene, then serves the preview and rebuilds it on every change until the scope closes. Succeeds with
 * the preview's URL once it is listening.
 */
export const dev = Effect.fn("dev")(function* (options: DevOptions) {
  const fs = yield* FileSystem.FileSystem;
  const scope = yield* Effect.scope;
  const source = resolve(options.file);
  const out = options.out === undefined ? undefined : resolve(options.out);
  const args = options.args ?? [];
  const builds = yield* PubSub.unbounded<number>();
  let state: Build = { version: 0 };
  let preview: Preview = { svg: "", warnings: [], lanes: [] };
  let checking: { readonly version: string; readonly done: Deferred.Deferred<Ran> } | undefined;

  const attempt = Effect.gen(function* () {
    const built = yield* run(options.command, "svg", source, args);

    if (built.code !== 0) {
      return yield* new BuildFailed({ message: built.log || `exited with ${built.code}` });
    }
    const next = yield* Effect.try({
      try: () => parsePreview(built.output),
      catch: (error) => new BuildFailed({ message: messageOf(error) }),
    });

    if (out) {
      yield* fs
        .writeFileString(out, next.svg)
        .pipe(Effect.mapError((error) => new BuildFailed({ message: error.message })));
    }

    preview = next;
    yield* Console.log(`✓ ${basename(source)} (${(preview.svg.length / 1024).toFixed(1)} KB)`);
  });

  const once = attempt.pipe(
    Effect.as(undefined),
    Effect.catchTag("BuildFailed", ({ message }) =>
      Console.log(`✗ ${message}`).pipe(Effect.as(message)),
    ),
    Effect.flatMap((problem) => {
      state = { version: state.version + 1, ...(problem && { error: problem }) };

      return PubSub.publish(builds, state.version);
    }),
  );

  const watches = [
    ...new Set([dirname(source), ...(options.dirs ?? [])].map((dir) => resolve(dir))),
  ].map((dir) => ({ dir, recursive: true, keep: (name: string) => !IGNORED.test(name) }));

  for (const extra of options.files ?? []) {
    const path = resolve(extra);
    watches.push({ dir: dirname(path), recursive: false, keep: (name) => name === basename(path) });
  }

  // One slot: changes during a build queue a single build after it.
  const dirty = yield* Queue.sliding<void>(1);
  const watchers = yield* Effect.forEach(watches, (watch) =>
    Effect.map(Deferred.make<void>(), (ready) => ({ ...watch, ready })),
  );
  const watching = yield* Stream.mergeAll(
    watchers.map(({ dir, recursive, keep, ready }) =>
      fs
        .watch(dir, { recursive, onReady: () => Deferred.doneUnsafe(ready, Exit.void) })
        .pipe(Stream.filter((event) => keep(event.path))),
    ),
    { concurrency: "unbounded" },
  ).pipe(
    Stream.debounce("60 millis"),
    Stream.runForEach(() => Queue.offer(dirty, undefined)),
    Effect.forkScoped,
  );

  // Every watcher is in place before the first build, so no change is missed, and one that cannot start fails dev.
  yield* Effect.raceFirst(
    Effect.forEach(watchers, ({ ready }) => Deferred.await(ready)),
    Fiber.join(watching),
  );
  yield* once;
  yield* Queue.take(dirty).pipe(Effect.andThen(once), Effect.forever, Effect.forkScoped);

  const html = page(basename(source));
  const headers = { "cache-control": "no-store" };
  const json = (body: string) =>
    HttpServerResponse.text(body, { headers, contentType: "application/json" });

  /** One check per build: requests for the same version share it, and it runs on if they leave. */
  const check = Effect.fn("check")(function* (version: string) {
    const task =
      checking?.version === version ? checking : { version, done: yield* Deferred.make<Ran>() };

    if (task !== checking) {
      checking = task;
      yield* run(options.command, "check", source, args, ["--browser"]).pipe(
        Effect.flatMap((ran) => Deferred.succeed(task.done, ran)),
        Effect.ensuring(
          Effect.sync(() => {
            if (checking === task) {
              checking = undefined;
            }
          }),
        ),
        Effect.forkIn(scope),
      );
    }

    const { output, log } = yield* Deferred.await(task.done);
    const message =
      version !== String(state.version)
        ? CHANGED
        : !output
          ? log || "The check returned no report."
          : undefined;

    return json(message ? JSON.stringify({ error: message }) : output);
  });

  const app = Effect.gen(function* () {
    const request = yield* HttpServerRequest.HttpServerRequest;
    const url = new URL(request.url, "http://localhost");

    switch (url.pathname) {
      case "/":
        return HttpServerResponse.text(html, { headers, contentType: "text/html; charset=utf-8" });
      case "/state":
        return json(JSON.stringify(state));
      case "/svg":
        return HttpServerResponse.text(preview.svg, { headers, contentType: "image/svg+xml" });
      case "/build":
        return json(JSON.stringify({ ...preview, ...state }));
      case "/check": {
        const version = String(state.version);

        return version !== url.searchParams.get("version") || state.error
          ? json(JSON.stringify({ error: CHANGED }))
          : yield* check(version);
      }
      case "/events":
        return HttpServerResponse.stream(
          Stream.make(": connected\n\n").pipe(
            Stream.concat(
              Stream.fromPubSub(builds).pipe(Stream.map((version) => `data: ${version}\n\n`)),
            ),
            Stream.encodeText,
          ),
          { headers: { ...headers, connection: "keep-alive" }, contentType: "text/event-stream" },
        );
      default:
        return HttpServerResponse.empty({ status: 404 });
    }
  });

  const first = options.port ?? 5173;

  // A taken port tries the next one, up to 20 past the first; port 0 lets the system pick.
  const listen = (
    port: number,
  ): Effect.Effect<HttpServer.HttpServer["Service"], HttpServerError.ServeError, Scope.Scope> =>
    NodeHttpServer.make(() => createServer(), { port, disablePreemptiveShutdown: true }).pipe(
      Effect.catchIf(
        (error) => isBusy(error.cause) && port !== 0 && port < first + 20,
        () => listen(port + 1),
      ),
    );

  const server = yield* listen(first);
  yield* server.serve(app);

  const url = `http://localhost:${"port" in server.address ? server.address.port : first}`;
  yield* Console.log(`previewing ${source} at ${url}`);

  return url;
});
