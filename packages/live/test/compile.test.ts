import { describe, expect, test } from "bun:test";
import vm from "node:vm";
import { Effect, Layer } from "effect";
// eslint-disable-next-line import/no-namespace -- Supply the whole runtime namespace to the test module loader.
import * as svjeez from "svjeez";
// eslint-disable-next-line import/no-namespace -- Supply the whole params namespace to the test module loader.
import * as params from "svjeez/params";
// eslint-disable-next-line import/no-namespace -- Supply the whole rendering namespace to the test module loader.
import * as render from "svjeez/render";
import {
  BrowserRunner,
  Builder,
  BunRunner,
  CompileError,
  InvalidValue,
  RenderError,
  Runner,
  Session,
  WorkerLoaderRunner,
  bunRunner,
  compile,
} from "../src/index.ts";
import type {
  CompileOptions,
  Files,
  WorkerCode,
  WorkerEntrypoint,
  WorkerLoader,
} from "../src/index.ts";

import { instantiate } from "../src/commonjs.ts";
import type { Define } from "../src/commonjs.ts";

import type { Namespace } from "../src/program.ts";

const SCENE = `import { rect, scene, shape } from "svjeez";

export default scene({ size: [100, 80], duration: 1, title: "T" }, () =>
  shape({ id: "box", geometry: rect(40, 30), fill: "#ff0000" }),
);
`;

const CARD = `import { component, group, rect, shape } from "svjeez";

const label = {
  "~standard": {
    version: 1,
    vendor: "test",
    validate: (value) => ({ value }),
    jsonSchema: {
      input: () => ({ type: "object", properties: { label: { type: "string" } } }),
      output: () => ({}),
    },
  },
};

export const noteCard = component({
  name: "NoteCard",
  props: label,
  render: ({ label }) =>
    group({ id: "back" }, [
      shape({ id: "plate", geometry: rect(60, 20), fill: "#eeeeee" }),
      shape({ id: "note", geometry: rect(label.length, 4), fill: "#000000" }),
    ]),
});
`;

const GROUP = `import { group } from "svjeez";
import { noteCard } from "../components/note-card.ts";

export const all = () => group({ id: "all" }, [noteCard({ id: "one", label: "Hello" })]);
`;

const MULTI: Files = {
  "scene.ts": `import { scene } from "svjeez";
import { all } from "./groups/card";

export default scene({ size: [200, 100], duration: 1, title: "T" }, () => all());
`,
  "groups/card.ts": GROUP,
  "components/note-card.ts": CARD,
};

const options: CompileOptions = { entry: "scene.ts" };

const compiled = (files: Files, opts: CompileOptions = options) =>
  compile(files, opts).pipe(Effect.provide(BunRunner));

const run = <A, E>(effect: Effect.Effect<A, E>) => Effect.runPromise(effect);

const failed = async (files: Files, opts: CompileOptions = options) => {
  const error = await run(Effect.flip(compiled(files, opts)));

  if (!(error instanceof CompileError)) {
    throw new Error(`expected a CompileError, got ${error}`);
  }

  return error;
};

const place = (error: CompileError) => `${error.file}:${error.line}:${error.col}`;

const scan = (code: string) => failed({ "scene.ts": `import { scene } from "svjeez";\n${code}\n` });

const compileWith = (runner: ReturnType<typeof WorkerLoaderRunner>, files: Files = MULTI) =>
  run(compile(files, options).pipe(Effect.provide(runner)));

