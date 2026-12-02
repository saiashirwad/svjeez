import { describe, expect, test } from "bun:test";
import { arrow, component, font, group, rect, ref, scene, shape, text } from "svjeez";
import type {
  ComponentIdentity,
  SceneElement,
  StandardJSONSchemaV1,
  StandardSchemaV1,
} from "svjeez";
import {
  componentMeta,
  emitSvg,
  isComponent,
  isStandardJsonSchema,
  SceneError,
} from "svjeez/render";
import type { Model } from "svjeez/render";
import { startTrace, stopTrace } from "../src/svg/traced";

import { fontFixture } from "../../../fixtures/fonts";

const mono = await font.load(fontFixture("SpaceMono-Regular"));

const made = (build: () => SceneElement): Model.Scene =>
  scene({ size: [300, 200], duration: 2, title: "Components" }, build);

const thrown = (build: () => void): SceneError => {
  try {
    build();
  } catch (error) {
    if (error instanceof SceneError) {
      return error;
    }
    throw error;
  }

  throw new Error("nothing was thrown");
};

const find = (node: Model.SceneNode, id: string): Model.SceneNode | undefined => {
  if (node.id === id) {
    return node;
  }

  return node.kind === "group"
    ? node.children.map((child) => find(child, id)).find((found) => found !== undefined)
    : undefined;
};

const ids = (node: Model.SceneNode): Array<string> => [
  ...(node.id === undefined ? [] : [node.id]),
  ...(node.kind === "group" ? node.children.flatMap(ids) : []),
];

const links = (node: Model.SceneNode): Array<Model.SceneNode> => [
  ...(node.key.endsWith("link") ? [node] : []),
  ...(node.kind === "group" ? node.children.flatMap(links) : []),
];

interface Card {
  readonly title: string;
  readonly width: number;
}

interface CardInput {
  readonly title?: string;
  readonly width?: number;
}

const isText = (value: string | number | undefined): value is string =>
  value !== undefined && `${value}` === value;

/** A hand-written Standard Schema (and Standard JSON Schema) for { title: string, width?: number }. */
const cardSchema: StandardSchemaV1<CardInput, Card> & StandardJSONSchemaV1<CardInput, Card> = {
  "~standard": {
    version: 1,
    vendor: "test",
    validate: (value) => {
      const given: Readonly<Record<string, string | number | undefined>> = Object.fromEntries(
        Object.entries(value ?? {}),
      );

      const { title, width = 80 } = given;

      if (!isText(title)) {
        return { issues: [{ message: "title is required", path: ["title"] }] };
      }

      if (width !== 80 && !Number.isFinite(width)) {
        return { issues: [{ message: "width must be a number", path: [{ key: "width" }] }] };
      }

      return { value: { title, width: Number(width) } };
    },
    jsonSchema: {
      input: () => ({ type: "object", required: ["title"] }),
      output: () => ({ type: "object", required: ["title", "width"] }),
    },
  },
};

const NoteCard = component({
  name: "NoteCard",
  props: cardSchema,
  render: ({ title, width }) =>
    group([
      shape({ id: "box", geometry: rect(width, 20), fill: "#cccccc" }),
      text({ id: "note", font: mono, size: 10, fill: "#000000" }, title),
    ]),
});

const PlainPlainFunctionComponentsKeepWorking = function Plain(): SceneElement {
  throw new Error("boom");
};

