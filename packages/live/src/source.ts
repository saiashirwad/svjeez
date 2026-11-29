import type { SyntaxNode, Tree } from "@lezer/common";
import { parser as js } from "@lezer/javascript";
import { Effect } from "effect";
import { ParseError } from "./schema.ts";
import { canonical, isRelative, resolveRelative } from "./paths.ts";
import { hash, isNumber, isString, unescape } from "./text.ts";
import type {
  Definition,
  Duplicate,
  Element,
  Id,
  LiteralKind,
  Parsed,
  Property,
  Ref,
} from "./types.ts";
import type { Files, Json, Range } from "./schema.ts";

const parser = js.configure({ dialect: "ts" });

/** A file's syntax tree. Lezer reads it; nothing runs. */
export const syntax = (text: string): Tree => parser.parse(text);

/**
 * Offsets of the line breaks inside a template literal or a multi-line string. The spaces after one are part of the
 * value, so a move that re-indents the text around them must leave them alone.
 */
export const verbatimBreaks = (text: string): ReadonlySet<number> => {
  const breaks = new Set<number>();

  syntax(text).iterate({
    enter: ({ name, from, to }) => {
      if (name !== "TemplateString" && name !== "String") {
        return;
      }

      for (
        let at = text.indexOf("\n", from);
        at !== -1 && at < to;
        at = text.indexOf("\n", at + 1)
      ) {
        breaks.add(at);
      }
    },
  });

  return breaks;
};

const COLOR = /^#(?:[0-9A-Fa-f]{3}|[0-9A-Fa-f]{6}|[0-9A-Fa-f]{8})$/;
const COMMENTS = new Set(["LineComment", "BlockComment"]);
const PUNCTUATION = new Set(["(", ")", ",", "[", "]", "{", "}"]);

export const textOf = (src: string, node: SyntaxNode | null | undefined) =>
  node ? src.slice(node.from, node.to) : "";

/** The children of a list, brackets, commas and comments left out. */
const items = (list: SyntaxNode): Array<SyntaxNode> => {
  const out: Array<SyntaxNode> = [];

  for (let at = list.firstChild; at; at = at.nextSibling) {
    if (!PUNCTUATION.has(at.name) && !COMMENTS.has(at.name) && at.name !== "Spread") {
      out.push(at);
    }
  }

  return out;
};

/** The items of an argument or array list, each with the `...` of a spread it starts with. */
export const listOf = (
  list: SyntaxNode,
): Array<{ readonly from: number; readonly to: number; readonly node: SyntaxNode }> => {
  const out: Array<{ readonly from: number; readonly to: number; readonly node: SyntaxNode }> = [];
  let spread: number | undefined;

  for (let at = list.firstChild; at; at = at.nextSibling) {
    if (at.name === "Spread") {
      spread = at.from;
    } else if (!PUNCTUATION.has(at.name) && !COMMENTS.has(at.name)) {
      out.push({ from: spread ?? at.from, to: at.to, node: at });
      spread = undefined;
    }
  }

  return out;
};

/** The items of an array literal, or undefined when it has a hole (`[1, , 3]`) or a spread, which no JSON value says. */
const arrayItems = (list: SyntaxNode): Array<SyntaxNode> | undefined => {
  const out: Array<SyntaxNode> = [];
  let wanted = true;

  for (let at = list.firstChild; at; at = at.nextSibling) {
    if (COMMENTS.has(at.name) || at.name === "[" || at.name === "]") {
      continue;
    }

    if (at.name === ",") {
      if (wanted) {
        return undefined;
      }
      wanted = true;
    } else if (at.name === "Spread") {
      return undefined;
    } else {
      out.push(at);
      wanted = false;
    }
  }

  return out;
};

export interface Literal {
  readonly value: Json;
  readonly lit: LiteralKind;
}

export const keyOf = (src: string, property: SyntaxNode): string | undefined => {
  const key = property.firstChild;

  if (key?.name === "PropertyDefinition") {
    return textOf(src, key);
  }

  if (key?.name === "String") {
    return unescape(textOf(src, key).slice(1, -1));
  }

  return key?.name === "Number" ? textOf(src, key) : undefined;
};

