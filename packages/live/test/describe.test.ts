import { describe as suite, expect, test } from "bun:test";
import { Effect } from "effect";
import { BunRunner, compile, defaultAllowlist, describe, locate, parse } from "../src/index.ts";
import type { Files, Prop } from "../src/index.ts";

const CARD = `import { component, group, rect, shape } from "svjeez";

const label = {
  "~standard": {
    version: 1,
    vendor: "test",
    validate: (value) => ({ value }),
    jsonSchema: {
      input: () => ({
        type: "object",
        properties: {
          label: { type: "string", title: "Label", "x-ui": { control: "textarea", rows: 3 } },
          size: { type: "number", minimum: 1 },
        },
      }),
      output: () => ({}),
    },
  },
};

export const noteCard = component({
  name: "NoteCard",
  props: label,
  render: ({ label }) =>
    group({ id: "back" }, [
      shape({ id: "note", geometry: rect(label.length, 4), fill: "#000000" }),
    ]),
});
`;

const SCENE = `import { group, rect, scene, shape } from "svjeez";
import { noteCard } from "./card.ts";

export default scene({ size: [200, 100], duration: 1, title: "T" }, () =>
  group({ id: "all" }, [
    noteCard({ id: "one", label: "Hello", size: 4, extra: "x" }),
    shape({ id: "box", geometry: rect(40, 30), fill: "#ff0000", opacity: 0.5, hidden: true, visible: false }),
  ]),
);

export const dynamic = ({ guest, rest }) =>
  shape({ id: "dyn", geometry: rect(guest.w, 30), fill: guest.fill, rotate: 1 + 2, ...rest });
`;

const files: Files = { "scene.ts": SCENE, "card.ts": CARD };

const load = (source: Files = files) =>
  Effect.runPromise(
    Effect.gen(function* () {
      const parsed = yield* parse(source);

      const program = yield* compile(source, { entry: "scene.ts" }).pipe(Effect.provide(BunRunner));

      return { parsed, program, description: describe(parsed, program) };
    }),
  );

const editable = (prop: Prop | undefined) => {
  if (!prop?.editable) {
    throw new Error("expected an editable prop");
  }

  return prop;
};

suite("describe", () => {
  test("roots the tree at the outermost element and lists every node", async () => {
    const { description } = await load();

    expect(description.root).toBe("all");
    expect(Object.keys(description.nodes)).toEqual([
      "all",
      "one",
      "box",
      "dyn",
      "card.ts#noteCard/back",
      "card.ts#noteCard/note",
    ]);
    expect(description.nodes["all"]?.children).toEqual(["one", "box"]);
    expect(description.params).toEqual({
      type: "object",
      properties: {},
      additionalProperties: false,
    });
  });

  test("takes a prop's schema, x-ui hint included, from the component's JSON Schema", async () => {
    const { description } = await load();
    const label = editable(description.nodes["one"]?.props["label"]);

    expect(label.value).toBe("Hello");
    expect(label.schema).toEqual({
      type: "string",
      title: "Label",
      "x-ui": { control: "textarea", rows: 3 },
    });
    expect(editable(description.nodes["one"]?.props["size"]).schema).toEqual({
      type: "number",
      minimum: 1,
    });
  });

  test("infers a schema from the literal when the component declares none", async () => {
    const { description } = await load();
    const props = description.nodes["box"]?.props ?? {};

    expect(editable(props["fill"]).schema).toEqual({ type: "string", format: "color" });
    expect(editable(props["opacity"]).schema).toEqual({ type: "number" });
    expect(editable(props["hidden"]).schema).toEqual({ type: "boolean" });
    expect(editable(props["visible"]).value).toBe(false);
    expect(editable(description.nodes["one"]?.props["extra"]).schema).toEqual({ type: "string" });
    expect(props["geometry"]).toMatchObject({ editable: false, reason: "expression" });
  });

  test("marks params, expressions and spreads read-only, with the text and the param", async () => {
    const { description, parsed } = await load();
    const props = description.nodes["dyn"]?.props ?? {};

    expect(props["fill"]).toMatchObject({
      editable: false,
      reason: "param",
      text: "guest.fill",
      param: "guest",
    });
    expect(props["rotate"]).toMatchObject({ editable: false, reason: "expression" });
    expect(props["rotate"]).not.toHaveProperty("param");

    const spread = Object.values(props).find((prop) => !prop.editable && prop.reason === "spread");

    expect(spread).toMatchObject({ editable: false, text: "...rest" });
    expect(props["fill"]?.range).toEqual(parsed.elements["dyn"]?.props["fill"]?.range);
  });

  test("carries each prop's source range, which is the whole property", async () => {
    const { description, parsed } = await load();
    const { range } = editable(description.nodes["box"]?.props["fill"]);

    expect(parsed.files[range.file]?.slice(range.from, range.to)).toBe('fill: "#ff0000"');
  });

  test("an empty set of files describes nothing", async () => {
    const { description } = await load({ "scene.ts": "export default null;\n" });

    expect(description.root).toBe("");
    expect(description.nodes).toEqual({});
  });

  test("roots the tree at the scene's own root, even when a component's file comes first", async () => {
    const { description } = await load({ "card.ts": CARD, "scene.ts": SCENE });

    expect(description.root).toBe("all");
  });

  test("reads an Effect schema's JSON Schema, with the x-ui annotation it keeps", async () => {
    const effectCard = `import { Schema } from "effect";
import { component, group, rect, shape } from "svjeez";

const Props = Schema.Struct({
  label: Schema.String.annotate({ title: "Label", "x-ui": { control: "textarea" } }),
  size: Schema.Number,
});

const checked = Schema.toStandardSchemaV1(Props)["~standard"];

const props = {
  "~standard": {
    ...checked,
    jsonSchema: {
      input: () => {
        const { schema, definitions } = Schema.toJsonSchemaDocument(Props, {
          includeAnnotationKey: (key) => key === "x-ui",
        });

        return { ...schema, $defs: definitions };
      },
      output: () => ({}),
    },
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

    const source: Files = {
      "card.ts": effectCard,
      "scene.ts": SCENE.replace(
        'noteCard({ id: "one", label: "Hello", size: 4, extra: "x" })',
        'noteCard({ id: "one", label: "Hello", size: 4 })',
      ),
    };

    const parsed = await Effect.runPromise(parse(source));

    const program = await Effect.runPromise(
      compile(source, {
        entry: "scene.ts",
        modules: (name) => defaultAllowlist(name) || name === "effect",
      }).pipe(Effect.provide(BunRunner)),
    );

    const { nodes } = describe(parsed, program);
    const label = editable(nodes["one"]?.props["label"]);

    expect(label.schema).toMatchObject({
      type: "string",
      title: "Label",
      "x-ui": { control: "textarea" },
    });
    expect(editable(nodes["one"]?.props["size"]).schema).not.toHaveProperty("x-ui");
  });

  test("locate finds the node of every data-svz-id in the rendered SVG", async () => {
    const { parsed, program } = await load();

    const { svg } = await Effect.runPromise(program.render());
    const ids = [...svg.matchAll(/data-svz-id="([^"]+)"/g)].map((match) => match[1]!);

    expect(ids).toContain("one/note");
    expect(ids.length).toBeGreaterThan(3);

    for (const id of ids) {
      expect(locate(parsed, id), id).toBeDefined();
    }
  });
});