describe("compile", () => {
  test("renders a single file with data-svz-id", async () => {
    const program = await run(compiled({ "scene.ts": SCENE }));
    const { svg } = await run(program.render());

    expect(svg).toStartWith("<svg");
    expect(svg).toContain('data-svz-id="box"');
  });

  test("leaves ids out when asked", async () => {
    const program = await run(compiled({ "scene.ts": SCENE }, { ...options, ids: false }));

    expect((await run(program.render())).svg).not.toContain("data-svz-id");
  });

  test("renders files that import each other across folders, with extensions or without", async () => {
    const program = await run(compiled(MULTI));
    const { svg } = await run(program.render());

    expect(svg).toContain('data-svz-id="one/back"');
    expect(svg).toContain('data-svz-id="one/note"');
  });

  test("finds components by name in every file, with their JSON Schema", async () => {
    const program = await run(compiled(MULTI));

    expect(Object.keys(program.components)).toEqual(["/components/note-card.ts#noteCard"]);
    expect(program.components["/components/note-card.ts#noteCard"]?.jsonSchema).toEqual({
      type: "object",
      properties: { label: { type: "string" } },
    });
    expect(program.components["/components/note-card.ts#noteCard"]?.props).toBeDefined();
  });

  test("reads params declared with param.*, and passes the checked values to the scene", async () => {
    const program = await run(
      compiled({
        "scene.ts": `import { rect, scene, shape } from "svjeez";
import { param } from "svjeez/params";

export const params = {
  width: param.number(40, { min: 10, max: 90 }),
  tone: param.choice("red", ["red", "blue"]),
};

export default ({ width, tone }) =>
  scene({ size: [100, 80], duration: 1, title: "T" }, () =>
    shape({ id: "box", geometry: rect(width, 30), fill: "#ff0000" }),
  );
`,
      }),
    );

    expect(program.params).toMatchObject({
      type: "object",
      properties: {
        width: { type: "number", minimum: 10, maximum: 90, default: 40 },
        tone: { type: "string", enum: ["red", "blue"], default: "red" },
      },
    });
    expect((await run(program.render({ width: 80, tone: "blue" }))).svg).toContain('width="80"');
    expect((await run(program.render())).svg).toContain('width="40"');

    const error = await run(Effect.flip(program.render({ width: 500 })));

    expect(error).toBeInstanceOf(RenderError);
    expect(error.message).toContain("width");
  });

  test("reads params declared as a Standard JSON Schema", async () => {
    const program = await run(
      compiled({
        "scene.ts": `import { rect, scene, shape } from "svjeez";

export const params = {
  "~standard": {
    version: 1,
    vendor: "test",
    validate: (value) => (typeof value.size === "number" ? { value } : { issues: [{ message: "size must be a number" }] }),
    jsonSchema: { input: () => ({ type: "object", required: ["size"] }), output: () => ({}) },
  },
};

export default ({ size }) =>
  scene({ size: [100, 80], duration: 1, title: "T" }, () => shape({ id: "box", geometry: rect(size, 30), fill: "#ff0000" }));
`,
      }),
    );

    expect(program.params).toEqual({ type: "object", required: ["size"] });
    expect((await run(program.render({ size: 25 }))).svg).toContain('width="25"');
    expect((await run(Effect.flip(program.render({})))).message).toContain("size must be a number");
  });

  test("a scene that declares nothing has no params", async () => {
    const program = await run(compiled({ "scene.ts": SCENE }));

    expect(program.params).toEqual({ type: "object", properties: {}, additionalProperties: false });
    expect(program.components).toEqual({});
  });

  test("a render that throws is a RenderError that names the node", async () => {
    const program = await run(
      compiled({
        "scene.ts": `import { rect, scene, shape } from "svjeez";

export default () =>
  scene({ size: [100, 80], duration: 1, title: "T" }, () =>
    shape({ id: "box", geometry: rect(-5, 30), fill: "#ff0000" }),
  );
`,
      }),
    );

    const error = await run(Effect.flip(program.render()));

    expect(error).toBeInstanceOf(RenderError);
    expect(error.message).toContain("rect()");
  });

  test("a function entry that returns no scene is a RenderError", async () => {
    const program = await run(compiled({ "scene.ts": "export default () => 1;\n" }));
    const error = await run(Effect.flip(program.render()));

    expect(error).toBeInstanceOf(RenderError);
    expect(error.message).toContain("default export");
  });
});