/** The JSON value a literal expression is written as, or undefined when it is not one. */
export const literalOf = (src: string, node: SyntaxNode): Literal | undefined => {
  switch (node.name) {
    case "String": {
      const value = unescape(textOf(src, node).slice(1, -1));

      return { value, lit: COLOR.test(value) ? "color" : "string" };
    }

    case "Number": {
      const value = Number(textOf(src, node).replaceAll("_", ""));

      return Number.isNaN(value) ? undefined : { value, lit: "number" };
    }

    case "UnaryExpression": {
      const sign = textOf(src, node.firstChild);
      const inner = node.lastChild;

      if ((sign !== "-" && sign !== "+") || inner?.name !== "Number") {
        return undefined;
      }
      const number = literalOf(src, inner);

      return number && isNumber(number.value)
        ? { value: sign === "-" ? -number.value : number.value, lit: "number" }
        : undefined;
    }

    case "BooleanLiteral":
      return { value: textOf(src, node) === "true", lit: "boolean" };
    case "null":
      return { value: null, lit: "null" };
    case "ParenthesizedExpression": {
      const inner = items(node)[0];

      return inner ? literalOf(src, inner) : undefined;
    }

    case "MemberExpression":
    case "CallExpression": {
      const text = textOf(src, node);

      return /^ease\.(?:linear|in|out|inOut|pop)$/.test(text) ||
        /^ease\.bezier\(\s*-?[\d.]+(?:\s*,\s*-?[\d.]+){3}\s*\)$/.test(text)
        ? { value: text, lit: "ease" }
        : undefined;
    }

    case "ArrayExpression": {
      const value: Array<Json> = [];
      const listed = arrayItems(node);

      if (!listed) {
        return undefined;
      }

      for (const item of listed) {
        const inner = literalOf(src, item);

        if (!inner) {
          return undefined;
        }
        value.push(inner.value);
      }

      return { value, lit: "json" };
    }

    case "ObjectExpression": {
      const entries: Array<[string, Json]> = [];

      for (const property of items(node)) {
        const key = property.name === "Property" ? keyOf(src, property) : undefined;
        const valueNode = property.lastChild;

        const inner =
          key !== undefined && valueNode && valueNode !== property.firstChild
            ? literalOf(src, valueNode)
            : undefined;

        if (key === undefined || !inner) {
          return undefined;
        }
        entries.push([key, inner.value]);
      }

      return { value: Object.fromEntries(entries), lit: "json" };
    }

    default:
      return undefined;
  }
};

const DEFAULT = "default";

/** What a `component(…)` call is bound to: the `const` it initialises, or `default` for `export default component(…)`. Undefined when the node is no such call or is bound to nothing. */
const bindingOf = (src: string, call: SyntaxNode | null | undefined): string | undefined => {
  if (call?.name !== "CallExpression" || textOf(src, call.firstChild) !== "component") {
    return undefined;
  }
  const { parent } = call;

  if (parent?.name === "VariableDeclaration") {
    const local = parent.getChild("VariableDefinition");

    return local ? textOf(src, local) : undefined;
  }

  return parent?.name === "ExportDeclaration" ? DEFAULT : undefined;
};

/** `file#binding` of the `component(…)` the node is written inside, or `""` for scene code. */
const scopeOf = (src: string, file: string, node: SyntaxNode): string => {
  for (let at = node.parent; at; at = at.parent) {
    const binding = bindingOf(src, at);

    if (binding !== undefined) {
      return `${file}#${binding}`;
    }
  }

  return "";
};

/** What a file says about the names its components go by, before any other file is read. */
interface Facts {
  /** The local names bound to a `component(…)`. */
  readonly components: Set<string>;
  /** What the file exports: the exported name, and the local name it stands for. */
  readonly exports: Map<string, string>;
  /** `import { imported as local } from "from"`. `imported` is `*` for a namespace and `default` for a default import. */
  readonly imports: Map<string, { readonly imported: string; readonly from: string }>;
}

