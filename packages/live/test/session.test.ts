import { describe, expect, test } from "bun:test";
import { Deferred, Effect, Fiber, Layer, Stream, SubscriptionRef } from "effect";
import type { StandardSchemaV1 } from "svjeez";
import {
  Builder,
  BunRunner,
  Denied,
  CompileError,
  InvalidValue,
  NothingToRedo,
  NothingToUndo,
  ParseError,
  Rejected,
  RenderError,
  Session,
  StaleSource,
  StorageError,
  UnknownId,
  defineEdit,
} from "../src/index.ts";
import type {
  ApplyOptions,
  Edit,
  Hooks,
  Limits,
  RawInput,
  SessionOptions,
  State,
} from "../src/index.ts";
import { issueText } from "../src/props-check.ts";

const SOURCE = `import { group, rect, scene, shape } from "svjeez";

// Kept as written.
export default scene({ size: [200, 100], duration: 1, title: "T" }, () =>
  group({ id: "all" }, [
    shape({ id: "box", geometry: rect(40, 30), fill: "#ff0000" }),
    shape({ id: "dot", geometry: rect(4, 4), fill: "#0000ff" }),
  ]),
);
`;

const builder = Builder.compiled().pipe(Layer.provide(BunRunner));

/** The state's source, which every test here expects to parse. */
const sourceAt = (state: State) => {
  if (state.source._tag !== "Parsed") {
    throw new Error(`The source does not parse: ${state.source.error.message}`);
  }

  return state.source;
};

/** The state's program, which every test here expects to build. */
const programOf = (state: State) => {
  if (state.build._tag !== "Built") {
    throw new Error(`The scene does not build: ${state.build.error.message}`);
  }

  return state.build.program;
};

const recolor = (id: string, fill: string): Edit => ({
  op: "set",
  target: id,
  prop: "fill",
  value: fill,
});

interface Setup {
  readonly limits?: Limits;
  readonly hooks?: Hooks;
  readonly onBuildFailure?: SessionOptions["onBuildFailure"];
}

const layer = ({ limits, hooks, onBuildFailure }: Setup = {}) =>
  Session.layer({
    files: { "scene.ts": SOURCE },
    entry: "scene.ts",
    ...(limits && { limits }),
    ...(hooks && { hooks }),
    ...(onBuildFailure && { onBuildFailure }),
  }).pipe(Layer.provide(builder));

const run = <A, E>(effect: Effect.Effect<A, E, Session>, setup?: Setup) =>
  Effect.runPromise(effect.pipe(Effect.provide(layer(setup))));

const failure = <A, E>(effect: Effect.Effect<A, E, Session>, setup?: Setup) =>
  Effect.runPromise(Effect.flip(effect.pipe(Effect.provide(layer(setup)))));

const applying = (edits: ReadonlyArray<Edit>, opts?: ApplyOptions) =>
  Session.use((session) => session.apply(edits, opts));

const current = Session.use((session) => SubscriptionRef.get(session.state));

const sourceOf = (state: State) => state.files["scene.ts"];

interface Recolor {
  readonly color: string;
}

const isRecolor = (value: unknown): value is Recolor =>
  typeof value === "object" &&
  value !== null &&
  "color" in value &&
  typeof value.color === "string";

const broken = (validate: StandardSchemaV1<Recolor>["~standard"]["validate"]) =>
  defineEdit({
    name: "broken",
    input: { "~standard": { version: 1, vendor: "test", validate } },
    expand: () => Effect.succeed([]),
  });

const insert = (label: string): Edit => ({
  op: "insert",
  parent: "all",
  at: 1,
  element: { component: "noteCard", id: "two", props: { label } },
});

const set = (target: string, prop: string, value: number): Edit => ({
  op: "set",
  target,
  prop,
  value,
});

const nest = (depth: number) =>
  `import { group, scene, shape } from "svjeez";

export default scene({ size: [10, 10], duration: 1, title: "T" }, () =>
  group({ id: "all" }, [
    ${"group([".repeat(depth)}shape({ id: "box" })${"])".repeat(depth)},
  ]),
);
`;

const open = (source: string) =>
  Effect.runPromise(
    Effect.flip(
      Session.use((session) => SubscriptionRef.get(session.state)).pipe(
        Effect.provide(
          Session.layer({
            files: { "scene.ts": source },
            entry: "scene.ts",
            limits: { maxTreeDepth: 4 },
          }).pipe(Layer.provide(builder)),
        ),
      ),
    ),
  );