describe("imports", () => {
  test("refuse a package outside the allowlist, at the import", async () => {
    const error = await failed({
      "scene.ts": `import { scene } from "svjeez";\nimport fs from "node:fs";\n\nexport default scene({ size: [1, 1], duration: 1, title: "T" }, () => null);\n`,
    });

    expect(place(error)).toBe("scene.ts:2:16");
    expect(error.message).toContain("node:fs");
  });

  test("allow what the host's allowlist lets through", async () => {
    const program = await run(
      compiled(
        { "scene.ts": `import { answer } from "extra";\nexport default () => answer;\n` },
        { ...options, modules: (name) => name === "extra" },
      ).pipe(Effect.flip),
    );

    expect(program).toBeInstanceOf(CompileError);
    expect(program.message).not.toContain("not available");
  });

  test("a custom allowlist's refusal does not list the default imports", async () => {
    const error = await run(
      compiled(
        { "scene.ts": `import x from "nope";\nexport default x;\n` },
        { ...options, modules: () => false },
      ).pipe(Effect.flip),
    );

    expect(error.message).toBe('"nope" is not available to scenes.');
  });

  test("refuse a relative import that matches no file, at the import", async () => {
    const error = await failed({
      "scene.ts": `import { Missing } from "./nope";\nexport default Missing;\n`,
    });

    expect(place(error)).toBe("scene.ts:1:25");
    expect(error.message).toContain("./nope");
  });

  test("refuse an import that climbs out of the files", async () => {
    const error = await failed({
      "scene.ts": `import "../outside";\n`,
    });

    expect(place(error)).toBe("scene.ts:1:8");
  });

  test("refuse an entry that is not a file", async () => {
    const error = await failed({ "scene.ts": SCENE }, { entry: "other.ts" });

    expect(error.file).toBe("other.ts");
  });

  test("check a default import named `type`, which is a runtime import", async () => {
    const error = await failed({
      "scene.ts": `import type from "node:fs";\nexport default type;\n`,
    });

    expect(error.message).toContain("node:fs");
  });

  test("rewrite a default import named `type` to the file it names", async () => {
    const program = await run(
      compiled({
        "scene.ts": `import type from "./mod";\nimport { rect, scene, shape } from "svjeez";\nexport default scene({ size: [1, 1], duration: 1, title: type }, () => shape({ id: "a", geometry: rect(1, 1), fill: "#000000" }));\n`,
        "mod.ts": `export default "T";\n`,
      }),
    );

    expect((await run(program.render())).svg).toBeDefined();
  });

  test("let a type-only import through: it is erased and never runs", async () => {
    // `Scene` is a type imported without `type`: the final pass drops it, so no runner looks for it.
    const program = await run(
      compiled({
        "scene.ts": `import type { Stats } from "node:fs";\nimport { rect, scene, shape } from "svjeez";\nimport { Scene } from "svjeez";\nexport type T = Stats | Scene;\nexport default scene({ size: [1, 1], duration: 1, title: "T" }, () => shape({ id: "a", geometry: rect(1, 1), fill: "#000000" }));\n`,
      }),
    );

    expect((await run(program.render())).svg).toBeDefined();
  });
});

describe("file paths", () => {
  test("refuse two names for one canonical path", async () => {
    const error = await failed({ "scene.ts": SCENE, "/scene.ts": SCENE });

    expect(error.file).toBe("/scene.ts");
    expect(error.message).toContain("same file");
  });

  test.each(["@guard.js", "/@guard.js", "@entry.js", "@host.js", "@lib/svjeez", "@lib/x/y.js"])(
    "refuse the generated path %s",
    async (name) => {
      const error = await failed({ "scene.ts": SCENE, [name]: "export {};\n" });

      expect(error.file).toBe(name);
      expect(error.message).toContain("generates modules");
    },
  );
});