/** Names imported by this module, including default, named, aliased and namespace imports. */
export const importsIn = (src: string, root: SyntaxNode): Facts["imports"] => {
  const imports: Facts["imports"] = new Map();
  for (let node = root.firstChild; node; node = node.nextSibling) {
    if (node.name !== "ImportDeclaration") {
      continue;
    }
    const from = node.getChild("String");
    const specifier = from ? unescape(textOf(src, from).slice(1, -1)) : undefined;

    if (specifier === undefined) {
      continue;
    }

    for (let at = node.firstChild; at; at = at.nextSibling) {
      if (at.name === "VariableDefinition" && at.prevSibling?.name !== "as") {
        imports.set(textOf(src, at), { imported: DEFAULT, from: specifier });
      }

      if (at.name === "Star") {
        const local = at.nextSibling?.nextSibling;

        if (local) {
          imports.set(textOf(src, local), { imported: "*", from: specifier });
        }
      }

      if (at.name !== "ImportGroup") {
        continue;
      }
      let imported: string | undefined;

      for (let name = at.firstChild; name; name = name.nextSibling) {
        if (name.name === "VariableName") {
          imported = textOf(src, name);
        } else if (name.name === "VariableDefinition") {
          imports.set(textOf(src, name), {
            imported: imported ?? textOf(src, name),
            from: specifier,
          });
          imported = undefined;
        }
      }
    }
  }
  return imports;
};

const factsOf = (src: string, root: SyntaxNode): Facts => {
  const facts: Facts = { components: new Set(), exports: new Map(), imports: importsIn(src, root) };

  const visit = (node: SyntaxNode) => {
    if (node.name === "VariableDeclaration") {
      const local = node.getChild("VariableDefinition");
      const binding = bindingOf(src, node.getChild("CallExpression"));

      if (local && binding !== undefined) {
        facts.components.add(binding);

        if (node.parent?.name === "ExportDeclaration") {
          facts.exports.set(textOf(src, local), textOf(src, local));
        }
      }
    } else if (node.name === "ExportDeclaration" && !node.getChild("from")) {
      const group = node.getChild("ExportGroup");

      if (group) {
        let names: Array<string> = [];

        const flush = () => {
          const [local, exported = local] = names;

          if (local !== undefined) {
            facts.exports.set(exported ?? local, local);
          }
          names = [];
        };

        for (let name = group.firstChild; name; name = name.nextSibling) {
          if (name.name === "VariableName") {
            names.push(textOf(src, name));
          } else if (name.name === ",") {
            flush();
          }
        }
        flush();
      } else if (node.getChild("default")) {
        const variable = node.getChild("VariableName");

        if (bindingOf(src, node.getChild("CallExpression")) !== undefined) {
          facts.components.add(DEFAULT);
          facts.exports.set(DEFAULT, DEFAULT);
        } else if (variable) {
          facts.exports.set(DEFAULT, textOf(src, variable));
        }
      }
    }
  };

  const cursor = root.cursor();

  do {
    visit(cursor.node);
  } while (cursor.next());

  return facts;
};

/** The names the functions around the node take as parameters, as `guest` in `({ guest }) => …`. */
const paramsAround = (src: string, node: SyntaxNode): ReadonlySet<string> => {
  const names = new Set<string>();

  for (let at = node.parent; at; at = at.parent) {
    const list = at.getChild("ParamList");

    if (!list) {
      continue;
    }
    list.cursor().iterate((inner) => {
      if (inner.name === "VariableDefinition") {
        names.add(src.slice(inner.from, inner.to));
      }
    });
  }

  return names;
};

const propertyOf = (
  src: string,
  file: string,
  property: SyntaxNode,
  params: ReadonlySet<string>,
): Property => {
  const range = { file, from: property.from, to: property.to };
  const text = textOf(src, property);
  const name = keyOf(src, property);

  if (name === undefined) {
    return { kind: "spread", name: "...", text, range };
  }
  const value = property.getChild(":") ? property.lastChild : undefined;
  const literal = value && literalOf(src, value);

  if (value && literal) {
    return {
      kind: "literal",
      name,
      ...literal,
      text: textOf(src, value),
      range,
      valueRange: { file, from: value.from, to: value.to },
    };
  }

  const read = value ? textOf(src, value) : text;

  const used = [...params].find((param) =>
    new RegExp(`(?<![\\w$.])${param.replaceAll("$", String.raw`\$`)}(?![\\w$])`).test(read),
  );

  return used === undefined
    ? { kind: "expression", name, text: read, range }
    : { kind: "param", name, text: read, range, param: used };
};

