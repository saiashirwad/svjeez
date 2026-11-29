import { describe, expect, test } from "bun:test";
import { Effect } from "effect";
import {
  describe as describeScene,
  DuplicateId,
  edit,
  elementAt,
  elementOf,
  InvalidValue,
  locate,
  NotEditable,
  parse,
  ParseError,
  StaleSource,
  UnknownId,
} from "../src/index.ts";
import type { Edit, Files, Parsed, Program } from "../src/index.ts";

const scene = `import { arrow, ease, group, ref, scene, shape, text } from "svjeez";

// A comment that must survive.
export default scene({ size: [420, 560] }, ({ guest }) =>
  group({ id: "card" }, [
    shape({ id: "bg",   fill: "#fff",  width: 300 }),
    text({ id: "name", text: guest.name, ease: ease.out, bold: true }, "Hello"),
    group({ id: "box" }, [
      shape({
        id: "inner",
        width: 10,
        height: 20,
      }),
    ]),
    arrow({ id: "arrow", from: ref("name"), to: ref("box/inner"), ...rest, label: compute(1) }),
  ]),
);
`;

const files: Files = { "scene.ts": scene };

const read = (f: Files = files): Parsed => Effect.runSync(parse(f));
const run = (edits: ReadonlyArray<Edit>, f: Files = files) => Effect.runSync(edit(read(f), edits));

const fail = (edits: ReadonlyArray<Edit>, f: Files = files) =>
  Effect.runSync(Effect.flip(edit(read(f), edits)));

const text = (edits: ReadonlyArray<Edit>, f: Files = files) => run(edits, f).files["scene.ts"]!;

const written = (value: string) => text([{ op: "set", target: "bg", prop: "label", value }]);

const roundTrip = (value: string) => {
  const out = written(value);
  const prop = elementOf(read({ "scene.ts": out }), "bg")?.props["label"];

  expect(prop?.kind === "literal" && prop.value).toBe(value);

  return out;
};

const insertCircle = (id: string): Edit => ({
  op: "insert",
  parent: "card",
  at: 0,
  element: { component: "circle", id },
});

const insert = (component: string, id: string, from: string, parent = "card"): Edit => ({
  op: "insert",
  parent,
  at: 0,
  element: { component, id, from },
});

/** The file left after removing `target` from the children `list` of a one-line `group`. */
const removed = (target: string, list: string) =>
  text([{ op: "remove", target }], { "scene.ts": `group({ id: "all" }, ${list});\n` });

const sourceOf = (change: { readonly files: Files }, file: string) => change.files[file]!;

const define = (file: string) => `import { component, text } from "svjeez";

export const card = component({
  name: "Card",
  render: () => text({ id: "title", content: "${file}" }),
});
`;

const one = (props: string): Files => ({
  "scene.ts": `import { group, scene, shape } from "svjeez";

export default scene({ size: [10, 10] }, () =>
  group({ id: "all" }, [
    shape({ id: "s", ${props} }),
  ]),
);
`,
});

describe("parse", () => {
  test("lists elements, ids and their tree", () => {
    const parsed = read();

    expect(parsed.order).toEqual(["card", "bg", "name", "box", "inner", "arrow"]);
    expect(elementOf(parsed, "card")?.children).toEqual(["bg", "name", "box", "arrow"]);
    expect(elementOf(parsed, "inner")?.parent).toBe("box");
    expect(elementOf(parsed, "name")?.component).toBe("text");
  });

  test("reads literal props and marks the rest read-only", () => {
    const { props } = elementOf(read(), "name")!;

    expect(props["bold"]).toMatchObject({ kind: "literal", lit: "boolean", value: true });
    expect(props["ease"]).toMatchObject({ kind: "literal", lit: "ease", value: "ease.out" });
    expect(props["text"]).toMatchObject({ kind: "param", param: "guest", text: "guest.name" });
    expect(elementOf(read(), "bg")?.props["fill"]).toMatchObject({ lit: "color", value: "#fff" });
    expect(elementOf(read(), "arrow")?.props["label"]).toMatchObject({ kind: "expression" });
    expect(elementOf(read(), "arrow")?.properties.map((p) => p.kind)).toContain("spread");
  });

  test("collects refs and file hashes", () => {
    const parsed = read();

    expect(parsed.refs.map((r) => r.id)).toEqual(["name", "box/inner"]);
    expect(parsed.hashes["scene.ts"]).toMatch(/^[0-9a-f]{8}$/);
  });

  test("scopes ids inside component definitions and reports duplicates", () => {
    const parsed = read({
      "a.ts": `export const card = component({ name: "NoteCard", render: () => text({ id: "note" }) });
export default scene({}, () => group({ id: "a" }, [shape({ id: "x" }), shape({ id: "x" }), text({ id: "note" })]));`,
    });

    expect(parsed.order).toContain("a.ts#card/note");
    expect(parsed.order).toContain("note");
    expect(parsed.duplicates.map((d) => d.id)).toEqual(["x"]);
  });

  test("fails on source that is not TypeScript, JSX included", () => {
    const error = Effect.runSync(Effect.flip(parse({ "x.ts": "const = <A" })));
    const jsx = Effect.runSync(Effect.flip(parse({ "x.ts": `export default <A id="a" />;` })));

    expect(error).toBeInstanceOf(ParseError);
    expect(jsx).toBeInstanceOf(ParseError);
  });

  test("never mistakes __proto__ keys in literals for a prototype", () => {
    const parsed = read({ "x.ts": `const s = a({ id: "a", v: { "__proto__": 1 } });` });
    const value = elementOf(parsed, "a")?.props["v"];

    expect(value?.kind === "literal" && JSON.stringify(value.value)).toBe('{"__proto__":1}');
  });
});