describe("Session", () => {
  test("opens at revision 0, described and compiled", async () => {
    const state = await run(current);

    expect(state.revision).toBe(0);
    expect(sourceAt(state).describe.root).toBe("all");
    expect(sourceAt(state).describe.nodes["box"]?.props["fill"]).toMatchObject({
      value: "#ff0000",
    });
  });

  test("a set edit rewrites only the literal", async () => {
    const state = await run(applying([recolor("box", "#00ff00")]));

    expect(state.revision).toBe(1);
    expect(sourceOf(state)).toBe(SOURCE.replace('"#ff0000"', '"#00ff00"'));
    expect(sourceAt(state).describe.nodes["box"]?.props["fill"]).toMatchObject({
      value: "#00ff00",
    });
  });

  test("render draws the current source", async () => {
    const { svg } = await run(
      Effect.gen(function* () {
        const session = yield* Session;

        yield* session.apply([recolor("box", "#00ff00")]);

        return yield* session.render({});
      }),
    );

    expect(svg).toContain("#00FF00");
    expect(svg).toContain('data-svz-id="box"');
  });

  test("a failing edit is reported and the state stays", async () => {
    const outcome = await run(
      Effect.gen(function* () {
        const session = yield* Session;
        const error = yield* Effect.flip(session.apply([recolor("nope", "#ffffff")]));

        return { error, state: yield* SubscriptionRef.get(session.state) };
      }),
    );

    expect(outcome.error).toBeInstanceOf(UnknownId);
    expect(outcome.error).toMatchObject({ target: "nope" });
    expect(outcome.state.revision).toBe(0);
  });

  test("changes streams the current state, then each kept batch", async () => {
    const revisions = await run(
      Effect.gen(function* () {
        const session = yield* Session;

        const seen = yield* Stream.runCollect(Stream.take(session.changes, 3)).pipe(
          Effect.map((states) => states.map((state) => state.revision)),
          Effect.forkChild,
        );

        yield* Effect.yieldNow;
        yield* session.apply([recolor("box", "#111111")]);
        yield* session.apply([recolor("box", "#222222")]);

        return yield* Fiber.join(seen);
      }),
    );

    expect(revisions).toEqual([0, 1, 2]);
  });

  test("concurrent batches apply one after another, none lost", async () => {
    const state = await run(
      Effect.gen(function* () {
        const session = yield* Session;

        yield* Effect.all(
          [
            session.apply([recolor("box", "#111111")]),
            session.apply([recolor("dot", "#222222")]),
            session.apply([{ op: "set", target: "box", prop: "opacity", value: 0.5 }]),
          ],
          { concurrency: "unbounded" },
        );

        return yield* SubscriptionRef.get(session.state);
      }),
    );

    expect(state.revision).toBe(3);
    expect(sourceOf(state)).toContain('fill: "#111111"');
    expect(sourceOf(state)).toContain('fill: "#222222"');
    expect(sourceOf(state)).toContain("opacity: 0.5");
  });

  test("a replayed requestId returns the same state, without applying or announcing again", async () => {
    const commits: Array<string> = [];

    const hooks: Hooks = {
      afterEdit: (_, change) => Effect.sync(() => void commits.push(change.diff)),
    };

    const [first, again, later] = await run(
      Effect.gen(function* () {
        const session = yield* Session;
        const first = yield* session.apply([recolor("box", "#111111")], { requestId: "r1" });
        const again = yield* session.apply([recolor("box", "#111111")], { requestId: "r1" });
        const later = yield* session.apply([recolor("box", "#222222")], { requestId: "r2" });

        return [first, again, later] as const;
      }),
      { hooks },
    );

    expect(again).toBe(first);
    expect(later.revision).toBe(2);
    expect(commits).toHaveLength(2);
  });

  test("a session resumed from the saved fields still knows the request ids", async () => {
    const saved: Array<State> = [];
    const calls: Array<string> = [];

    const first = await run(applying([recolor("box", "#111111")], { requestId: "r1" }), {
      hooks: { afterEdit: (next) => Effect.sync(() => void saved.push(next)) },
    });

    expect(saved[0]?.requestIds).toEqual(["r1"]);

    const resumed = await Effect.runPromise(
      Effect.gen(function* () {
        const session = yield* Session;
        const again = yield* session.apply([recolor("box", "#111111")], { requestId: "r1" });
        const later = yield* session.apply([recolor("box", "#222222")], { requestId: "r2" });

        return { again, later };
      }).pipe(
        Effect.provide(
          Session.layer({
            files: first.files,
            entry: "scene.ts",
            revision: first.revision,
            requestIds: first.requestIds,
            hooks: { afterEdit: (_, change) => Effect.sync(() => void calls.push(change.diff)) },
          }).pipe(Layer.provide(builder)),
        ),
      ),
    );

    expect(resumed.again.revision).toBe(1);
    expect(resumed.later.revision).toBe(2);
    expect(resumed.later.requestIds).toEqual(["r1", "r2"]);
    expect(calls).toHaveLength(1);
  });

  test("a hook may need a service, which the session layer asks for", async () => {
    const state = await Effect.runPromise(
      applying([recolor("box", "#111111")]).pipe(
        Effect.provide(
          Session.layer({
            files: { "scene.ts": SOURCE },
            entry: "scene.ts",
            hooks: {
              validate: (next) =>
                Effect.gen(function* () {
                  const found = yield* Builder;

                  expect(found).toBeDefined();
                  yield* programOf(next)
                    .render()
                    .pipe(Effect.mapError((e) => new Rejected({ reason: e.message })));
                }),
            },
          }).pipe(Layer.provide(builder)),
        ),
      ),
    );

    expect(state.revision).toBe(1);
  });

  test("hashes that no longer match the source fail with StaleSource", async () => {
    const error = await failure(
      Effect.gen(function* () {
        const session = yield* Session;
        const before = yield* SubscriptionRef.get(session.state);

        yield* session.apply([recolor("box", "#111111")]);

        return yield* session.apply([recolor("dot", "#222222")], {
          hashes: sourceAt(before).parsed.hashes,
        });
      }),
    );

    expect(error).toBeInstanceOf(StaleSource);
    expect(error).toMatchObject({ file: "scene.ts" });
  });

  test("hashes that match let the batch through", async () => {
    const state = await run(
      Effect.gen(function* () {
        const session = yield* Session;
        const now = yield* SubscriptionRef.get(session.state);

        return yield* session.apply([recolor("dot", "#222222")], {
          hashes: sourceAt(now).parsed.hashes,
        });
      }),
    );

    expect(state.revision).toBe(1);
  });
});