/** The props object a call opens with, when it opens with one. */
const propsObject = (call: SyntaxNode): SyntaxNode | undefined => {
  const args = call.getChild("ArgList");
  const first = args ? items(args)[0] : undefined;

  return first?.name === "ObjectExpression" ? first : undefined;
};

/** Whether a call takes props or children first (a lone child being a node call itself), which makes it a node of the scene's tree rather than a helper such as `rect(4, 4)`. */
const isNodeCall = (call: SyntaxNode): boolean => {
  const args = call.getChild("ArgList");
  const first = args ? items(args)[0] : undefined;

  return (
    first?.name === "ObjectExpression" ||
    first?.name === "ArrayExpression" ||
    (first?.name === "CallExpression" && isNodeCall(first))
  );
};

interface Found {
  readonly element: Omit<Element, "children" | "id" | "parent">;
  /** `from:to` of each enclosing call, nearest first. */
  readonly ancestors: ReadonlyArray<string>;
}

const lineCol = (text: string, offset: number) => {
  const before = text.slice(0, offset);

  return { line: before.split("\n").length, col: offset - before.lastIndexOf("\n") };
};

interface Read {
  readonly failure?: ParseError;
  readonly facts: Facts;
  /** The deepest nesting of node calls, ids or not. */
  readonly depth: number;
}

const parseFile = (
  file: string,
  src: string,
  tree: Tree,
  found: Array<Found>,
  refs: Array<Ref>,
): Read => {
  let failure: ParseError | undefined;
  let depth = 0;
  let deepest = 0;

  tree.iterate({
    leave: ({ node }) => {
      if (node.name === "CallExpression" && isNodeCall(node)) {
        depth--;
      }
    },
    enter: ({ node, type }) => {
      if (failure) {
        return false;
      }

      if (type.isError) {
        failure = new ParseError({
          file,
          ...lineCol(src, node.from),
          message: "This is not valid TypeScript.",
        });

        return false;
      }

      if (node.name !== "CallExpression") {
        return undefined;
      }
      const callee = textOf(src, node.firstChild);

      if (callee === "ref") {
        const arg = node.getChild("ArgList")?.firstChild?.nextSibling;

        if (arg?.name === "String") {
          refs.push({
            id: unescape(textOf(src, arg).slice(1, -1)),
            scope: scopeOf(src, file, node),
            range: { file, from: arg.from, to: arg.to },
          });
        }

        return undefined;
      }

      if (isNodeCall(node)) {
        deepest = Math.max(deepest, ++depth);
      }
      const object = propsObject(node);

      if (!object?.getChildren("Property").some((property) => keyOf(src, property) === "id")) {
        return undefined;
      }
      const params = paramsAround(src, node);
      const written = items(object).map((property) => propertyOf(src, file, property, params));
      const idProp = written.findLast((p) => p.name === "id");

      if (idProp?.kind !== "literal" || !isString(idProp.value)) {
        return undefined;
      }
      const lastSpread = written.findLastIndex((p) => p.kind === "spread");

      const properties = written.map((property, i): Property =>
        property.kind === "literal" && property.name !== "id" && i < lastSpread
          ? { kind: "spread", name: property.name, text: property.text, range: property.range }
          : property,
      );

      const props = Object.fromEntries(
        properties.flatMap((property) =>
          property.kind === "spread" && property.name === "..."
            ? []
            : [[property.name, property] as const],
        ),
      );

      const ancestors: Array<string> = [];

      for (let at = node.parent; at; at = at.parent) {
        if (at.name === "CallExpression") {
          ancestors.push(`${at.from}:${at.to}`);
        }
      }

      found.push({
        ancestors,
        element: {
          local: idProp.value,
          scope: scopeOf(src, file, node),
          component: callee,
          range: { file, from: node.from, to: node.to },
          idRange: idProp.valueRange,
          props,
          properties,
        },
      });

      return undefined;
    },
  });

  return { ...(failure && { failure }), facts: factsOf(src, tree.topNode), depth: deepest };
};