describe("edit", () => {
  test("no edits reprints every byte", () => {
    expect(run([]).files).toEqual(files);
    expect(run([]).diff).toBe("");
  });

  test("set changes only the value", () => {
    const out = text([{ op: "set", target: "bg", prop: "width", value: 320 }]);

    expect(out).toBe(scene.replace("width: 300", "width: 320"));
    expect(run([{ op: "set", target: "bg", prop: "width", value: 320 }]).diff).toContain(
      '+    shape({ id: "bg",   fill: "#fff",  width: 320 }),',
    );
  });

  test("set rewrites the value and keeps an ease curve a curve", () => {
    expect(text([{ op: "set", target: "bg", prop: "fill", value: "#000" }])).toContain(
      'fill: "#000",  width',
    );
    expect(text([{ op: "set", target: "name", prop: "bold", value: false }])).toContain(
      "bold: false }",
    );
    expect(text([{ op: "set", target: "name", prop: "ease", value: "ease.inOut" }])).toContain(
      "ease: ease.inOut,",
    );
  });

  test("set adds a prop, on its own line when the object is multi-line", () => {
    expect(text([{ op: "set", target: "bg", prop: "opacity", value: 0.5 }])).toContain(
      "width: 300, opacity: 0.5 }),",
    );
    expect(text([{ op: "set", target: "inner", prop: "x", value: [1, 2] }])).toContain(
      "        height: 20,\n        x: [1, 2],\n      }),",
    );
  });

  test("unset removes the property and the comma before it", () => {
    expect(text([{ op: "unset", target: "bg", prop: "fill" }])).toBe(
      scene.replace(',   fill: "#fff"', ""),
    );
    expect(text([{ op: "unset", target: "bg", prop: "nothing" }])).toBe(scene);
  });

  test("edits apply in order, each against the last", () => {
    const out = text([
      { op: "set", target: "bg", prop: "width", value: 1 },
      { op: "set", target: "bg", prop: "width", value: 22 },
      { op: "set", target: "bg", prop: "height", value: 3 },
    ]);

    expect(out).toContain("width: 22, height: 3 }),");
  });

  describe("escaping", () => {
    test("plain text is a JS string", () => {
      expect(written("Save drafts")).toContain('label: "Save drafts" }),');
    });

    test.each([
      ['say "hi"', "quotes"],
      ["line\nbreak", "newlines"],
      ["a { b } c", "braces"],
      ["<script>alert(1)</script>", "script tags"],
      ["Tom & Jerry &amp; co", "ampersands"],
      [String.raw`back\slash \n`, "backslashes"],
      ["tab\tand \u2028 sep", "control characters"],
    ])("%s (%s) reads back as written", (value) => {
      const out = roundTrip(value);

      expect(out).not.toContain("<script>");
      expect(out).not.toContain("\n    label");
    });

    test("writes markup characters as escapes and leaves a lone quote alone", () => {
      expect(written("a & b")).toContain(String.raw`label: "a \u0026 b"`);
      expect(written("it's")).toContain(`label: "it's"`);
    });
  });

  describe("insert", () => {
    test("before a child, after a child and at the end", () => {
      const at0 = text([
        {
          op: "insert",
          parent: "card",
          at: 0,
          element: { component: "circle", id: "dot", props: { r: 4 } },
        },
      ]);

      expect(at0).toContain(
        '  group({ id: "card" }, [\n    circle({ id: "dot", r: 4 }),\n    shape({ id: "bg"',
      );

      const after = text([
        {
          op: "insert",
          parent: "card",
          at: { after: "bg" },
          element: { component: "circle", id: "dot" },
        },
      ]);

      expect(after).toContain('width: 300 }),\n    circle({ id: "dot" }),\n    text({ id: "name"');

      const end = text([
        { op: "insert", parent: "card", at: 4, element: { component: "circle", id: "dot" } },
      ]);

      expect(end).toContain('label: compute(1) }),\n    circle({ id: "dot" }),\n  ]),');
    });

    test("into a call with no children gives it a children array", () => {
      const out = text([
        { op: "insert", parent: "bg", at: 0, element: { component: "circle", id: "dot" } },
      ]);

      expect(out).toContain(
        'shape({ id: "bg",   fill: "#fff",  width: 300 }, [\n      circle({ id: "dot" }),\n    ]),',
      );
      expect(read({ "scene.ts": out }).elements["dot"]?.parent).toBe("bg");
    });

    test("refuses an id already used, a bad name and prototype props", () => {
      const props = JSON.parse('{"__proto__":1}');

      expect(fail([insertCircle("bg")])).toBeInstanceOf(DuplicateId);
      expect(fail([insertCircle("a b")])).toBeInstanceOf(InvalidValue);
      expect(
        fail([
          { op: "insert", parent: "card", at: 0, element: { component: "circle", id: "z", props } },
        ]),
      ).toBeInstanceOf(InvalidValue);
    });
  });

  describe("insert with from", () => {
    test("adds the import at the top, once", () => {
      const out = text([
        insert("circle", "dot", "svjeez-shapes"),
        insert("circle", "dot2", "svjeez-shapes"),
      ]);

      expect(out).toStartWith(`import { circle } from "svjeez-shapes";\n${scene.split("\n")[0]}\n`);
      expect(out.match(/import \{ circle \}/g)).toHaveLength(1);
    });

    test("leaves a name the file already imports, and starts a file with no imports", () => {
      expect(text([insert("shape", "dot", "x")])).not.toContain('from "x"');
      expect(
        text([insert("circle", "dot", "lib", "n")], { "scene.ts": 'group({ id: "n" }, []);\n' }),
      ).toBe(
        'import { circle } from "lib";\ngroup({ id: "n" }, [\n  circle({ id: "dot" }),\n]);\n',
      );
    });
  });

  test("replaceFile swaps or creates a file", () => {
    const out = run([{ op: "replaceFile", file: "new.ts", text: "x" }]);

    expect(out.files["new.ts"]).toBe("x");
    expect(out.files["scene.ts"]).toBe(scene);
  });

  test("remove drops the element, its comma and its lines", () => {
    const out = text([{ op: "remove", target: "box" }]);

    expect(out).toBe(scene.replace(/ {4}group\(\{ id: "box" \}, \[[\s\S]*?\n {4}\]\),\n/, ""));
    expect(fail([{ op: "remove", target: "card" }])).toBeInstanceOf(InvalidValue);
  });

  test("remove on one line takes the comma that parts it from a neighbour", () => {
    expect(removed("a", '[a({ id: "a" }), b({ id: "b" })]')).toBe(
      'group({ id: "all" }, [b({ id: "b" })]);\n',
    );
    expect(removed("b", '[a({ id: "a" }), b({ id: "b" })]')).toBe(
      'group({ id: "all" }, [a({ id: "a" })]);\n',
    );
    expect(removed("a", '[a({ id: "a" }),]')).toBe('group({ id: "all" }, []);\n');
    expect(removed("a", 'a({ id: "a" })')).toBe('group({ id: "all" });\n');
  });

  test("remove refuses an element that is not an item of a list", () => {
    const error = fail([{ op: "remove", target: "a" }], {
      "scene.ts": 'group({ id: "all" }, [show && a({ id: "a" })]);\n',
    });

    expect(error).toBeInstanceOf(InvalidValue);
  });

  describe("move", () => {
    test("keeps a multi-line element's indentation", () => {
      const out = text([{ op: "move", target: "inner", parent: "card", at: 0 }]);

      expect(out).toContain(
        'group({ id: "card" }, [\n    shape({\n      id: "inner",\n      width: 10,\n      height: 20,\n    }),\n    shape({ id: "bg"',
      );
      expect(read({ "scene.ts": out }).elements["inner"]?.parent).toBe("card");
    });

    test("re-indents when it goes deeper", () => {
      const out = text([{ op: "move", target: "bg", parent: "box", at: { after: "inner" } }]);

      expect(out).toContain(
        '        height: 20,\n      }),\n      shape({ id: "bg",   fill: "#fff",  width: 300 }),\n    ]),',
      );
      expect(out).not.toContain('group({ id: "card" }, [\n    shape({ id: "bg"');
    });

    test("moves a multi-line element deeper and back to the same text", () => {
      const down = text([{ op: "move", target: "inner", parent: "card", at: { after: "arrow" } }]);

      const back = text([{ op: "move", target: "inner", parent: "box", at: 0 }], {
        "scene.ts": down,
      });

      expect(back).toBe(scene);
    });

    test("refuses a cycle and an unknown anchor", () => {
      expect(fail([{ op: "move", target: "box", parent: "inner", at: 0 }])).toBeInstanceOf(
        InvalidValue,
      );
      expect(
        fail([{ op: "move", target: "bg", parent: "box", at: { after: "nope" } }]),
      ).toBeInstanceOf(UnknownId);
    });
  });

  describe("rename", () => {
    test("renames the id and every ref to it or below it", () => {
      const out = text([{ op: "rename", target: "box", to: "group" }]);

      expect(out).toContain('group({ id: "group" }, [');
      expect(out).toContain('to: ref("group/inner")');
      expect(out).toContain('from: ref("name")');
      expect(out).toBe(
        scene.replace('id: "box"', 'id: "group"').replace("box/inner", "group/inner"),
      );
    });

    test('rewrites ref("old") exactly', () => {
      expect(text([{ op: "rename", target: "name", to: "title" }])).toContain('from: ref("title")');
    });

    test("refuses an existing id", () => {
      expect(fail([{ op: "rename", target: "bg", to: "name" }])).toBeInstanceOf(DuplicateId);
    });

    test("renaming to itself changes nothing", () => {
      expect(text([{ op: "rename", target: "bg", to: "bg" }])).toBe(scene);
    });
  });

  describe("refusals", () => {
    test("param, expression and spread props are not editable", () => {
      const param = fail([{ op: "set", target: "name", prop: "text", value: "x" }]);
      const label = fail([{ op: "set", target: "arrow", prop: "label", value: "x" }]);
      const unset = fail([{ op: "unset", target: "arrow", prop: "from" }]);
      const spread = fail([{ op: "set", target: "arrow", prop: "...rest", value: 1 }]);

      expect(param).toBeInstanceOf(NotEditable);
      expect(param).toMatchObject({ reason: "param", prop: "text" });
      expect(label).toBeInstanceOf(NotEditable);
      expect(label).toMatchObject({ reason: "expression" });
      expect(unset).toBeInstanceOf(NotEditable);
      expect(unset).toMatchObject({ reason: "expression" });
      expect(spread).toBeInstanceOf(NotEditable);
      expect(spread).toMatchObject({ reason: "spread" });
    });

    test("prototype keys are refused as props and inside values", () => {
      for (const prop of ["__proto__", "constructor", "prototype"]) {
        expect(fail([{ op: "set", target: "bg", prop, value: 1 }])).toBeInstanceOf(InvalidValue);
      }
      const value = JSON.parse('{"a":{"__proto__":{"x":1}}}');

      expect(fail([{ op: "set", target: "bg", prop: "p", value }])).toBeInstanceOf(InvalidValue);
      expect(
        fail([{ op: "set", target: "bg", prop: "p", value: { constructor: 1 } }]),
      ).toBeInstanceOf(InvalidValue);
    });

    test("unknown ids, non-finite numbers and id edits", () => {
      const unknown = fail([{ op: "set", target: "nope", prop: "x", value: 1 }]);

      expect(unknown).toBeInstanceOf(UnknownId);
      expect(unknown).toMatchObject({ target: "nope" });
      expect(fail([{ op: "set", target: "bg", prop: "x", value: Number.NaN }])).toBeInstanceOf(
        InvalidValue,
      );
      expect(fail([{ op: "set", target: "bg", prop: "id", value: "z" }])).toBeInstanceOf(
        InvalidValue,
      );
      expect(fail([{ op: "set", target: "toString", prop: "x", value: 1 }])).toBeInstanceOf(
        UnknownId,
      );
    });

    test("a stale source is refused", () => {
      const error = Effect.runSync(
        Effect.flip(edit(read(), [], { "scene.ts": `${scene}// changed\n` })),
      );

      expect(error).toBeInstanceOf(StaleSource);
    });
  });
});