describe("static scan", () => {
  test("refuses eval", async () => {
    const error = await scan("export const x = eval('1');");

    expect(place(error)).toBe("scene.ts:2:18");
    expect(error.message).toContain("eval");
  });

  test("refuses new Function", async () => {
    const error = await scan("export const f = new Function('return 1');");

    expect(place(error)).toBe("scene.ts:2:22");
  });

  test("refuses globalThis, process and require", async () => {
    expect(place(await scan("export const g = globalThis;"))).toBe("scene.ts:2:18");
    expect(place(await scan("export const p = process.env;"))).toBe("scene.ts:2:18");
    expect(place(await scan("export const r = require('fs');"))).toBe("scene.ts:2:18");
  });

  test("refuses self and WebAssembly", async () => {
    expect(place(await scan("export const s = self;"))).toBe("scene.ts:2:18");
    expect(place(await scan("export const w = WebAssembly;"))).toBe("scene.ts:2:18");
  });

  test("refuses __proto__ and import()", async () => {
    expect(place(await scan("const o = {}; o.__proto__ = {};"))).toBe("scene.ts:2:17");
    expect(place(await scan("export const m = import('x');"))).toBe("scene.ts:2:18");
  });

  test("does not mistake a string, a comment or a type for the name", async () => {
    const program = await run(
      compiled({
        "scene.ts": `import { rect, scene, shape } from "svjeez";\n// eval process globalThis\nconst note: Function | undefined = undefined;\nconst text = "eval(require)";\nconst o = { process: 1 };\nexport default scene({ size: [10, 10], duration: 1, title: "T" }, () => shape({ id: "box", geometry: rect(o.process, 1), fill: "#ff0000" }));\n`,
      }),
    );

    expect((await run(program.render())).svg).toContain("data-svz-id");
  });
});

describe("loop guard", () => {
  test("stops while (true) {} instead of hanging", async () => {
    const started = performance.now();

    const error = await failed(
      { "scene.ts": `while (true) {}\nexport default null;\n` },
      { ...options, maxLoopIterations: 10_000 },
    );

    expect(error.message).toContain("10000 iterations");
    expect(place(error)).toStartWith("scene.ts:1:");
    expect(performance.now() - started).toBeLessThan(2000);
  });

  test("stops a loop that runs while rendering, and the next render starts a new count", async () => {
    const program = await run(
      compiled(
        {
          "scene.ts": `import { rect, scene, shape } from "svjeez";

export default ({ n }) =>
  scene({ size: [100, 80], duration: 1, title: "T" }, () => {
    let width = 1;
    for (let i = 0; i < n; i++) width += 1;
    do { width += 0; } while (false);

    return shape({ id: "box", geometry: rect(width, 5), fill: "#ff0000" });
  });

export const params = { n: { kind: "number", value: 100, min: 0, max: 1e9, step: 1 } };
`,
        },
        { ...options, maxLoopIterations: 1000 },
      ),
    );

    expect((await run(program.render({ n: 500 }))).svg).toContain('width="501"');
    expect((await run(program.render({ n: 500 }))).svg).toContain('width="501"');

    const error = await run(Effect.flip(program.render({ n: 5000 })));

    expect(error.message).toContain("1000 iterations");
  });

  test("guards loops without braces and nested loops", async () => {
    const error = await failed(
      { "scene.ts": `for (let i = 0; i < 3; i++) for (;;) i++;\nexport default null;\n` },
      { ...options, maxLoopIterations: 100 },
    );

    expect(error.message).toContain("100 iterations");
  });
});

describe("loop guard with an empty body", () => {
  const endless = `{ [Symbol.iterator]: () => ({ next: () => ({ done: false, value: 1 }) }) }`;

  test.each([
    ["for (;;);", `for (;;);`],
    ["while (true);", `while (true);`],
    ["for (const x of y);", `for (const x of ${endless});`],
    ["do ; while (true)", `do ; while (true)`],
  ])("stops %s", async (_name, loop) => {
    const error = await failed(
      { "scene.ts": `${loop}\nexport default null;\n` },
      { ...options, maxLoopIterations: 100 },
    );

    expect(error.message).toContain("100 iterations");
  });
});