const fullId = (scope: string, local: string): Id => (scope ? `${scope}/${local}` : local);

/** What each called name stands for in each file, for the names of components: where it is defined, and the key of its export in `Program.components`. */
const definitionsOf = (
  files: ReadonlyMap<string, Facts>,
  tags: ReadonlyMap<string, ReadonlySet<string>>,
): Parsed["definitions"] => {
  const paths = new Map([...files.keys()].map((file) => [canonical(file), file] as const));

  const exported = (file: string, from: string, name: string): Definition => {
    const other = isRelative(from)
      ? paths.get(resolveRelative((path) => paths.has(path), canonical(file), from) ?? "")
      : undefined;

    if (other === undefined) {
      return { key: `${from}#${name}` };
    }
    const facts = files.get(other);
    const binding = facts?.exports.get(name);

    return {
      key: `${canonical(other)}#${name}`,
      ...(binding !== undefined &&
        facts?.components.has(binding) && { scope: `${other}#${binding}` }),
    };
  };

  return Object.fromEntries(
    [...tags].map(([file, used]) => {
      const facts = files.get(file);

      const found = [...used].flatMap((name): Array<[string, Definition]> => {
        const [head = "", member] = name.split(/\.(.*)/s);
        const space = member === undefined ? undefined : facts?.imports.get(head);

        if (space?.imported === "*" && member !== undefined) {
          return [[name, exported(file, space.from, member)]];
        }

        if (facts?.components.has(name)) {
          const exportedAs = [...facts.exports].find(([, local]) => local === name)?.[0] ?? name;

          return [[name, { key: `${canonical(file)}#${exportedAs}`, scope: `${file}#${name}` }]];
        }

        const use = facts?.imports.get(name);

        return use ? [[name, exported(file, use.from, use.imported)]] : [];
      });

      return [file, Object.fromEntries(found)] as const;
    }),
  );
};

/**
 * Read files into elements, props and refs. Lezer does the reading, so no code runs. An element is a call whose first
 * argument is an object literal with a literal `id`, as `shape({ id: "bg", ... })`; its id is `file#binding/id` inside a
 * `component(…)` bound to `binding` and just `id` in scene code. A prop is a literal (JSON, `ease.out`, a hex color) or
 * read-only: `param`, `expression` or `spread`.
 */
export const parse = (files: Files): Effect.Effect<Parsed, ParseError> =>
  parseTrees(files, (_file, src) => syntax(src));