describe("component()", () => {
  test("registers its name and props schema, and returns a SceneElement", () => {
    const meta = componentMeta(NoteCard);

    expect(meta?.name).toBe("NoteCard");
    expect(meta?.props).toBe(cardSchema);
    expect(isComponent(NoteCard)).toBe(true);
    expect(isComponent(group)).toBe(false);
    expect(componentMeta(group)).toBeUndefined();
    expect(NoteCard({ title: "hi" }).type).toBe("group");
  });

  test("props are optional: a component with none takes only children and an id", () => {
    const Frame = component({
      name: "Frame",
      render: (_props, children) => group(children),
    });

    const meta = componentMeta(Frame);

    expect(meta?.name).toBe("Frame");
    expect(meta && "props" in meta).toBe(false);

    const model = made(() =>
      Frame({ id: "frame" }, [shape({ id: "dot", geometry: rect(4, 4), fill: "#000000" })]),
    );

    expect(ids(model.root)).toEqual(["frame", "dot"]);
  });

  test("render gets the schema's output: defaults are applied, children are passed", () => {
    let seen: Card | undefined;

    const Probe = component({
      name: "Probe",
      props: cardSchema,
      render: (props, children) => {
        seen = { title: props.title, width: props.width };

        return group(children);
      },
    });

    made(() => Probe({ title: "x" }, [shape({ geometry: rect(1, 1), fill: "#000000" })]));

    expect(seen).toEqual({ title: "x", width: 80 });
  });

  test("render is never given id or key", () => {
    let given: Array<string> = [];

    const Probe = component({
      name: "Probe",
      render: (props) => {
        given = Object.keys(props);

        return group();
      },
    });

    made(() => Probe({ id: "p", key: "k" }));

    expect(given).toEqual([]);
  });

  test("props the schema rejects throw a SceneError that names the component and the prop", () => {
    startTrace({ within: import.meta.dir });

    try {
      const error = thrown(() => made(() => NoteCard({ width: 1 })));

      expect(error.problem).toContain("NoteCard() got props its schema rejects");
      expect(error.problem).toContain("title: title is required");
      expect(error.node).toBe("NoteCard()");
      expect(error.source?.line).toBeGreaterThan(0);
    } finally {
      stopTrace();
    }
  });

  test("an issue path can be a { key } segment", () => {
    const error = thrown(() => made(() => NoteCard({ title: "t", width: Number.NaN })));

    expect(error.problem).toContain("width: width must be a number");
  });

  test("an asynchronous schema is refused", () => {
    const later: StandardSchemaV1<Record<string, never>, Record<string, never>> = {
      "~standard": { version: 1, vendor: "test", validate: async () => ({ value: {} }) },
    };

    const Slow = component({ name: "Slow", props: later, render: () => group() });

    expect(thrown(() => made(() => Slow())).problem).toContain("validates asynchronously");
  });

  test("an empty name is refused", () => {
    expect(thrown(() => component({ name: "", render: () => group() })).problem).toContain(
      "needs a name",
    );
  });

  test("exposes Standard JSON Schema to a host, and tells it from a plain Standard Schema", () => {
    const meta = componentMeta(NoteCard);

    expect(meta?.props && isStandardJsonSchema(meta.props)).toBe(true);

    const plain: StandardSchemaV1 = {
      "~standard": { version: 1, vendor: "test", validate: (value) => ({ value }) },
    };

    expect(isStandardJsonSchema(plain)).toBe(false);

    if (meta?.props && isStandardJsonSchema(meta.props)) {
      expect(meta.props["~standard"].jsonSchema.input({ target: "draft-2020-12" })).toEqual({
        type: "object",
        required: ["title"],
      });
    }
  });

  test("its registered name is used in errors even when the function's own name is lost", () => {
    startTrace({ within: import.meta.dir });

    try {
      const holder = {
        a: component({
          name: "Minified",
          render: (): SceneElement => {
            throw new Error("boom");
          },
        }),
      };

      expect(holder.a.name).not.toBe("Minified");

      const error = thrown(() => made(() => holder.a()));

      expect(error.node).toBe("Minified()");
    } finally {
      stopTrace();
    }
  });

  test("plain function helpers keep working without registering component metadata", () => {
    const error = thrown(() => made(() => PlainPlainFunctionComponentsKeepWorking()));

    expect(error.problem).toBe("boom");
    expect(componentMeta(PlainPlainFunctionComponentsKeepWorking)).toBeUndefined();
  });
});

describe("arguments", () => {
  test("with two arguments the first is props, even when it has a type field", () => {
    let seen: unknown;

    const Probe = component<{ type: string }>({
      name: "Probe",
      props: {
        "~standard": {
          version: 1,
          vendor: "test",
          validate: (value) =>
            typeof value === "object" &&
            value !== null &&
            "type" in value &&
            typeof value.type === "string"
              ? { value: { type: value.type } }
              : { issues: [{ message: "type is required" }] },
        },
      },
      render: (props) => {
        seen = props;

        return group([]);
      },
    });

    made(() => Probe({ type: "text", id: "example" }, shape({ geometry: rect(4, 4) })));

    expect(seen).toEqual({ type: "text" });
  });
});

describe("key", () => {
  test("a component keeps the key it is given, so a list of one component has distinct keys", () => {
    const Card = component({
      name: "Card",
      render: () => shape({ geometry: rect(2, 2), fill: "#000000" }),
    });

    const model = made(() => group([1, 2].map((i) => Card({ key: `c${i}` }))));

    const keys = model.root.kind === "group" ? model.root.children.map((child) => child.key) : [];

    expect(keys.map((key) => key.split("/").pop())).toEqual(["c1", "c2"]);
  });
});