describe("locate and elementAt", () => {
  const parsed = read();

  test("locate returns an element's range", () => {
    const range = locate(parsed, "inner")!;

    expect(scene.slice(range.from, range.to)).toStartWith('shape({\n        id: "inner"');
    expect(locate(parsed, "nope")).toBeUndefined();
  });

  test("locate does not guess the last segment of a path whose instance does not exist", () => {
    expect(locate(parsed, "card1/inner")).toBeUndefined();
    expect(locate(parsed, "box/nope")).toBeUndefined();
  });

  test("elementAt finds the innermost element", () => {
    expect(elementAt(parsed, "scene.ts", scene.indexOf("height: 20"))).toBe("inner");
    expect(elementAt(parsed, "scene.ts", scene.indexOf("Hello"))).toBe("name");
    expect(elementAt(parsed, "scene.ts", scene.indexOf('group({ id: "card"') + 2)).toBe("card");
    expect(elementAt(parsed, "scene.ts", 3)).toBeUndefined();
    expect(elementAt(parsed, "other.ts", 100)).toBeUndefined();
  });
});

describe("component instances", () => {
  const card = `import { component, group, rect, ref, shape } from "svjeez";

export const noteCard = component({
  name: "NoteCard",
  render: () =>
    group({ id: "back" }, [
      shape({ id: "note", geometry: rect(4, 4), fill: "#000000" }),
      shape({ id: "mark", geometry: rect(1, 1), fill: ref("note") }),
    ]),
});
`;

  const main = `import { arrow, group, rect, ref, scene, shape } from "svjeez";
import { noteCard } from "./card.ts";

export default scene({ size: [200, 100], duration: 1, title: "T" }, () =>
  group({ id: "all" }, [
    noteCard({ id: "card1" }),
    shape({ id: "note", geometry: rect(9, 9), fill: "#ffffff" }),
    arrow({ id: "a", from: ref("card1/note"), to: ref("note") }),
  ]),
);
`;

  const both: Files = { "scene.ts": main, "card.ts": card };

  test("locate resolves an instance path through the instance's component, not a scene element of the same name", () => {
    const parsed = read(both);

    expect(locate(parsed, "card1/note")).toEqual(elementOf(parsed, "card.ts#noteCard/note")!.range);
    expect(locate(parsed, "note")).toEqual(elementOf(parsed, "note")!.range);
  });

  test("locate follows nested instances", () => {
    const outer = `import { component, group } from "svjeez";
import { noteCard } from "./card.ts";

export const board = component({
  name: "Board",
  render: () => group({ id: "grid" }, [noteCard({ id: "slot" })]),
});
`;

    const nested: Files = {
      ...both,
      "board.ts": outer,
      "scene.ts": main
        .replace('noteCard({ id: "card1" })', 'board({ id: "b" })')
        .replace('import { noteCard } from "./card.ts"', 'import { board } from "./board.ts"'),
    };

    const parsed = read(nested);

    expect(locate(parsed, "b/slot/note")).toEqual(
      elementOf(parsed, "card.ts#noteCard/note")!.range,
    );
  });

  test("renaming inside a component also rewrites instance-path refs to it", () => {
    const change = run([{ op: "rename", target: "card.ts#noteCard/note", to: "body" }], both);

    expect(sourceOf(change, "card.ts")).toContain('id: "body"');
    expect(sourceOf(change, "card.ts")).toContain('ref("body")');
    expect(sourceOf(change, "scene.ts")).toContain('ref("card1/body")');
    expect(sourceOf(change, "scene.ts")).toContain('to: ref("note")');
  });

  test("renaming a scene element leaves a same-named ref inside a component alone", () => {
    const change = run([{ op: "rename", target: "note", to: "paper" }], both);

    expect(sourceOf(change, "scene.ts")).toContain('to: ref("paper")');
    expect(sourceOf(change, "scene.ts")).toContain('from: ref("card1/note")');
    expect(sourceOf(change, "card.ts")).toContain('ref("note")');
  });
});