describe("imports of files that are not code", () => {
  test("refuses ./d.json at compile time, naming the import", async () => {
    const error = await failed({
      "scene.ts": `import data from "./d.json";\nexport default data;\n`,
      "d.json": `{"a": 1}`,
    });

    expect(error.message).toContain("is not code");
    expect(place(error)).toStartWith("scene.ts:1:");
  });
});

describe("reserved names", () => {
  test.each([
    `const __svzTick = () => {};`,
    `function __svzTick() {}`,
    `const o = { __svzTick: 1 };`,
    `const x = __svzTick;`,
  ])("refuses %s, so a scene cannot switch off the loop guard", async (code) => {
    const error = await failed({ "scene.ts": `${code}\nwhile (true) {}\nexport default null;\n` });

    expect(error.message).toContain("__svz");
    expect(place(error)).toStartWith("scene.ts:1:");
  });
});

describe("errors", () => {
  test("a syntax error is at its file, line and column", async () => {
    const error = await failed({
      "scene.ts": `import { scene } from "svjeez";\n\nexport const a = (;\n`,
    });

    expect(error.file).toBe("scene.ts");
    expect(error.line).toBe(3);
    expect(error.col).toBeGreaterThan(0);
  });

  test("a syntax error in another file names that file, JSX included", async () => {
    const error = await failed({
      ...MULTI,
      "components/note-card.ts": `export const x = <div>;\n`,
    });

    expect(error.file).toBe("components/note-card.ts");
    expect(error.line).toBe(1);
  });

  test("a module that throws as it loads is at the line that threw", async () => {
    const error = await failed({
      "scene.ts": `import { scene } from "svjeez";\n\nconst a = 1;\nthrow new Error("boom");\n`,
    });

    expect(error.message).toBe("boom");
    expect(error.file).toBe("scene.ts");
    expect(error.line).toBe(4);
  });

  test("a module in a folder that throws as it loads is at its own file", async () => {
    const error = await failed({
      "scene.ts": `import "./deep/inner";\nexport default null;\n`,
      "deep/inner.ts": `export const a: number = 1;\n\nthrow new Error("deep");\n`,
    });

    expect(place(error)).toStartWith("deep/inner.ts:3:");
  });
});

describe("warnings", () => {
  test("render returns what the SVG backend warns about", async () => {
    const program = await run(
      compiled({
        "scene.ts": `import { blur, rect, scene, shape } from "svjeez";

export default scene({ size: [100, 80], duration: 1, title: "T" }, () =>
  shape({ id: "dot", geometry: rect(4, 4), fill: "#ff0000", effects: [blur(1)] }),
);
`,
      }),
    );

    const { warnings } = await run(program.render());

    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain("blur under 1.5 units");
    expect(
      (await run(compiled({ "scene.ts": SCENE }).pipe(Effect.flatMap((p) => p.render())))).warnings,
    ).toEqual([]);
  });
});

describe("controls", () => {
  test("a program carries the entry's controls, and draws lanes and its clock", async () => {
    const program = await run(
      compiled({
        "scene.ts": `${SCENE}
export const controls = (signals) => ({ ...signals });
`,
      }),
    );

    expect(program.controls?.({})).toEqual({});
    expect(await run(program.render())).toMatchObject({ lanes: [], clock: { duration: 1 } });
    expect((await run(compiled({ "scene.ts": SCENE }))).controls).toBeUndefined();
  });
});

describe("library components", () => {
  const badge = svjeez.component({
    name: "Badge",
    render: () => svjeez.group({ id: "badge" }),
  });

  test("an add-on's components are in Program.components, svjeez's own are not", async () => {
    const program = await run(
      compile(
        {
          "scene.ts": `import { group, scene } from "svjeez";
import { badge } from "@test/badge";

export const keep = badge;
export default scene({ size: [10, 10], duration: 1, title: "T" }, () => group({ id: "g" }));
`,
        },
        { ...options, modules: () => true },
      ).pipe(Effect.provide(bunRunner({ "@test/badge": { badge } }))),
    );

    expect(Object.keys(program.components)).toEqual(["/scene.ts#keep", "@test/badge#badge"]);
  });
});