const PlainAPlainFunctionComponentTakesAnIdFoundBy = ({ id }: ComponentIdentity): SceneElement =>
  group({ id }, [shape({ geometry: rect(4, 4), fill: "#000000" })]);

const WrapAPlainFunctionThatForwardsItsIdUnderA = ({
  id,
}: {
  readonly id?: string;
}): SceneElement => shape({ id, geometry: rect(4, 4), fill: "#000000" });

const keysOfKeyedRegisteredComponentsThatReturnNodesWithTheirOwn = (
  order: ReadonlyArray<string>,
): Array<string> => {
  const Item = component({
    name: "Item",
    render: () => shape({ id: "dot", geometry: rect(4, 4), fill: "#000000" }),
  });
  const model = made(() => group(order.map((name) => Item({ key: name, id: name }))));

  return model.root.kind === "group" ? model.root.children.map((child) => child.key) : [];
};

const WrapAFunctionComponentThatHandsItsIdToA = ({ id }: { readonly id?: string }): SceneElement =>
  shape({ id, geometry: rect(2, 2), fill: "#000000" });

describe("id", () => {
  test("a plain function component takes an id, found by ref and written to the svg", () => {
    const model = made(() =>
      group([
        PlainAPlainFunctionComponentTakesAnIdFoundBy({ id: "p" }),
        arrow({ key: "link", from: ref("p").right, to: [100, 20], stroke: { paint: "#000000" } }),
      ]),
    );

    expect(ids(model.root)).toEqual(["p"]);
    expect(emitSvg(model, { ids: true })).toContain('data-svz-id="p"');
  });

  test("reaches the node, and a plain scene has none", () => {
    const model = made(() =>
      group([
        shape({ id: "dot", geometry: rect(4, 4), fill: "#000000" }),
        shape({ geometry: rect(4, 4), fill: "#000000" }),
      ]),
    );

    expect(ids(model.root)).toEqual(["dot"]);
  });

  test("scopes ids by the components they sit in, and composes down a path", () => {
    const Inner = component({
      name: "Inner",
      render: () => text({ id: "label", font: mono, size: 10, fill: "#000000" }, "in"),
    });

    const Outer = component({
      name: "Outer",
      render: () => group([Inner({ id: "b" })]),
    });

    const model = made(() =>
      group([
        NoteCard({ id: "card1", title: "hi" }),
        NoteCard({ id: "card2", title: "yo" }),
        Outer({ id: "a" }),
        text({ id: "note", font: mono, size: 10, fill: "#000000" }, "top"),
      ]),
    );

    expect(ids(model.root)).toEqual([
      "card1",
      "card1/box",
      "card1/note",
      "card2",
      "card2/box",
      "card2/note",
      "a",
      "a/b",
      "a/b/label",
      "note",
    ]);
  });

  test("a plain function that forwards its id under a registered component is not scoped twice", () => {
    const Outer = component({
      name: "Outer",
      render: () => group([WrapAPlainFunctionThatForwardsItsIdUnderA({ id: "w" })]),
    });

    const model = made(() => Outer({ id: "outer" }));

    expect(ids(model.root)).toEqual(["outer", "outer/w"]);
  });

  test("keyed registered components that return nodes with their own ids keep their keys when reordered", () => {
    expect(
      keysOfKeyedRegisteredComponentsThatReturnNodesWithTheirOwn(["a", "b"]).map((key) =>
        key.split("/").pop(),
      ),
    ).toEqual(["a", "b"]);
    expect(
      keysOfKeyedRegisteredComponentsThatReturnNodesWithTheirOwn(["b", "a"]).map((key) =>
        key.split("/").pop(),
      ),
    ).toEqual(["b", "a"]);
  });

  test("a component with no id leaves the ids inside it unscoped", () => {
    const model = made(() => NoteCard({ title: "hi" }));

    expect(ids(model.root)).toEqual(["box", "note"]);
  });

  test("a component's id lands on the node it renders, or on a group around a fragment", () => {
    const One = component({
      name: "One",
      render: () => shape({ geometry: rect(2, 2), fill: "#000000" }),
    });

    const Two = component({
      name: "Two",
      render: () => [
        shape({ geometry: rect(2, 2), fill: "#000000" }),
        shape({ geometry: rect(2, 2), fill: "#000000" }),
      ],
    });

    const model = made(() => group([One({ id: "one" }), Two({ id: "two" })]));

    expect(find(model.root, "one")?.kind).toBe("shape");

    const two = find(model.root, "two");

    expect(two?.kind).toBe("group");
    expect(two?.kind === "group" && two.children.length).toBe(2);
  });

  test("a function component that hands its id to a node is not scoped twice", () => {
    const model = made(() =>
      group([
        NoteCard({ id: "c", title: "t" }),
        WrapAFunctionComponentThatHandsItsIdToA({ id: "w" }),
      ]),
    );

    expect(ids(model.root)).toEqual(["c", "c/box", "c/note", "w"]);
  });

  test("an id is one word: a slash or nothing is refused", () => {
    expect(
      thrown(() => made(() => shape({ id: "a/b", geometry: rect(2, 2), fill: "#000000" }))).problem,
    ).toContain("An id is one word");

    expect(
      thrown(() => made(() => shape({ id: "", geometry: rect(2, 2), fill: "#000000" }))).problem,
    ).toContain("An id is one word");
  });

  test("two nodes with one id in a scope throw, listing both places; nothing is renamed", () => {
    const box = { geometry: rect(2, 2), fill: "#000000" } as const;

    startTrace({ within: import.meta.dir });

    try {
      const error = thrown(() =>
        made(() => group([shape({ id: "dup", ...box }), shape({ id: "dup", ...box })])),
      );

      expect(error.problem).toContain('Two nodes have the id "dup"');
      expect(error.problem).toMatch(/component\.test\.ts:\d+:\d+/);
    } finally {
      stopTrace();
    }
  });

  test("two components with one id collide, but the same inner id under different ones does not", () => {
    expect(() =>
      made(() => group([NoteCard({ id: "c", title: "a" }), NoteCard({ id: "c", title: "b" })])),
    ).toThrow(/Two nodes have the id "c"/);

    expect(() =>
      made(() => group([NoteCard({ id: "c1", title: "a" }), NoteCard({ id: "c2", title: "b" })])),
    ).not.toThrow();
  });

  test("the same id twice inside one component collides under its path", () => {
    const Twice = component({
      name: "Twice",
      render: () =>
        group([
          shape({ id: "x", geometry: rect(2, 2), fill: "#000000" }),
          shape({ id: "x", geometry: rect(2, 2), fill: "#000000" }),
        ]),
    });

    expect(() => made(() => Twice({ id: "t" }))).toThrow(/Two nodes have the id "t\/x"/);
  });
});