describe("hooks", () => {
  const commits: Array<string> = [];

  const room: Hooks = {
    beforeEdit: (edit) =>
      edit.op === "insert" && edit.element.component === "envelope"
        ? Effect.fail(new Denied({ reason: "Envelope is not allowed" }))
        : Effect.succeed(edit),
    validate: (state) =>
      Effect.gen(function* () {
        yield* Effect.mapError(
          programOf(state).render(),
          (e) => new Rejected({ reason: e.message }),
        );

        const width = sourceAt(state).describe.nodes["box"]?.props["width"];

        if (width?.editable && Number(width.value) > 100) {
          return yield* new Rejected({ reason: "overflow", node: "box" });
        }
      }),
    afterEdit: (_, { edits }) => Effect.sync(() => void commits.push(`${edits.length} edits`)),
  };

  const attempt = (edits: ReadonlyArray<Edit>, hooks = room) =>
    run(
      Effect.gen(function* () {
        const session = yield* Session;
        const error = yield* Effect.flip(session.apply(edits));

        return { error, state: yield* SubscriptionRef.get(session.state) };
      }),
      { hooks },
    );

  test("beforeEdit denies an edit; nothing is kept or announced", async () => {
    commits.length = 0;

    const { error, state } = await attempt([
      recolor("box", "#111111"),
      { op: "insert", parent: "all", at: 0, element: { component: "envelope", id: "mail" } },
    ]);

    expect(error).toEqual(new Denied({ reason: "Envelope is not allowed" }));
    expect(state.revision).toBe(0);
    expect(sourceOf(state)).toBe(SOURCE);
    expect(commits).toEqual([]);
  });

  test("beforeEdit may rewrite an edit", async () => {
    const hooks: Hooks = {
      beforeEdit: (edit) =>
        Effect.succeed(edit.op === "set" ? { ...edit, value: "#abcdef" } : edit),
    };

    const state = await run(applying([recolor("box", "#111111")]), { hooks });

    expect(sourceOf(state)).toContain('fill: "#abcdef"');
  });

  test("validate rejects a state; it is not kept and not announced", async () => {
    commits.length = 0;

    const { error, state } = await attempt([
      { op: "set", target: "box", prop: "width", value: 500 },
    ]);

    expect(error).toEqual(new Rejected({ reason: "overflow", node: "box" }));
    expect(state.revision).toBe(0);
    expect(sourceOf(state)).toBe(SOURCE);
    expect(commits).toEqual([]);
  });

  test("afterEdit sees each kept batch with the edits that were applied", async () => {
    commits.length = 0;

    await run(
      Effect.gen(function* () {
        const session = yield* Session;

        yield* session.apply([recolor("box", "#111111"), recolor("dot", "#222222")]);
        yield* session.apply([{ op: "set", target: "box", prop: "width", value: 50 }]);
      }),
      { hooks: room },
    );

    expect(commits).toEqual(["2 edits", "1 edits"]);
  });

  test("interrupting apply while afterEdit stores the change still publishes it, and a retry does not apply twice", async () => {
    const started = Deferred.makeUnsafe<void>();
    const release = Deferred.makeUnsafe<void>();

    const stored: Array<{
      readonly requestId: string | undefined;
      readonly revisionSource: string;
    }> = [];

    const hooks: Hooks = {
      afterEdit: (next, change) =>
        Effect.gen(function* () {
          yield* Deferred.succeed(started, undefined);
          yield* Deferred.await(release);
          stored.push({
            requestId: change.requestId,
            revisionSource: next.files["scene.ts"] ?? "",
          });
        }),
    };

    const outcome = await run(
      Effect.gen(function* () {
        const session = yield* Session;
        const edits = [recolor("box", "#111111")];
        const fiber = yield* Effect.forkChild(session.apply(edits, { requestId: "r1" }));

        yield* Deferred.await(started);
        const interrupting = yield* Effect.forkChild(Fiber.interrupt(fiber));

        yield* Effect.yieldNow;
        yield* Deferred.succeed(release, undefined);
        yield* Fiber.join(interrupting);

        const after = yield* SubscriptionRef.get(session.state);
        const retried = yield* session.apply(edits, { requestId: "r1" });

        return { after, retried };
      }),
      { hooks },
    );

    expect(stored).toHaveLength(1);
    expect(stored[0]?.requestId).toBe("r1");
    expect(outcome.after.revision).toBe(1);
    expect(sourceOf(outcome.after)).toBe(stored[0]?.revisionSource);
    expect(outcome.retried).toBe(outcome.after);
    expect(stored).toHaveLength(1);
  });

  test("afterEdit fails with StorageError, which keeps the old state", async () => {
    const hooks: Hooks = {
      afterEdit: () => Effect.fail(new StorageError({ reason: "disk full" })),
    };

    const outcome = await run(
      Effect.gen(function* () {
        const session = yield* Session;
        const error = yield* Effect.flip(session.apply([recolor("box", "#111111")]));

        return { error, state: yield* SubscriptionRef.get(session.state) };
      }),
      { hooks },
    );

    expect(outcome.error).toEqual(new StorageError({ reason: "disk full" }));
    expect(outcome.state.revision).toBe(0);
  });
});

