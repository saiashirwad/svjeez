# `@svjeez/live`

Headless, Effect v4 toolkit for building visual editors, MCP servers, or CLIs that parse scene source by `id`, apply minimal-diff literal edits, and compile/render in a pluggable runner. (For tool builders, not scene authors.)

## Setup

```sh
npm install @svjeez/live svjeez effect
```

- Single entry `@svjeez/live`; every operation returns an `Effect` (`effect ^4.1`) with tagged errors (`Data.TaggedError`).
- Provide a `Builder` layer: `Builder.compiled(compileOptions?)` compiles the files and runs them in a `Runner` layer:
  - `BunRunner` / `bunRunner(libs)`: in-process `node:vm` (trusted code: tests, CLIs).
  - `BrowserRunner` / `browserRunner(libs)`: in-realm `new Function` (trusted worker/browser; pass library namespaces explicitly).
  - `WorkerLoaderRunner(options)`: Cloudflare Worker Loader isolate with no network (untrusted code).

## Mental model

- **Source is the model:** Pass a `Files` map (`{ "scene.ts": source }`) of plain `.ts`/`.js` modules.
- **Addressable by a literal `id`:** `parse(files)` uses Lezer without executing code. An element is a factory call whose first argument is an object literal with a literal `id`, as `shape({ id: "bg", ... })` (scoped as `file#binding/id` inside `component()`). Rendered SVGs include `data-svz-id` by default (`ids: false` strips it); `locate(parsed, svgId)` and `elementAt(parsed, file, offset)` map between preview clicks and source ranges.
- **Minimal-diff literal edits:** Props are the entries of that object literal: `{ editable: true, value, schema, range }` (literals) or `{ editable: false, reason: "param" | "expression" | "spread" }` (an entry before a `...spread` is read-only). `edit(parsed, edits, currentFiles?)` rewrites only the changed spans and returns `{ files, diff }`. Ops: `set`/`unset` (a property of the props object), `insert`/`remove`/`move` (an item of the call's children array, which `insert` adds when missing), `rename`, `replaceFile`.
- **Compile allowlist & guards:** `compile(files, { entry, modules?, maxLoopIterations?, ids? })` allows `svjeez`, `svjeez/params`, drawing add-ons (`@svjeez/charts|code|diagrams|fonts|geo|icons|math|mermaid`), and relative files in `Files` (blocks `node:*`, `process`, `globalThis`, `__proto__`, and infra packages `@svjeez/live|bin|vite|astro|video|og|dom`), plus loop-iteration guards. Returns `Program { render(params?), components, params, controls? }`; a render is `{ svg, warnings, lanes, clock? }`.
- **Sessions, hooks, limits, composite edits:**
  - `Session.layer({ files, entry, limits?, hooks?, onBuildFailure?, revision?, requestIds? })` serializes batches via a semaphore, deduplicates by `requestId`, checks `hashes` (`StaleSource`), and exposes `state` (`SubscriptionRef`), `changes` (`Stream`), `apply(edits, { label?, hashes?, requestId? })`, `undo`, `redo`, `preview(edits)`, `sync(files)`, and `render()`.
  - `State` is `{ files, revision, requestIds, source, build, history }`: `source` is `Parsed { parsed, describe, signals }` or `Unparsed { error }`; `build` is `Built { program, rendered }` or `Failed { error, lastGood? }`.
  - Every change builds and renders at default params. `onBuildFailure: "reject"` (default) fails a batch that does not build; `"keep"` keeps it with `build` Failed and the last good picture. `sync` (files changed on disk) never fails: errors land in `state`.
  - `undo`/`redo` write a history entry's files back, failing with `StaleSource` when a file changed since (e.g. by `sync`), or `NothingToUndo`/`NothingToRedo`. `afterEdit` runs for apply, undo and redo, not sync.
  - `defineEdit({ name, input, expand })` validates and expands a composite edit into primitive `Edit[]` for `session.apply()`.

## API map

| Category | Exports |
|---|---|
| Parse & edit | `parse(files)`, `edit(parsed, edits, current?)`, `locate`, `elementAt`, `elementOf`, `definitionOf`, `describe(parsed, program)`, `defineEdit` |
| Compile & run | `compile(files, opts)`, `defaultAllowlist`, `Session` (`Session.layer`), `renderBuild`, `Builder` (`Builder.compiled`), `Runner`, `BunRunner`, `bunRunner`, `BrowserRunner`, `browserRunner`, `WorkerLoaderRunner` |
| Tagged errors | `ParseError`, `CompileError`, `RenderError`, `UnknownId`, `NotEditable`, `InvalidValue`, `DuplicateId`, `StaleSource`, `Denied`, `Rejected`, `StorageError`, `NothingToUndo`, `NothingToRedo` |

## Verified snippet

```ts
import { Builder, BunRunner, Session, edit, parse } from "@svjeez/live";
import { Effect, Layer } from "effect";

const SOURCE = `import { ease, group, rect, scene, shape, span, track } from "svjeez";
export default scene({ size: [200, 100], duration: 2, title: "Live", loop: false }, () =>
  group({ id: "all" }, [
    shape({
      id: "box",
      geometry: rect(40, 30),
      fill: "#D1242F",
      at: [10, 10],
      motion: { rotate: track(0).to(10, span(0, 1), { curve: ease.inOut }) },
    }),
  ]),
);`;

// 1. Pure parse + minimal-diff edit (no code executed)
const parsed = await Effect.runPromise(parse({ "scene.ts": SOURCE }));
const change = await Effect.runPromise(edit(parsed, [{ op: "set", target: "box", prop: "fill", value: "#0A6CFF" }]));
console.log(change.diff);

// 2. Session built with BunRunner
const program = Effect.gen(function* () {
  const session = yield* Session;
  yield* session.apply([{ op: "set", target: "box", prop: "at", value: [30, 20] }]);
  const { svg, warnings } = yield* session.render();
  return { bytes: svg.length, warnings: warnings.length };
});

const out = await Effect.runPromise(
  program.pipe(Effect.provide(Session.layer({ files: { "scene.ts": SOURCE }, entry: "scene.ts" }).pipe(Layer.provide(Builder.compiled()), Layer.provide(BunRunner)))),
);
console.log(out);
```

## Gotchas

- `UnknownId` → Add a literal `id: "..."` to the target call's props object (inside a `component()`, address as `file#binding/id`).
- `NotEditable { reason: "expression" }` → Only literal props are editable with `set` (a shorthand `{ fill }` is an expression); rewrite expressions with `replaceFile`.
- `InvalidValue` on `remove`/`move` → Only an element written as an item of a list (a children array or call argument) can be taken out; one in `cond && shape(...)` or an arrow's body cannot.
- `StaleSource` → Re-read `state.source.parsed.hashes` and pass the current hashes to `apply()`.
- A scene that renders at default params but not at the params a host draws with → Add a `validate` hook that calls `renderBuild(state.build, params)`.
- `"node:fs" is not available to scenes` → Pass `Builder.compiled({ modules })` to widen the allowlist, or provide libraries via `browserRunner({ name: mod })`.
- `data-svz-id` attributes appear in exported SVG → Pass `Builder.compiled({ ids: false })` for clean final output.
- Treating `BunRunner` / `BrowserRunner` as a security sandbox → Both run trusted code in-realm; use `WorkerLoaderRunner` or an isolated Worker for untrusted input.