describe("edits that go wrong", () => {
  const twice: Files = {
    "scene.ts": `import { group, rect, scene, shape } from "svjeez";

export default scene({ size: [10, 10], duration: 1, title: "T" }, () =>
  group({ id: "all" }, [
    shape({ id: "dup", geometry: rect(1, 1), fill: "#000000" }),
    shape({ id: "dup", geometry: rect(2, 2), fill: "#111111" }),
  ]),
);
`,
  };

  test("an edit that names a duplicated id fails with both ranges instead of editing the first", () => {
    const error = fail([{ op: "set", target: "dup", prop: "fill", value: "#ffffff" }], twice);

    expect(error).toBeInstanceOf(DuplicateId);

    if (error._tag === "DuplicateId") {
      expect(error.id).toBe("dup");
      expect(error.ranges).toHaveLength(2);
    }
  });

  test("insert and move at a position past the end or before the start fail", () => {
    for (const at of [99, -1]) {
      const insertError = fail([
        { op: "insert", parent: "card", at, element: { component: "shape", id: "x" } },
      ]);

      const moveError = fail([{ op: "move", target: "bg", parent: "card", at }]);

      expect(insertError).toBeInstanceOf(InvalidValue);
      expect(moveError).toBeInstanceOf(InvalidValue);
    }
  });
});