describe("defineEdit", () => {
  const input: StandardSchemaV1<Recolor> = {
    "~standard": {
      version: 1,
      vendor: "test",
      validate: (value) =>
        isRecolor(value) ? { value } : { issues: [{ message: "color must be a string" }] },
    },
  };

  const recolorAll = defineEdit({
    name: "recolor",
    input,
    expand: ({ color }, state) =>
      Effect.succeed(
        Object.values(sourceAt(state).describe.nodes).flatMap((node) =>
          node.props["fill"]?.editable ? [recolor(node.id, color)] : [],
        ),
      ),
  });

  const expanding = (raw: RawInput, custom: Pick<typeof recolorAll, "expand"> = recolorAll) =>
    Session.use((session) =>
      Effect.flatMap(SubscriptionRef.get(session.state), (state) => custom.expand(raw, state)).pipe(
        Effect.flatMap((edits) => session.apply(edits)),
      ),
    );

  test("expands a checked input into primitive edits against the current state", async () => {
    const state = await run(expanding({ color: "#123456" }));

    expect(recolorAll.name).toBe("recolor");
    expect(sourceOf(state)).toBe(SOURCE.replaceAll(/"#(ff0000|0000ff)"/g, '"#123456"'));
  });

  test("an input the schema refuses fails with InvalidValue", async () => {
    expect(await failure(expanding({ color: 7 }))).toEqual(
      new InvalidValue({ target: "recolor", prop: "", issue: "color must be a string" }),
    );
  });

  test("a schema that validates asynchronously is awaited, and its issues are InvalidValue", async () => {
    const later: StandardSchemaV1<Recolor> = {
      "~standard": {
        version: 1,
        vendor: "test",
        validate: async (value) =>
          isRecolor(value) ? { value } : { issues: [{ message: "color must be a string" }] },
      },
    };

    const asynchronous = defineEdit({
      name: "later",
      input: later,
      expand: ({ color }) => Effect.succeed([recolor("box", color)]),
    });

    const state = await run(expanding({ color: "#123456" }, asynchronous));

    expect(sourceOf(state)).toContain('fill: "#123456"');

    expect(await failure(expanding({ color: 7 }, asynchronous))).toEqual(
      new InvalidValue({ target: "later", prop: "", issue: "color must be a string" }),
    );
  });

  test("a schema whose validate throws or rejects is InvalidValue, not a defect", async () => {
    const thrown = await failure(
      expanding(
        {},
        broken(() => {
          throw new Error("boom");
        }),
      ),
    );

    const rejected = await failure(
      expanding(
        {},
        broken(() => Promise.reject(new Error("nope"))),
      ),
    );

    expect(thrown).toEqual(new InvalidValue({ target: "broken", prop: "", issue: "boom" }));
    expect(rejected).toEqual(new InvalidValue({ target: "broken", prop: "", issue: "nope" }));
  });

  test("an expand that denies surfaces Denied", async () => {
    const guarded = defineEdit({
      name: "guarded",
      input,
      expand: () => Effect.fail(new Denied({ reason: "no" })),
    });

    expect(await failure(expanding({ color: "#ffffff" }, guarded))).toEqual(
      new Denied({ reason: "no" }),
    );
  });
});