describe("BrowserRunner", () => {
  test("runs a multi-file scene with new Function", async () => {
    const program = await run(compile(MULTI, options).pipe(Effect.provide(BrowserRunner)));
    const { svg } = await run(program.render());

    expect(svg).toContain('data-svz-id="one/note"');
    expect(Object.keys(program.components)).toEqual(["/components/note-card.ts#noteCard"]);
  });

  test("reports where a module threw, past the lines new Function adds", async () => {
    const error = await run(
      Effect.flip(
        compile({ "scene.ts": `\n\nthrow new Error("late");\n` }, options).pipe(
          Effect.provide(BrowserRunner),
        ),
      ),
    );

    expect(place(error)).toStartWith("scene.ts:3:");
  });
});

const isEntrypoint = (value: Namespace[string] | undefined): value is WorkerEntrypoint =>
  typeof value === "object" && value !== null && "fetch" in value;

/** A stand-in for `env.LOADER` that records what it was asked to start, and runs the worker in this process. */
const fakeLoader = () => {
  const codes: Array<WorkerCode> = [];
  const ids: Array<string> = [];

  const engine: Define = {
    name: "vm",
    define: (code, path) =>
      // SAFETY: compiled with those two parameters.
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- compileFunction cannot infer the signature from its parameter names.
      vm.compileFunction(code, ["require", "exports"], { filename: path }) as ReturnType<
        Define["define"]
      >,
  };

  const libraries = {
    svjeez,
    "svjeez/params": params,
    "svjeez/render": render,
  } satisfies Readonly<Record<string, Namespace>>;

  const loader: WorkerLoader = {
    get: (id, code) => {
      ids.push(id);

      return {
        getEntrypoint: () => ({
          fetch: async (request) => {
            const worker = await code();

            codes.push(worker);

            const files = Object.fromEntries(
              Object.entries(worker.modules)
                .filter(([name]) => !name.startsWith("@lib/"))
                .map(([name, { js }]) => [`/${name}`, js]),
            );

            try {
              const { entry } = instantiate(
                { entry: `/${worker.mainModule}`, files, libraries: [] },
                libraries,
                engine,
              );

              const host = entry["default"];

              if (!isEntrypoint(host)) {
                throw new Error("The host module has no fetch.");
              }

              return await host.fetch(request);
            } catch (error) {
              if (!(error instanceof CompileError)) {
                throw error;
              }

              throw new Error(
                `Failed to start Worker:\nUncaught Error: ${error.message}\n    at /${error.file}:${error.line}:${error.col}`,
                { cause: error },
              );
            }
          },
        }),
      };
    },
  };

  return { loader, codes, ids };
};

const BUNDLES = {
  svjeez: "// bundle",
  "svjeez/params": "// bundle",
  "svjeez/render": "// bundle",
};