describe("component identity", () => {
  const card = `import { component, group, rect, shape } from "svjeez";

export const noteCard = component({
  name: "StableA",
  render: () => group({ id: "back" }, [shape({ id: "note", geometry: rect(4, 4), fill: "#000000" })]),
});

export default component({ name: "StableD", render: () => group({ id: "d" }) });
`;

  const main = `import { component, group, scene } from "svjeez";
import { noteCard as alias } from "./card.ts";
import third from "./card.ts";
import * as cards from "./card.ts";

const local = component({
  name: "StableB",
  render: () => group({ id: "inside" }),
});

export default scene({ size: [200, 100], duration: 1, title: "T" }, () =>
  group({ id: "all" }, [
    alias({ id: "one" }),
    local({ id: "two" }),
    third({ id: "three" }),
    cards.noteCard({ id: "four" }),
  ]),
);
`;

  const parsed = read({ "scene.ts": main, "card.ts": card });

  const program: Program = {
    render: () => Effect.succeed({ svg: "", warnings: [] }),
    components: {
      "/card.ts#noteCard": { jsonSchema: { properties: { label: { type: "string" } } } },
    },
    params: {},
  };

  test("maps a called name to the component it stands for, whatever it is called there", () => {
    expect(parsed.definitions["scene.ts"]).toEqual({
      alias: { key: "/card.ts#noteCard", scope: "card.ts#noteCard" },
      local: { key: "/scene.ts#local", scope: "scene.ts#local" },
      third: { key: "/card.ts#default", scope: "card.ts#default" },
      "cards.noteCard": { key: "/card.ts#noteCard", scope: "card.ts#noteCard" },
      group: { key: "svjeez#group" },
    });
  });

  test("locate follows an instance path through the registered name, not the call", () => {
    const note = elementOf(parsed, "card.ts#noteCard/note")!.range;

    expect(locate(parsed, "one/note")).toEqual(note);
    expect(locate(parsed, "four/note")).toEqual(note);
    expect(locate(parsed, "two/inside")).toEqual(elementOf(parsed, "scene.ts#local/inside")!.range);
  });

  test("locate returns nothing for an instance that does not exist, even if the last segment does", () => {
    expect(locate(parsed, "unknown/note")).toBeUndefined();
    expect(locate(parsed, "one/missing")).toBeUndefined();
  });

  test("describe keeps the call as written, names the definition and reads its schema", () => {
    const description = describeScene(parsed, program);

    expect(description.nodes["one"]?.component).toBe("alias");
    expect(description.nodes["one"]?.definition).toBe("/card.ts#noteCard");
    expect(description.nodes["two"]?.definition).toBe("/scene.ts#local");
  });
});