describe("limits", () => {
  test("maxSourceBytes denies an edit that grows the source past it, and a session that opens past it", async () => {
    const size = new TextEncoder().encode(SOURCE).length;

    const grown = await failure(
      applying([{ op: "set", target: "box", prop: "stroke", value: "#222222" }]),
      {
        limits: { maxSourceBytes: size + 4 },
      },
    );

    expect(grown).toBeInstanceOf(Denied);
    expect(await failure(current, { limits: { maxSourceBytes: 10 } })).toBeInstanceOf(Denied);
  });

  test("maxFiles, maxNodes and maxTreeDepth deny a scene that is too large", async () => {
    expect(await failure(current, { limits: { maxFiles: 0 } })).toBeInstanceOf(Denied);
    expect(await failure(current, { limits: { maxNodes: 2 } })).toBeInstanceOf(Denied);
    expect(await failure(current, { limits: { maxTreeDepth: 1 } })).toBeInstanceOf(Denied);
  });

  test("maxNodes denies an insert that adds one too many, and the state stays", async () => {
    const outcome = await run(
      Effect.gen(function* () {
        const session = yield* Session;

        const error = yield* Effect.flip(
          session.apply([
            {
              op: "insert",
              parent: "all",
              at: 0,
              element: { component: "shape", id: "extra", props: { fill: "#ffffff" } },
            },
          ]),
        );

        return { error, state: yield* SubscriptionRef.get(session.state) };
      }),
      { limits: { maxNodes: 3 } },
    );

    expect(outcome.error).toBeInstanceOf(Denied);
    expect(outcome.state.revision).toBe(0);
  });

  test("maxRevisions refuses batches past the cap, and keeps what was applied", async () => {
    const outcome = await run(
      Effect.gen(function* () {
        const session = yield* Session;

        yield* session.apply([recolor("box", "#111111")]);

        const error = yield* Effect.flip(session.apply([recolor("box", "#222222")]));

        return { error, state: yield* SubscriptionRef.get(session.state) };
      }),
      { limits: { maxRevisions: 1 } },
    );

    expect(outcome.error).toBeInstanceOf(Denied);
    expect(outcome.state.revision).toBe(1);
  });

  test("maxSvgBytes fails a render that draws more", async () => {
    const render = Session.use((session) => session.render());

    expect(await failure(render, { limits: { maxSvgBytes: 50 } })).toBeInstanceOf(RenderError);
    expect((await run(render, { limits: { maxSvgBytes: 1_000_000 } })).svg).toStartWith("<svg");
  });

  test("maxSvgBytes refuses a batch whose picture draws more, and the state stays", async () => {
    const { svg } = await run(Session.use((session) => session.render()));
    const limits = { maxSvgBytes: new TextEncoder().encode(svg).length + 4 };

    const outcome = await run(
      Effect.gen(function* () {
        const session = yield* Session;
        const error = yield* Effect.flip(
          session.apply([{ op: "set", target: "box", prop: "opacity", value: 0.5 }]),
        );

        return { error, state: yield* SubscriptionRef.get(session.state) };
      }),
      { limits },
    );

    expect(outcome.error).toBeInstanceOf(RenderError);
    expect(outcome.error).toHaveProperty("message", expect.stringContaining("over the limit"));
    expect(outcome.state.revision).toBe(0);
  });
});

describe("Session replaceFile", () => {
  test("goes through beforeEdit and bumps the revision", async () => {
    const seen: Array<string> = [];

    const hooks: Hooks = {
      beforeEdit: (edit) => Effect.sync(() => (seen.push(edit.op), edit)),
    };

    const state = await run(
      applying([
        { op: "replaceFile", file: "scene.ts", text: SOURCE.replace("#ff0000", "#00ff00") },
      ]),
      { hooks },
    );

    expect(seen).toEqual(["replaceFile"]);
    expect(state.revision).toBe(1);
    expect(sourceOf(state)).toContain("#00ff00");
  });

  test("is denied by beforeEdit like any edit", async () => {
    const hooks: Hooks = { beforeEdit: () => Effect.fail(new Denied({ reason: "no" })) };

    const error = await failure(applying([{ op: "replaceFile", file: "scene.ts", text: SOURCE }]), {
      hooks,
    });

    expect(error).toEqual(new Denied({ reason: "no" }));
  });
});