/** Reuse a discovery pass's syntax trees when indexing the same files by id. */
export const parseTrees = (
  files: Files,
  treeOf: (file: string, src: string) => Tree,
): Effect.Effect<Parsed, ParseError> =>
  Effect.suspend(() => {
    const found: Array<Found> = [];
    const refs: Array<Ref> = [];
    const facts = new Map<string, Facts>();
    let maxDepth = 0;

    for (const [file, src] of Object.entries(files)) {
      const read = parseFile(file, src, treeOf(file, src), found, refs);

      if (read.failure) {
        return Effect.fail(read.failure);
      }
      facts.set(file, read.facts);
      maxDepth = Math.max(maxDepth, read.depth);
    }

    const owner = new Map<string, Id>();
    const rows = found.map((f) => ({ ...f, id: fullId(f.element.scope, f.element.local) }));

    for (const row of rows) {
      owner.set(
        `${row.element.range.file}:${row.element.range.from}:${row.element.range.to}`,
        row.id,
      );
    }
    const seen = new Map<Id, (typeof rows)[number]>();
    const duplicates: Array<Duplicate> = [];
    const kept: typeof rows = [];

    for (const row of rows) {
      const first = seen.get(row.id);

      if (first) {
        duplicates.push({ id: row.id, ranges: [first.element.range, row.element.range] });
      } else {
        seen.set(row.id, row);
        kept.push(row);
      }
    }

    const parentOf = (row: (typeof rows)[number]): Id | undefined => {
      for (const at of row.ancestors) {
        const id = owner.get(`${row.element.range.file}:${at}`);

        if (id !== undefined) {
          return id;
        }
      }

      return undefined;
    };

    const parents = new Map(kept.map((row) => [row.id, parentOf(row)] as const));
    const children = new Map<Id, Array<Id>>();

    for (const [id, parent] of parents) {
      if (parent !== undefined) {
        children.set(parent, [...(children.get(parent) ?? []), id]);
      }
    }

    const elements = Object.fromEntries(
      kept.map((row) => {
        const parent = parents.get(row.id);

        return [
          row.id,
          {
            ...row.element,
            id: row.id,
            ...(parent !== undefined && { parent }),
            children: children.get(row.id) ?? [],
          } satisfies Element,
        ] as const;
      }),
    );

    const tags = new Map<string, Set<string>>();

    for (const row of found) {
      const file = row.element.range.file;

      tags.set(file, (tags.get(file) ?? new Set()).add(row.element.component));
    }

    return Effect.succeed({
      files,
      maxDepth,
      definitions: definitionsOf(facts, tags),
      hashes: Object.fromEntries(Object.entries(files).map(([file, src]) => [file, hash(src)])),
      order: kept.map((row) => row.id),
      elements,
      refs,
      duplicates,
    });
  });

/** What the function an element calls stands for: the key of its component in `Program.components`, and the scope its elements' ids have when its source is among the files. */
export const definitionOf = (
  parsed: Parsed,
  element: Pick<Element, "component" | "range">,
): Definition | undefined => {
  const file = parsed.definitions[element.range.file];

  return file && Object.hasOwn(file, element.component) ? file[element.component] : undefined;
};

export const elementOf = (parsed: Parsed, id: Id): Element | undefined =>
  Object.hasOwn(parsed.elements, id) ? parsed.elements[id] : undefined;

/**
 * The elements an id written in `scope` walks through. `card1/note` is `card1`, then `note` inside the component
 * `card1` is an instance of (the element `NoteCard/note`), and so on through nested instances. The first segment
 * is looked up in `scope` before the scene, as core does. Undefined when a segment names no element.
 */
export const chainOf = (
  parsed: Parsed,
  scope: string,
  id: string,
): ReadonlyArray<Element> | undefined => {
  const [head = "", ...rest] = id.split("/");

  let current =
    (scope ? elementOf(parsed, `${scope}/${head}`) : undefined) ?? elementOf(parsed, head);

  if (!current) {
    return undefined;
  }

  const chain = [current];

  for (const segment of rest) {
    const inside: string | undefined = definitionOf(parsed, current)?.scope;

    current = inside === undefined ? undefined : elementOf(parsed, `${inside}/${segment}`);

    if (!current) {
      return undefined;
    }
    chain.push(current);
  }

  return chain;
};

/**
 * The source range of the element a rendered node came from. `svgId` is a `data-svz-id`: an element's id, or a
 * path through component instances (`card1/note`, the `note` inside the component `card1` is an instance of).
 * Undefined when a segment of the path names no element, rather than a guess at the last one.
 */
export const locate = (parsed: Parsed, svgId: string): Range | undefined =>
  (elementOf(parsed, svgId) ?? chainOf(parsed, "", svgId)?.at(-1))?.range;

/** The id of the innermost element that holds `offset` in `file`. */
export const elementAt = (parsed: Parsed, file: string, offset: number): Id | undefined => {
  const here = parsed.order
    .map((id) => elementOf(parsed, id))
    .filter((e) => e?.range.file === file);

  const smallest = (inside: (e: Element) => boolean) =>
    here
      .filter((e): e is Element => !!e && inside(e))
      .sort((a, b) => a.range.to - a.range.from - (b.range.to - b.range.from))[0];

  return (
    smallest((e) => e.range.from <= offset && offset < e.range.to) ??
    smallest((e) => e.range.from <= offset && offset <= e.range.to)
  )?.id;
};