describe("two components with one name", () => {
  const parsed = read({
    "a.ts": define("a"),
    "b.ts": define("b"),
    "scene.ts": `import { group, scene } from "svjeez";
import { card as a } from "./a.ts";
import { card as b } from "./b.ts";

export default scene({ size: [10, 10], duration: 1, title: "T" }, () =>
  group({ id: "all" }, [a({ id: "one", label: "x" }), b({ id: "two", label: "y" })]),
);
`,
  });

  const program: Program = {
    render: () => Effect.succeed({ svg: "", warnings: [] }),
    components: {
      "/a.ts#card": { jsonSchema: { properties: { label: { title: "from a" } } } },
      "/b.ts#card": { jsonSchema: { properties: { label: { title: "from b" } } } },
    },
    params: {},
  };

  test("lists both elements, each under its own file", () => {
    expect(parsed.order).toEqual(["a.ts#card/title", "b.ts#card/title", "all", "one", "two"]);
  });

  test("each is edited on its own", () => {
    const changed = Effect.runSync(
      edit(parsed, [{ op: "set", target: "b.ts#card/title", prop: "content", value: "changed" }]),
    );

    expect(changed.files["a.ts"]).toContain('content: "a"');
    expect(changed.files["b.ts"]).toContain('content: "changed"');
  });

  test("each gets its own schema", () => {
    const { nodes } = describeScene(parsed, program);

    expect(nodes["one"]?.props["label"]).toMatchObject({ schema: { title: "from a" } });
    expect(nodes["two"]?.props["label"]).toMatchObject({ schema: { title: "from b" } });
  });

  test("locate resolves both instance paths", () => {
    expect(locate(parsed, "one/title")).toEqual(elementOf(parsed, "a.ts#card/title")!.range);
    expect(locate(parsed, "two/title")).toEqual(elementOf(parsed, "b.ts#card/title")!.range);
  });
});

describe("renaming", () => {
  const card = `import { component, group, rect, ref, shape } from "svjeez";

export const noteCard = component({
  name: "NoteCard",
  render: () =>
    group({ id: "back" }, [
      shape({ id: "body", geometry: rect(4, 4), fill: "#000000" }),
      shape({ id: "mark", geometry: rect(1, 1), fill: ref("note") }),
    ]),
});
`;

  const main = `import { group, rect, scene, shape } from "svjeez";
import { noteCard } from "./card.ts";

export default scene({ size: [200, 100], duration: 1, title: "T" }, () =>
  group({ id: "all" }, [
    noteCard({ id: "card1" }),
    shape({ id: "note", geometry: rect(9, 9), fill: "#ffffff" }),
  ]),
);
`;

  const both: Files = { "scene.ts": main, "card.ts": card };

  test("refuses a rename that a component's own element of that name would shadow", () => {
    const error = fail([{ op: "rename", target: "note", to: "body" }], both);

    expect(error).toBeInstanceOf(InvalidValue);

    if (error._tag === "InvalidValue") {
      expect(error.prop).toBe("id");
      expect(error.issue).toContain('ref("note")');
      expect(error.issue).toContain('"body"');
    }
  });

  test("still renames a scene element to a name no component has", () => {
    const changed = run([{ op: "rename", target: "note", to: "paper" }], both);

    expect(changed.files["card.ts"]).toContain('ref("paper")');
  });

  test("writes a rewritten ref as a string, so a quote in the untouched suffix still parses", () => {
    const source = String.raw`import { arrow, group, ref, scene } from "svjeez";

export default scene({ size: [10, 10] }, () =>
  group({ id: "box" }, [arrow({ id: "a", from: ref('box/in"ner'), to: ref("box/it's") })]),
);
`;

    const changed = run([{ op: "rename", target: "box", to: "crate" }], { "scene.ts": source });
    const out = changed.files["scene.ts"]!;

    expect(out).toContain(String.raw`ref("crate/in\"ner")`);
    expect(out).toContain(`ref("crate/it's")`);
    expect(() => read({ "scene.ts": out })).not.toThrow();
  });
});