describe("issueText", () => {
  test("names a nested path once", () => {
    expect(issueText({ message: "size: Expected number", path: ["name", "size"] })).toBe(
      "name.size: Expected number",
    );
    expect(issueText({ message: "Expected number", path: ["name", "size"] })).toBe(
      "name.size: Expected number",
    );
  });
});

describe("Session prop validation", () => {
  const CARD = `import { component, group, rect, shape } from "svjeez";

const props = {
  "~standard": {
    version: 1,
    vendor: "test",
    validate: (value) =>
      typeof value.label === "string" && value.label.length > 0
        ? { value }
        : { issues: [{ message: "Expected a non-empty string", path: ["label"] }] },
  },
};

export const noteCard = component({
  name: "NoteCard",
  props,
  render: ({ label }) =>
    group({ id: "back" }, [
      shape({ id: "note", geometry: rect(label.length, 4), fill: "#000000" }),
    ]),
});
`;

  const SCENE = `import { group, scene } from "svjeez";
import { noteCard } from "./card.ts";

export default scene({ size: [200, 100], duration: 1, title: "T" }, () =>
  group({ id: "all" }, [
    noteCard({ id: "one", label: "Hello" }),
  ]),
);
`;

  const both = (hooks: Hooks = {}) =>
    Session.layer({
      files: { "scene.ts": SCENE, "card.ts": CARD },
      entry: "scene.ts",
      hooks,
    }).pipe(Layer.provide(builder));

  test("refuses a set value the component's props schema rejects, and keeps the state", async () => {
    const outcome = await Effect.runPromise(
      Effect.gen(function* () {
        const session = yield* Session;

        const error = yield* Effect.flip(
          session.apply([{ op: "set", target: "one", prop: "label", value: "" }]),
        );

        return { error, state: yield* SubscriptionRef.get(session.state) };
      }).pipe(Effect.provide(both())),
    );

    expect(outcome.error).toBeInstanceOf(InvalidValue);

    expect(outcome.error).toMatchObject({
      target: "one",
      prop: "label",
      issue: "label: Expected a non-empty string",
    });
    expect(outcome.state.revision).toBe(0);
  });

  test("refuses an inserted element whose props the schema rejects, and accepts valid ones", async () => {
    const error = await Effect.runPromise(
      Effect.flip(
        Session.use((session) => session.apply([insert("")])).pipe(Effect.provide(both())),
      ),
    );

    expect(error).toBeInstanceOf(InvalidValue);
    expect(error).toMatchObject({ target: "two", prop: "label" });

    const state = await Effect.runPromise(
      Session.use((session) => session.apply([insert("Hi")])).pipe(Effect.provide(both())),
    );

    expect(sourceAt(state).parsed.order).toContain("two");
  });

  test("a failing afterEdit keeps the old state from every observer", async () => {
    const hooks: Hooks = { afterEdit: () => Effect.die("not persisted") };

    const revision = await Effect.runPromise(
      Effect.gen(function* () {
        const session = yield* Session;

        yield* Effect.exit(session.apply([recolor("box", "#111111")]));

        return (yield* SubscriptionRef.get(session.state)).revision;
      }).pipe(Effect.provide(layer({ hooks }))),
    );

    expect(revision).toBe(0);
  });
});