describe('ref("id")', () => {
  test("anchors an arrow to nodes by id, as an anonymous ref would", () => {
    const byId = made(() =>
      group([
        shape({
          id: "name",
          geometry: rect(20, 20),
          at: [10, 10],
          fill: "#000000",
        }),
        shape({
          id: "note",
          geometry: rect(20, 20),
          at: [150, 10],
          fill: "#000000",
        }),
        arrow({
          key: "link",
          from: ref("name").right,
          to: ref("note").left,
          stroke: { paint: "#000000" },
        }),
      ]),
    );

    const byRef = made(() => {
      const [name, note] = [ref(), ref()];

      return group([
        shape({
          ref: name,
          geometry: rect(20, 20),
          at: [10, 10],
          fill: "#000000",
        }),
        shape({
          ref: note,
          geometry: rect(20, 20),
          at: [150, 10],
          fill: "#000000",
        }),
        arrow({ key: "link", from: name.right, to: note.left, stroke: { paint: "#000000" } }),
      ]);
    });

    expect(links(byId.root)[0]?.box).toEqual(links(byRef.root)[0]?.box);
    expect(links(byId.root)[0]?.box.width).toBeGreaterThan(100);
  });

  test("finds a scoped id by its full path", () => {
    const model = made(() =>
      group([
        NoteCard({ id: "card1", title: "hi" }),
        shape({
          id: "other",
          geometry: rect(20, 20),
          at: [200, 10],
          fill: "#000000",
        }),
        arrow({
          key: "link",
          from: ref("card1/box").right,
          to: ref("other").left,
          stroke: { paint: "#000000" },
        }),
      ]),
    );

    const near = made(() =>
      group([
        NoteCard({ id: "card1", title: "hi" }),
        shape({
          id: "other",
          geometry: rect(20, 20),
          at: [200, 10],
          fill: "#000000",
        }),
        arrow({
          key: "link",
          from: ref("card1/note").right,
          to: ref("other").left,
          stroke: { paint: "#000000" },
        }),
      ]),
    );

    expect(links(model.root)[0]?.box.x).not.toBe(links(near.root)[0]?.box.x);
    expect(links(model.root)[0]?.box.x).toBeGreaterThan(70);
  });

  test("inside a component, a bare id finds the node in the component's own scope first", () => {
    const Pair = component({
      name: "Pair",
      render: () =>
        group([
          shape({
            id: "a",
            geometry: rect(10, 10),
            at: [0, 0],
            fill: "#000000",
          }),
          shape({
            id: "b",
            geometry: rect(10, 10),
            at: [100, 0],
            fill: "#000000",
          }),
          arrow({
            key: "link",
            from: ref("a").right,
            to: ref("b").left,
            stroke: { paint: "#000000" },
          }),
        ]),
    });

    const model = made(() =>
      group([
        shape({
          id: "a",
          geometry: rect(10, 10),
          at: [250, 150],
          fill: "#000000",
        }),
        Pair({ id: "p1" }),
        group({ at: [0, 100], anchor: "top-left" }, [Pair({ id: "p2" })]),
      ]),
    );

    const found = links(model.root);

    expect(found.length).toBe(2);

    for (const edge of found) {
      expect(edge.box.width).toBeGreaterThan(85);
      expect(edge.box.width).toBeLessThan(100);
    }
  });

  test("ref() with no id is still an anonymous ref given to one node", () => {
    const model = made(() => {
      const card = ref();

      return group([
        shape({
          ref: card,
          geometry: rect(20, 20),
          at: [10, 10],
          fill: "#000000",
        }),
        arrow({ key: "link", from: card.right, to: [100, 20], stroke: { paint: "#000000" } }),
      ]);
    });

    expect(links(model.root)[0]?.box.x).toBeGreaterThan(25);
  });

  test("a ref to an id nobody has throws, naming the id and the ids that exist", () => {
    const error = thrown(() =>
      made(() =>
        group([
          shape({
            id: "here",
            geometry: rect(20, 20),
            at: [10, 10],
            fill: "#000000",
          }),
          arrow({
            key: "link",
            from: ref("missing").right,
            to: [100, 20],
            stroke: { paint: "#000000" },
          }),
        ]),
      ),
    );

    expect(error.problem).toContain('ref("missing").right names the id "missing"');
    expect(error.problem).toContain('"here"');
  });

  test("a scene with no ids at all says so", () => {
    const error = thrown(() =>
      made(() =>
        group([
          arrow({
            key: "link",
            from: ref("nope").right,
            to: [100, 20],
            stroke: { paint: "#000000" },
          }),
        ]),
      ),
    );

    expect(error.problem).toContain("No node has an id");
  });

  test("an empty or malformed id is refused", () => {
    expect(thrown(() => ref("")).problem).toContain("ref() needs an id");
    expect(thrown(() => ref("a//b")).problem).toContain("ref() needs an id");
  });

  test("ref(id) can't be given to a node as ref={…}", () => {
    const error = thrown(() =>
      made(() => shape({ ref: ref("x"), geometry: rect(2, 2), fill: "#000000" })),
    );

    expect(error.problem).toContain('ref("id") finds a node by its id');
  });
});