describe("placing elements", () => {
  const wrapped = `import { group, rect, scene, shape } from "svjeez";

export default scene({ size: [10, 10] }, () =>
  group({ id: "all" }, [
    group([
      shape({ id: "inner", geometry: rect(1, 1) }),
    ]),
  ]),
);
`;

  test("insert at 0 goes directly inside the named parent, beside an id-less wrapper", () => {
    const changed = run(
      [{ op: "insert", parent: "all", at: 0, element: { component: "shape", id: "first" } }],
      { "scene.ts": wrapped },
    );

    const out = changed.files["scene.ts"]!;
    const parsed = read({ "scene.ts": out });

    expect(out).toContain('group({ id: "all" }, [\n    shape({ id: "first" }),\n    group([');
    expect(parsed.elements["first"]?.parent).toBe("all");
  });

  test("insert after a child that sits in a wrapper goes after the wrapper", () => {
    const out = text(
      [
        {
          op: "insert",
          parent: "all",
          at: { after: "inner" },
          element: { component: "shape", id: "next" },
        },
      ],
      { "scene.ts": wrapped },
    );

    expect(out).toContain('    ]),\n    shape({ id: "next" }),\n  ]),');
  });

  test("moving an only child to its own position changes nothing", () => {
    const only = `import { group, scene, shape } from "svjeez";

export default scene({ size: [10, 10] }, () =>
  group({ id: "all" }, [
    shape({ id: "a" }),
  ]),
);
`;

    const changed = run([{ op: "move", target: "a", parent: "all", at: 0 }], { "scene.ts": only });

    expect(changed.files["scene.ts"]).toBe(only);
    expect(changed.diff).toBe("");
  });

  test("moving after the element it already follows changes nothing", () => {
    const changed = run([{ op: "move", target: "bg", parent: "card", at: 0 }]);

    expect(changed.files["scene.ts"]).toBe(scene);

    const after = run([{ op: "move", target: "name", parent: "card", at: { after: "bg" } }]);

    expect(after.files["scene.ts"]).toBe(scene);
  });

  test("a move leaves the spaces inside a template literal as they were", () => {
    const source = `import { group, scene, shape, text } from "svjeez";

export default scene({ size: [10, 10] }, () =>
  group({ id: "all" }, [
    text({ id: "t", text: \`line one
      line two
        line three\` }),
    shape({ id: "s" }),
  ]),
);
`;

    const out = text([{ op: "move", target: "t", parent: "all", at: { after: "s" } }], {
      "scene.ts": source,
    });

    expect(out).toContain("line one\n      line two\n        line three`");
    expect(out.indexOf('id: "s"')).toBeLessThan(out.indexOf('id: "t"'));
  });
});