describe("Session batches", () => {
  const GAUGE = `import { component, group, rect, shape } from "svjeez";

const props = {
  "~standard": {
    version: 1,
    vendor: "test",
    validate: (value) => {
      if (typeof value.label !== "string")
        return { issues: [{ message: "label is required", path: ["label"] }] };

      return value.min > value.max
        ? { issues: [{ message: "min must not exceed max", path: ["min"] }] }
        : { value };
    },
  },
};

export const gauge = component({
  name: "Gauge",
  props,
  render: ({ min }) =>
    group({ id: "dial" }, [
      shape({ id: "needle", geometry: rect(min + 1, 4), fill: "#000000" }),
    ]),
});
`;

  const SCENE = `import { group, scene } from "svjeez";
import { gauge } from "./gauge.ts";

export default scene({ size: [200, 100], duration: 1, title: "T" }, () =>
  group({ id: "all" }, [
    gauge({ id: "g", label: "L", min: 0, max: 10 }),
  ]),
);
`;

  const files = { "scene.ts": SCENE, "gauge.ts": GAUGE };

  const apply = (edits: ReadonlyArray<Edit>, limits?: Limits) =>
    Effect.runPromise(
      Effect.flip(
        Session.use((session) => session.apply(edits)).pipe(
          Effect.provide(
            Session.layer({ files, entry: "scene.ts", ...(limits && { limits }) }).pipe(
              Layer.provide(builder),
            ),
          ),
        ),
      ),
    );

  const succeed = (edits: ReadonlyArray<Edit>) =>
    Effect.runPromise(
      Session.use((session) => session.apply(edits)).pipe(
        Effect.provide(Session.layer({ files, entry: "scene.ts" }).pipe(Layer.provide(builder))),
      ),
    );

  test("an ordered batch is checked as a whole: min <= max holds at the end, whatever it did on the way", async () => {
    const up = await succeed([set("g", "max", 30), set("g", "min", 20)]);
    const down = await succeed([set("g", "min", 20), set("g", "max", 30)]);

    expect(up.revision).toBe(1);
    expect(down.revision).toBe(1);
    const error = await apply([set("g", "max", 30), set("g", "min", 50)]);
    expect(error).toBeInstanceOf(InvalidValue);
    expect(error).toMatchObject({ target: "g", prop: "min" });
  });

  test("a set on an element inserted earlier in the batch is validated", async () => {
    const insert: Edit = {
      op: "insert",
      parent: "all",
      at: 1,
      element: { component: "gauge", id: "h", props: { label: "H", min: 0, max: 5 } },
    };

    expect(sourceAt(await succeed([insert, set("h", "max", 9)])).parsed.order).toContain("h");
    const error = await apply([insert, set("h", "min", 9)]);
    expect(error).toBeInstanceOf(InvalidValue);
    expect(error).toMatchObject({ target: "h", prop: "min" });
  });

  test("a set on an element renamed earlier in the batch is validated under its new id", async () => {
    const error = await apply([{ op: "rename", target: "g", to: "g2" }, set("g2", "min", 99)]);
    expect(error).toBeInstanceOf(InvalidValue);
    expect(error).toMatchObject({ target: "g2", prop: "min" });
  });

  test("unset of a required prop is refused", async () => {
    const error = await apply([{ op: "unset", target: "g", prop: "label" }]);
    expect(error).toBeInstanceOf(InvalidValue);
    expect(error).toMatchObject({ target: "g", prop: "label" });
  });

  test("maxBatchEdits refuses a batch with too many edits", async () => {
    const error = await apply([set("g", "min", 1), set("g", "min", 2), set("g", "min", 3)], {
      maxBatchEdits: 2,
    });

    expect(error).toBeInstanceOf(Denied);
  });

  test("maxSourceBytes refuses a batch that cannot fit before applying any of it", async () => {
    const size = new TextEncoder().encode(SCENE + GAUGE).length;
    const grow = Array.from({ length: 6 }, (_, i) => set("g", `extra${i}`, 12_345_678));
    const error = await apply(grow, { maxSourceBytes: size + 40 });

    expect(error).toBeInstanceOf(Denied);
    expect(error).toMatchObject({ reason: expect.stringContaining("after the edits") });
  });

  test("maxTreeDepth counts nested node calls that have no id", async () => {
    expect(await open(nest(10))).toBeInstanceOf(Denied);
  });
});

describe("Session history", () => {
  const green = SOURCE.replace('"#ff0000"', '"#00ff00"');

  test("undo then redo restores the files exactly, and moves the place in the history", async () => {
    const [applied, undone, redone] = await run(
      Effect.gen(function* () {
        const session = yield* Session;
        const applied = yield* session.apply([recolor("box", "#00ff00")], { label: "green box" });

        return [applied, yield* session.undo, yield* session.redo] as const;
      }),
    );

    expect(applied.history).toMatchObject({ entries: [{ label: "green box" }], at: 1 });
    expect(applied.history.entries[0]).toMatchObject({
      before: { "scene.ts": SOURCE },
      after: { "scene.ts": green },
    });
    expect(sourceOf(undone)).toBe(SOURCE);
    expect(undone.history.at).toBe(0);
    expect(sourceOf(redone)).toBe(green);
    expect(redone.history.at).toBe(1);
    expect(redone.revision).toBe(3);
  });

  test("nothing to undo or redo fails with a tagged error", async () => {
    expect(await failure(Session.use((session) => session.undo))).toBeInstanceOf(NothingToUndo);
    expect(await failure(Session.use((session) => session.redo))).toBeInstanceOf(NothingToRedo);
  });

  test("a new batch after an undo drops what was there to redo", async () => {
    const state = await run(
      Effect.gen(function* () {
        const session = yield* Session;

        yield* session.apply([recolor("box", "#111111")], { label: "one" });
        yield* session.apply([recolor("box", "#222222")], { label: "two" });
        yield* session.undo;

        return yield* session.apply([recolor("dot", "#333333")], { label: "three" });
      }),
    );

    expect(state.history.entries.map((entry) => entry.label)).toEqual(["one", "three"]);
    expect(state.history.at).toBe(2);
  });

  test("undo after a sync changed the file fails with StaleSource, and nothing changes", async () => {
    const outcome = await run(
      Effect.gen(function* () {
        const session = yield* Session;

        yield* session.apply([recolor("box", "#00ff00")]);
        const synced = yield* session.sync({ "scene.ts": SOURCE.replace("#0000ff", "#00ffff") });
        const error = yield* Effect.flip(session.undo);

        return { synced, error, after: yield* SubscriptionRef.get(session.state) };
      }),
    );

    expect(outcome.error).toBeInstanceOf(StaleSource);
    expect(outcome.after).toBe(outcome.synced);
  });

  test("afterEdit runs for apply, undo and redo, not for sync", async () => {
    const seen: Array<string> = [];

    const hooks: Hooks = {
      afterEdit: (next) => Effect.sync(() => void seen.push(sourceOf(next) ?? "")),
    };

    await run(
      Effect.gen(function* () {
        const session = yield* Session;

        yield* session.apply([recolor("box", "#00ff00")]);
        yield* session.undo;
        yield* session.redo;
        yield* session.sync({ "scene.ts": SOURCE });
      }),
      { hooks },
    );

    expect(seen).toEqual([green, SOURCE, green]);
  });
});