describe("emitSvg ids", () => {
  const model = made(() =>
    group([
      NoteCard({ id: "card1", title: "hi" }),
      group({ id: "solo" }, [shape({ geometry: rect(4, 4), fill: "#000000" })]),
      shape({ geometry: rect(4, 4), fill: "#111111" }),
    ]),
  );

  test("writes data-svz-id on every node with an id when asked", () => {
    const out = emitSvg(model, { ids: true });

    for (const id of ["card1", "card1/box", "card1/note", "solo"]) {
      expect(out).toContain(`data-svz-id="${id}"`);
    }
    expect(out.match(/data-svz-id=/g)?.length).toBe(4);
  });

  test("keeps a group that has an id even when it holds one child", () => {
    expect(emitSvg(model, { ids: true })).toMatch(/<g[^>]*data-svz-id="solo"/);
  });

  test("writes none by default, and a scene with no ids is unchanged by asking", () => {
    expect(emitSvg(model)).not.toContain("data-svz-id");
    expect(emitSvg(model, { ids: false })).toBe(emitSvg(model));

    const bare = made(() => group([shape({ geometry: rect(4, 4), fill: "#000000" })]));

    expect(emitSvg(bare, { ids: true })).toBe(emitSvg(bare));
  });

  test("works alongside sources", () => {
    const out = emitSvg(model, { ids: true, sources: true });

    expect(out).toContain('data-svz-id="card1/box"');
    expect(out).toContain("data-key=");
  });
});