describe("props in effective order", () => {
  test("the last of two ids is the one the object takes", () => {
    const parsed = read({
      "scene.ts": `export default shape({ id: "a", id: computed });\n`,
    });

    expect(parsed.order).toEqual([]);
    expect(
      read({ "scene.ts": `export default shape({ id: computed, id: "a" });\n` }).order,
    ).toEqual(["a"]);
  });

  test("a literal before a later spread is read-only, one after it is not", () => {
    const parsed = read(one('fill: "#ffffff", ...rest, stroke: "#000000"'));
    const props = elementOf(parsed, "s")!.props;

    expect(props["fill"]).toMatchObject({ kind: "spread" });
    expect(props["stroke"]).toMatchObject({ kind: "literal" });

    const error = Effect.runSync(
      Effect.flip(edit(parsed, [{ op: "set", target: "s", prop: "fill", value: "#111111" }])),
    );

    expect(error).toBeInstanceOf(NotEditable);
    expect(error).toMatchObject({ reason: "spread" });
  });

  test("a computed key may name any prop, so it reads as a spread", () => {
    const props = elementOf(read(one('fill: "#ffffff", [name]: 1')), "s")!.props;

    expect(props["fill"]).toMatchObject({ kind: "spread" });
  });

  test("a shorthand or a method is an expression", () => {
    const props = elementOf(read(one("fill, size() { return 1; }")), "s")!.props;

    expect(props["fill"]).toMatchObject({ kind: "expression", text: "fill" });
    expect(props["size"]).toMatchObject({ kind: "expression" });
  });

  test("a sparse array or a spread in an array is an expression, not JSON", () => {
    for (const written of ["[1, , 3]", "[, 1]", "[1, ...more]", "{ a: 1, ...more }"]) {
      const parsed = read(one(`size: ${written}`));

      expect(elementOf(parsed, "s")!.props["size"], written).toMatchObject({ kind: "expression" });
    }

    expect(elementOf(read(one("size: [1, 2, ]")), "s")!.props["size"]).toMatchObject({
      kind: "literal",
      value: [1, 2],
    });
  });

  test("a string prop reads its escapes as JS does", () => {
    const parsed = read(one(String.raw`text: "a b \x41 \"q\""`));

    expect(elementOf(parsed, "s")!.props["text"]).toMatchObject({ value: 'a b A "q"' });
  });

  test("a prop named like a prototype key stays an own property", () => {
    const props = elementOf(read(one('__proto__: "x", constructor: "y"')), "s")!.props;

    expect(Object.getPrototypeOf(props)).toBe(Object.prototype);
    expect(Object.hasOwn(props, "__proto__")).toBe(true);
    expect(props["constructor"]).toMatchObject({ kind: "literal", value: "y" });
  });
});

describe("syntax depth", () => {
  test("counts nested node calls with no id, and not helper calls", () => {
    const parsed = read({
      "scene.ts": `export default a({ id: "a" }, [b([c([d({ id: "d", geometry: rect(1, 1) })])])]);\n`,
    });

    expect(parsed.maxDepth).toBe(4);
  });

  test("a lone child written without an array counts like one in an array", () => {
    const nested = read({
      "scene.ts": `export default a({ id: "a" }, group(group(shape({ id: "d", geometry: rect(1, 1) }))));\n`,
    });
    const listed = read({
      "scene.ts": `export default a({ id: "a" }, [group([group([shape({ id: "d", geometry: rect(1, 1) })])])]);\n`,
    });

    expect(nested.maxDepth).toBe(4);
    expect(nested.maxDepth).toBe(listed.maxDepth);
    expect(read({ "scene.ts": `export const x = group(rect(4, 4));\n` }).maxDepth).toBe(0);
  });
});

describe("edit against a full snapshot", () => {
  const two: Files = { "scene.ts": scene, "other.ts": "export const x = 1;\n" };

  test("refuses a snapshot that deleted a file the edits were planned against", () => {
    const { "other.ts": _, ...without } = two;

    const error = Effect.runSync(
      Effect.flip(edit(read(two), [{ op: "set", target: "bg", prop: "width", value: 1 }], without)),
    );

    expect(error).toBeInstanceOf(StaleSource);
    expect(error).toMatchObject({ file: "other.ts", actual: "" });
  });

  test("refuses a snapshot that added a file", () => {
    const error = Effect.runSync(
      Effect.flip(edit(read(files), [{ op: "set", target: "bg", prop: "width", value: 1 }], two)),
    );

    expect(error).toBeInstanceOf(StaleSource);
    expect(error).toMatchObject({ file: "other.ts", expected: "" });
  });

  test("lets an identical snapshot through", () => {
    expect(
      Effect.runSync(edit(read(two), [{ op: "set", target: "bg", prop: "width", value: 1 }], two))
        .files["scene.ts"],
    ).toContain("width: 1 }");
  });
});

describe("edits that keep what is written", () => {
  test("the first child goes in beside a comment in an empty children array", () => {
    const out = text([insert("shape", "kid", "x", "p")], {
      "scene.ts": 'group({ id: "p" }, [/* preserve */]);\n',
    });

    expect(out).toContain("/* preserve */");
    expect(elementOf(read({ "scene.ts": out }), "kid")).toBeDefined();
  });

  test("a parenthesized or single-quoted id renames cleanly", () => {
    for (const written of ['("a")', "'a'", '( "a" )']) {
      const out = text([{ op: "rename", target: "a", to: "b" }], {
        "scene.ts": `group({ id: ${written} });\n`,
      });

      expect(elementOf(read({ "scene.ts": out }), "b")).toBeDefined();
    }
  });

  test("setting a parenthesized string prop rewrites it", () => {
    const out = text([{ op: "set", target: "a", prop: "label", value: "z" }], {
      "scene.ts": 'group({ id: "a", label: ("y") });\n',
    });

    expect(elementOf(read({ "scene.ts": out }), "a")?.props["label"]).toMatchObject({ value: "z" });
  });
});