describe("Session builds", () => {
  const THROWS = `import { scene } from "svjeez";

throw new Error("boom");
`;

  const breaking: Edit = { op: "replaceFile", file: "scene.ts", text: THROWS };

  test('onBuildFailure "keep" keeps a batch that does not build, with the last good picture', async () => {
    const outcome = await run(
      Effect.gen(function* () {
        const session = yield* Session;
        const before = yield* SubscriptionRef.get(session.state);

        return { before, after: yield* session.apply([breaking]) };
      }),
      { onBuildFailure: "keep" },
    );

    expect(sourceOf(outcome.after)).toBe(THROWS);
    expect(outcome.after.revision).toBe(1);
    expect(outcome.after.build).toMatchObject({ _tag: "Failed" });
    expect(outcome.after.build._tag === "Failed" && outcome.after.build.error).toBeInstanceOf(
      CompileError,
    );
    expect(outcome.after.build).toHaveProperty(
      "lastGood",
      outcome.before.build._tag === "Built" ? outcome.before.build.rendered : undefined,
    );
  });

  test('onBuildFailure "reject" fails the batch and keeps the old state', async () => {
    const outcome = await run(
      Effect.gen(function* () {
        const session = yield* Session;
        const error = yield* Effect.flip(session.apply([breaking]));

        return { error, state: yield* SubscriptionRef.get(session.state) };
      }),
    );

    expect(outcome.error).toBeInstanceOf(CompileError);
    expect(outcome.state.revision).toBe(0);
    expect(sourceOf(outcome.state)).toBe(SOURCE);
  });

  test("a synced file that does not parse records the ParseError and keeps the last good picture", async () => {
    const outcome = await run(
      Effect.gen(function* () {
        const session = yield* Session;
        const before = yield* SubscriptionRef.get(session.state);

        return { before, after: yield* session.sync({ "scene.ts": "export default scene({" }) };
      }),
    );

    expect(outcome.after.revision).toBe(1);
    expect(outcome.after.source).toMatchObject({ _tag: "Unparsed" });
    expect(outcome.after.source._tag === "Unparsed" && outcome.after.source.error).toBeInstanceOf(
      ParseError,
    );
    expect(outcome.after.build).toMatchObject({
      _tag: "Failed",
      lastGood: outcome.before.build._tag === "Built" ? outcome.before.build.rendered : {},
    });
    expect(outcome.after.history.entries).toHaveLength(0);
  });

  test("the state carries the picture at default params, with its clock", async () => {
    const state = await run(current);

    expect(state.build).toMatchObject({ _tag: "Built", rendered: { clock: { duration: 1 } } });
    expect(state.build._tag === "Built" && state.build.rendered.svg).toContain('data-svz-id="box"');
  });

  test("preview draws edits without keeping them", async () => {
    const outcome = await run(
      Effect.gen(function* () {
        const session = yield* Session;
        const before = yield* SubscriptionRef.get(session.state);
        const preview = yield* session.preview([recolor("box", "#00ff00")]);

        return { before, preview, after: yield* SubscriptionRef.get(session.state) };
      }),
    );

    expect(outcome.preview.rendered.svg).toContain("#00FF00");
    expect(Object.values(outcome.preview.signals).map((signal) => signal.value)).toContain(
      "#00ff00",
    );
    expect(outcome.after).toBe(outcome.before);
  });
});