describe("WorkerLoaderRunner", () => {
  test("starts an isolate with no network, every module by name and imports by absolute path", async () => {
    const { loader, codes } = fakeLoader();

    const program = await run(
      compile(MULTI, options).pipe(
        Effect.provide(WorkerLoaderRunner(loader, { libraries: BUNDLES, cpuMs: 50 })),
      ),
    );

    const worker = codes[0];

    expect(worker?.globalOutbound).toBeNull();
    expect(worker?.mainModule).toBe("@host.js");
    expect(worker?.limits).toEqual({ cpuMs: 50 });

    expect(Object.keys(worker?.modules ?? {}).sort()).toEqual([
      "@guard.js",
      "@host.js",
      "@lib/svjeez",
      "@lib/svjeez/params",
      "@lib/svjeez/render",
      "components/note-card.ts",
      "groups/card.ts",
      "scene.ts",
    ]);

    const card = worker?.modules["groups/card.ts"]?.js ?? "";

    expect(card).toContain('from "/components/note-card.ts"');
    expect(card).toContain('from "/@lib/svjeez"');
    expect(card).not.toContain('"../');
    expect(worker?.modules["scene.ts"]?.js).toContain('from "/groups/card.ts"');

    expect(await run(program.render({}))).toBeDefined();
  });

  test("draws, describes and reports through the isolate", async () => {
    const { loader } = fakeLoader();
    const layer = WorkerLoaderRunner(loader, { libraries: BUNDLES });

    const program = await run(compile(MULTI, options).pipe(Effect.provide(layer)));

    expect((await run(program.render())).svg).toContain('data-svz-id="one/back"');
    expect(program.components["/components/note-card.ts#noteCard"]?.jsonSchema).toEqual({
      type: "object",
      properties: { label: { type: "string" } },
    });
    expect(program.params).toEqual({ type: "object", properties: {}, additionalProperties: false });

    const params = await run(
      compile(
        {
          "scene.ts": `import { rect, scene, shape } from "svjeez";
import { param } from "svjeez/params";
export const params = { width: param.number(40, { min: 10, max: 90 }) };
export default ({ width }) => scene({ size: [100, 80], duration: 1, title: "T" }, () => shape({ id: "box", geometry: rect(width, 5), fill: "#ff0000" }));
`,
        },
        options,
      ).pipe(Effect.provide(layer)),
    );

    expect(params.params).toMatchObject({ properties: { width: { type: "number", maximum: 90 } } });
    expect((await run(params.render({ width: 70 }))).svg).toContain('width="70"');
    expect((await run(Effect.flip(params.render({ width: 500 })))).message).toContain("width");
  });

  test("refuses a prop the component's own schema rejects, as BunRunner does", async () => {
    const { loader } = fakeLoader();

    const card = CARD.replace(
      "validate: (value) => ({ value }),",
      'validate: (value) => typeof value.label === "string" && value.label ? { value } : { issues: [{ message: "Expected a non-empty string", path: ["label"] }] },',
    );

    const files = { ...MULTI, "components/note-card.ts": card };

    const layer = Session.layer({ files, entry: "scene.ts" }).pipe(
      Layer.provide(Builder.compiled()),
      Layer.provide(WorkerLoaderRunner(loader, { libraries: BUNDLES })),
    );

    const error = await run(
      Effect.flip(
        Session.use((session) =>
          session.apply([{ op: "set", target: "one", prop: "label", value: "" }]),
        ).pipe(Effect.provide(layer)),
      ),
    );

    expect(error).toBeInstanceOf(InvalidValue);
    expect(error).toMatchObject({
      target: "one",
      prop: "label",
      issue: "label: Expected a non-empty string",
    });
  });

  test("asks for a bundle of every library the scene imports", async () => {
    const { loader } = fakeLoader();

    const error = await run(
      Effect.flip(
        compile(MULTI, options).pipe(Effect.provide(WorkerLoaderRunner(loader, { libraries: {} }))),
      ),
    );

    expect(error).toBeInstanceOf(CompileError);
    expect(error.message).toContain('"svjeez"');
  });

  test("reuses a worker for the same files", async () => {
    const { loader, ids } = fakeLoader();
    const layer = WorkerLoaderRunner(loader, { libraries: BUNDLES });

    await run(compile(MULTI, options).pipe(Effect.provide(layer)));
    await run(compile(MULTI, options).pipe(Effect.provide(layer)));
    await run(compile({ "scene.ts": SCENE }, options).pipe(Effect.provide(layer)));

    expect(ids[0]).toBe(ids[1]);
    expect(ids[2]).not.toBe(ids[0]);
  });

  test("names a worker by a SHA-256 of everything that shapes it", async () => {
    const { loader, ids } = fakeLoader();
    const libraries = { ...BUNDLES, "svjeez/render": "// other bundle" };

    await compileWith(WorkerLoaderRunner(loader, { libraries: BUNDLES }));
    await compileWith(WorkerLoaderRunner(loader, { libraries: BUNDLES }));
    await compileWith(WorkerLoaderRunner(loader, { libraries }));
    await compileWith(WorkerLoaderRunner(loader, { libraries: BUNDLES, cpuMs: 50 }));
    await compileWith(WorkerLoaderRunner(loader, { libraries: BUNDLES, cpuMs: 51 }));

    await compileWith(
      WorkerLoaderRunner(loader, { libraries: BUNDLES, compatibilityDate: "2025-07-01" }),
    );

    await compileWith(WorkerLoaderRunner(loader, { libraries: BUNDLES }), {
      ...MULTI,
      "components/note-card.ts": CARD.replace('"NoteCard"', '"NoteCard2"'),
    });

    for (const id of ids) {
      expect(id).toMatch(/^[0-9a-f]{64}$/);
    }
    expect(ids[0]).toBe(ids[1]);
    expect(new Set(ids).size).toBe(ids.length - 1);
  });

  test("a scope gives a runner its own workers, and fresh a new one every run", async () => {
    const { loader, ids } = fakeLoader();

    const alpha = WorkerLoaderRunner(loader, { libraries: BUNDLES, scope: "alpha" });

    await compileWith(alpha);
    await compileWith(alpha);
    await compileWith(WorkerLoaderRunner(loader, { libraries: BUNDLES, scope: "beta" }));
    await compileWith(WorkerLoaderRunner(loader, { libraries: BUNDLES }));

    const fresh = WorkerLoaderRunner(loader, { libraries: BUNDLES, fresh: true });

    await compileWith(fresh);
    await compileWith(fresh);

    expect(ids[0]).toBe(ids[1]);
    expect(new Set(ids.slice(0, 4)).size).toBe(3);
    expect(new Set(ids).size).toBe(5);
  });

  test("refuses a file at a path the worker generates", async () => {
    const { loader } = fakeLoader();

    const error = await run(
      Effect.flip(
        Effect.gen(function* () {
          const runner = yield* Runner;

          return yield* runner.run({
            entry: "/scene.ts",
            files: { "/scene.ts": "export {};", "/@host.js": "export {};" },
            libraries: [],
          });
        }).pipe(Effect.provide(WorkerLoaderRunner(loader, { libraries: BUNDLES }))),
      ),
    );

    expect(error.message).toContain("@host.js");
  });

  test("reports a module that throws as it loads in the isolate", async () => {
    const { loader } = fakeLoader();

    const error = await run(
      Effect.flip(
        compile({ "scene.ts": `\nthrow new Error("late");\n` }, options).pipe(
          Effect.provide(WorkerLoaderRunner(loader, { libraries: BUNDLES })),
        ),
      ),
    );

    expect(error).toBeInstanceOf(CompileError);
    expect(place(error)).toStartWith("scene.ts:2:");
    expect(error.message).toBe("late");
  });

  test("always sends disallow_eval_during_startup, and flags change the id", async () => {
    const { loader, codes, ids } = fakeLoader();

    await compileWith(WorkerLoaderRunner(loader, { libraries: BUNDLES }));
    await compileWith(
      WorkerLoaderRunner(loader, { libraries: BUNDLES, compatibilityFlags: ["nodejs_compat"] }),
    );

    expect(codes[0]?.compatibilityFlags).toEqual(["disallow_eval_during_startup"]);
    expect(codes[1]?.compatibilityFlags).toEqual(["disallow_eval_during_startup", "nodejs_compat"]);
    expect(ids[0]).not.toBe(ids[1]);
  });

  test("ships every library given, so a bundle can import a shared chunk", async () => {
    const { loader, codes } = fakeLoader();

    await run(
      compile(MULTI, options).pipe(
        Effect.provide(
          WorkerLoaderRunner(loader, { libraries: { ...BUNDLES, "chunk/shared": "// chunk" } }),
        ),
      ),
    );

    expect(codes[0]?.modules["@lib/chunk/shared"]?.js).toBe("// chunk");
  });
});
