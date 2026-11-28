import type { SyntaxNode } from "@lezer/common";
import { Effect } from "effect";
import { DuplicateId, InvalidValue, NotEditable, StaleSource, UnknownId } from "./errors.ts";
import type { EditError } from "./errors.ts";
import { chainOf, elementOf, listOf, parse, syntax, verbatimBreaks } from "./source.ts";
import { hash, jsString, PROTOTYPE_KEYS, unified, valueText } from "./text.ts";
import type {
  Change,
  Edit,
  Element,
  Files,
  Id,
  Json,
  Parsed,
  Position,
  Property,
  Ref,
} from "./types.ts";

interface TextEdit {
  readonly file: string;
  readonly from: number;
  readonly to: number;
  readonly text: string;
}

const PROP = /^[A-Za-z_$][\w$]*$/;
const COMPONENT = /^[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*$/;
const LOCAL_ID = /^[A-Za-z0-9_-]+$/;

const applyText = (files: Files, edits: ReadonlyArray<TextEdit>): Files => {
  const out = new Map(Object.entries(files));
  const sorted = [...edits].sort((a, b) => b.from - a.from);

  sorted.forEach((later, i) => {
    const earlier = sorted[i + 1];

    if (earlier && earlier.file === later.file && earlier.to > later.from) {
      throw new Error(`Two edits overlap in ${later.file}, at ${later.from}.`);
    }
  });

  for (const { file, from, to, text } of sorted) {
    const src = out.get(file) ?? "";

    out.set(file, src.slice(0, from) + text + src.slice(to));
  }

  return Object.fromEntries(out);
};

const isAfter = (at: Position): at is { readonly after: Id } => typeof at === "object";

const src = (parsed: Parsed, file: string) => parsed.files[file] ?? "";

const lineStart = (text: string, offset: number) => text.lastIndexOf("\n", offset - 1) + 1;

const indentAt = (text: string, offset: number) => {
  return /^[ \t]*/.exec(text.slice(lineStart(text, offset)))?.[0] ?? "";
};

/** Whether only whitespace sits between the start of the line and `offset`. */
const startsLine = (text: string, offset: number) =>
  /^[ \t]*$/.test(text.slice(lineStart(text, offset), offset));

const own = (props: Readonly<Record<string, Property>>, name: string): Property | undefined =>
  Object.hasOwn(props, name) ? props[name] : undefined;

/** Changes every line after the first, except the ones that begin inside a template literal or a string. */
const eachLine = (text: string, change: (line: string) => string) => {
  const verbatim = verbatimBreaks(text);
  let start = 0;

  return text
    .split("\n")
    .map((line, i) => {
      const at = start;

      start += line.length + 1;

      return i > 0 && !verbatim.has(at - 1) ? change(line) : line;
    })
    .join("\n");
};

/** The lines after the first lose `indent`, so the text can be placed at any depth. */
const dedent = (text: string, indent: string) =>
  eachLine(text, (line) => (line.startsWith(indent) ? line.slice(indent.length) : line));

/** The lines after the first gain `indent`; blank lines stay blank. */
const reindent = (text: string, indent: string) =>
  eachLine(text, (line) => (line ? indent + line : line));

/** The call an element is, in its file's syntax tree. */
const callOf = (parsed: Parsed, el: Element): SyntaxNode | undefined => {
  const { file, from, to } = el.range;

  for (
    let at: SyntaxNode | null = syntax(src(parsed, file)).resolveInner(from, 1);
    at;
    at = at.parent
  ) {
    if (at.name === "CallExpression" && at.from === from && at.to === to) {
      return at;
    }
  }

  return undefined;
};

const need = (parsed: Parsed, target: Id): Effect.Effect<Element, UnknownId | DuplicateId> => {
  const twice = parsed.duplicates.find((d) => d.id === target);

  if (twice) {
    return Effect.fail(new DuplicateId({ id: twice.id, ranges: twice.ranges }));
  }
  const found = elementOf(parsed, target);

  return found ? Effect.succeed(found) : Effect.fail(new UnknownId({ target }));
};

const checkProp = (target: Id, prop: string): Effect.Effect<void, InvalidValue | NotEditable> => {
  if (prop.startsWith("...")) {
    return Effect.fail(new NotEditable({ target, prop, reason: "spread" }));
  }

  if (PROTOTYPE_KEYS.has(prop)) {
    return Effect.fail(
      new InvalidValue({ target, prop, issue: `the prop name "${prop}" is not allowed` }),
    );
  }

  if (!PROP.test(prop)) {
    return Effect.fail(new InvalidValue({ target, prop, issue: "this is not a prop name" }));
  }

  if (prop === "id") {
    return Effect.fail(new InvalidValue({ target, prop, issue: 'use "rename" to change an id' }));
  }

  return Effect.void;
};

const written = (target: Id, prop: string, value: Json, previous?: Property) => {
  const out = valueText(value, previous);

  return "issue" in out
    ? Effect.fail(new InvalidValue({ target, prop, issue: out.issue }))
    : Effect.succeed(out.text);
};

/** A new property goes after the last one, on its own line when that one is. */
const addProperty = (parsed: Parsed, el: Element, text: string): TextEdit => {
  const file = el.range.file;
  const code = src(parsed, file);
  const last = el.properties.at(-1) ?? { range: el.idRange };

  return {
    file,
    from: last.range.to,
    to: last.range.to,
    text: startsLine(code, last.range.from)
      ? `,\n${indentAt(code, last.range.from)}${text}`
      : `, ${text}`,
  };
};

const setProp = (parsed: Parsed, e: Extract<Edit, { op: "set" }>) =>
  Effect.gen(function* () {
    const el = yield* need(parsed, e.target);

    yield* checkProp(e.target, e.prop);
    const existing = own(el.props, e.prop);

    if (existing && existing.kind !== "literal") {
      return yield* Effect.fail(
        new NotEditable({ target: e.target, prop: e.prop, reason: existing.kind }),
      );
    }
    const value = yield* written(e.target, e.prop, e.value, existing);

    return applyText(parsed.files, [
      existing
        ? { ...existing.valueRange, text: value }
        : addProperty(parsed, el, `${e.prop}: ${value}`),
    ]);
  });

const unsetProp = (parsed: Parsed, e: Extract<Edit, { op: "unset" }>) =>
  Effect.gen(function* () {
    const el = yield* need(parsed, e.target);

    yield* checkProp(e.target, e.prop);
    const existing = own(el.props, e.prop);

    if (!existing) {
      return parsed.files;
    }

    if (existing.kind !== "literal") {
      return yield* Effect.fail(
        new NotEditable({ target: e.target, prop: e.prop, reason: existing.kind }),
      );
    }
    const index = el.properties.indexOf(existing);
    const before = el.properties[index - 1];
    const after = el.properties[index + 1];

    return applyText(parsed.files, [
      {
        file: el.range.file,
        from: before ? before.range.to : existing.range.from,
        to: before || !after ? existing.range.to : after.range.from,
        text: "",
      },
    ]);
  });

const elementText = (
  component: string,
  id: string,
  props: Readonly<Record<string, Json>>,
  target: Id,
) =>
  Effect.gen(function* () {
    const parts = [`id: "${id}"`];

    for (const [prop, value] of Object.entries(props)) {
      yield* checkProp(target, prop);
      parts.push(`${prop}: ${yield* written(target, prop, value)}`);
    }

    return `${component}({ ${parts.join(", ")} })`;
  });

/**
 * The edits that put `text` (written for column 0) among `parent`'s children at `at`. The children are the call's
 * second argument: an array gets a new item, a single child becomes an array of two, and a call with none gets one.
 */
const place = (
  parsed: Parsed,
  parent: Element,
  at: Position,
  text: string,
  moving?: Id,
): Effect.Effect<ReadonlyArray<TextEdit>, UnknownId | InvalidValue> =>
  Effect.gen(function* () {
    const file = parent.range.file;
    const code = src(parsed, file);
    const call = callOf(parsed, parent);
    const args = call?.getChild("ArgList");
    const [props, kids] = args ? listOf(args) : [];
    const array = kids?.node.name === "ArrayExpression" ? kids.node : undefined;
    const listed = array ? listOf(array) : kids ? [kids] : [];
    const ids = parent.children.filter((id) => id !== moving);
    const first = ids[0] ? elementOf(parsed, ids[0]) : undefined;
    const parentIndent = indentAt(code, parent.range.from);

    const unit =
      first && startsLine(code, first.range.from)
        ? indentAt(code, first.range.from).slice(parentIndent.length) || "  "
        : "  ";

    const childIndent = parentIndent + unit;
    const insert = (from: number, inserted: string): TextEdit => ({
      file,
      from,
      to: from,
      text: inserted,
    });

    /** The item of the children list `child` is written in, else the child itself. */
    const direct = (child: Element) =>
      listed.find((r) => r.from <= child.range.from && child.range.to <= r.to) ?? child.range;

    /** `text` before or after `beside`, an item of the children list. */
    const beside = (item: { readonly from: number; readonly to: number }, after: boolean) => {
      if (!array) {
        return after
          ? [insert(item.from, "["), insert(item.to, `, ${text}]`)]
          : [insert(item.from, `[${text}, `), insert(item.to, "]")];
      }

      const indent = indentAt(code, item.from);

      if (!startsLine(code, item.from)) {
        return [after ? insert(item.to, `, ${text}`) : insert(item.from, `${text}, `)];
      }

      return [
        after
          ? insert(item.to, `,\n${indent}${reindent(text, indent)}`)
          : insert(item.from, `${reindent(text, indent)},\n${indent}`),
      ];
    };

    if (isAfter(at)) {
      const anchor = ids.includes(at.after) ? elementOf(parsed, at.after) : undefined;

      if (!anchor) {
        return yield* Effect.fail(new UnknownId({ target: at.after }));
      }

      return beside(direct(anchor), true);
    }

    if (!Number.isInteger(at) || at < 0 || at > ids.length) {
      return yield* Effect.fail(
        new InvalidValue({
          target: parent.id,
          prop: "",
          issue: `at must be a whole number from 0 to ${ids.length}`,
        }),
      );
    }
    const anchor = ids[at] ? elementOf(parsed, ids[at]) : undefined;

    if (anchor) {
      return beside(direct(anchor), false);
    }
    const last = listed.at(-1);

    if (last) {
      return beside(last, true);
    }
    const body = `\n${childIndent}${reindent(text, childIndent)},\n${parentIndent}`;

    if (array) {
      const blank = code.slice(array.from + 1, array.to - 1).trim() === "";

      // A comment inside the brackets stays: the child goes in right after the `[`.
      return [
        { file, from: array.from + 1, to: blank ? array.to - 1 : array.from + 1, text: body },
      ];
    }

    return [insert(props?.to ?? parent.range.to, `, [${body}]`)];
  });

const insertElement = (parsed: Parsed, e: Extract<Edit, { op: "insert" }>) =>
  Effect.gen(function* () {
    const parent = yield* need(parsed, e.parent);
    const { component, id, props = {}, from } = e.element;

    if (!COMPONENT.test(component)) {
      return yield* Effect.fail(
        new InvalidValue({ target: id, prop: "", issue: "this is not a function name" }),
      );
    }

    if (!LOCAL_ID.test(id)) {
      return yield* Effect.fail(
        new InvalidValue({ target: id, prop: "id", issue: "an id is letters, digits, _ and -" }),
      );
    }
    const full = parent.scope ? `${parent.scope}/${id}` : id;
    const clash = elementOf(parsed, full);

    if (clash) {
      return yield* Effect.fail(new DuplicateId({ id: full, ranges: [clash.range, parent.range] }));
    }
    const text = yield* elementText(component, id, props, full);

    const file = parent.range.file;
    const name = component.split(".")[0] ?? component;
    const imported = new RegExp(`^import\\s[^;]*\\b${name}\\b[^;]*\\sfrom\\s`, "m");

    return applyText(parsed.files, [
      ...(yield* place(parsed, parent, e.at, text)),
      ...(from === undefined || imported.test(src(parsed, file))
        ? []
        : [{ file, from: 0, to: 0, text: `import { ${name} } from ${JSON.stringify(from)};\n` }]),
    ]);
  });

/**
 * Taking an element out of the list it is an item of: its whole lines when it is alone on them, else the element and
 * the comma that parts it from a neighbour. An element written anywhere else (an arrow's body, a condition) has no
 * place to leave empty, so it is refused.
 */
const removal = (parsed: Parsed, el: Element): Effect.Effect<TextEdit, InvalidValue> => {
  const { file, from, to } = el.range;
  const code = src(parsed, file);
  const list = callOf(parsed, el)?.parent;

  if (list?.name !== "ArrayExpression" && list?.name !== "ArgList") {
    return Effect.fail(
      new InvalidValue({
        target: el.id,
        prop: "",
        issue: "only an element written as an item of a list can be taken out",
      }),
    );
  }
  const listed = listOf(list);
  const index = listed.findIndex((item) => item.to === to);
  const before = listed[index - 1];
  const after = listed[index + 1];
  const rest = /^[ \t]*,?[ \t]*(?:\r?\n|$)/.exec(code.slice(to));

  if (startsLine(code, from) && rest) {
    return Effect.succeed({ file, from: lineStart(code, from), to: to + rest[0].length, text: "" });
  }

  if (after) {
    return Effect.succeed({ file, from, to: after.from, text: "" });
  }

  return Effect.succeed(
    before
      ? { file, from: before.to, to, text: "" }
      : { file, from, to: to + (/^\s*,/.exec(code.slice(to))?.[0].length ?? 0), text: "" },
  );
};

const removeElement = (parsed: Parsed, e: Extract<Edit, { op: "remove" }>) =>
  Effect.gen(function* () {
    const el = yield* need(parsed, e.target);

    if (el.parent === undefined) {
      return yield* Effect.fail(
        new InvalidValue({
          target: e.target,
          prop: "",
          issue: "an element with no parent can't be removed",
        }),
      );
    }

    return applyText(parsed.files, [yield* removal(parsed, el)]);
  });

const moveElement = (parsed: Parsed, e: Extract<Edit, { op: "move" }>) =>
  Effect.gen(function* () {
    const el = yield* need(parsed, e.target);
    const parent = yield* need(parsed, e.parent);

    const refuse = (issue: string) =>
      Effect.fail(new InvalidValue({ target: e.target, prop: "", issue }));

    if (el.parent === undefined) {
      return yield* refuse("an element with no parent can't be moved");
    }

    if (parent.scope !== el.scope) {
      return yield* refuse("moving between components would change its id");
    }

    for (
      let up: Element | undefined = parent;
      up;
      up = up.parent ? elementOf(parsed, up.parent) : undefined
    ) {
      if (up.id === el.id) {
        return yield* refuse("an element can't move into itself");
      }
    }

    if (isAfter(e.at) && e.at.after === el.id) {
      return yield* refuse("an element can't move after itself");
    }

    if (parent.id === el.parent) {
      const index = parent.children.indexOf(el.id);

      if (isAfter(e.at) ? parent.children[index - 1] === e.at.after : e.at === index) {
        return parsed.files;
      }
    }

    const code = src(parsed, el.range.file);
    const text = dedent(code.slice(el.range.from, el.range.to), indentAt(code, el.range.from));
    const removed = yield* removal(parsed, el);
    const position = yield* place(parsed, parent, e.at, text, el.id);

    return applyText(parsed.files, [removed, ...position]);
  });

const renameElement = (parsed: Parsed, e: Extract<Edit, { op: "rename" }>) =>
  Effect.gen(function* () {
    const el = yield* need(parsed, e.target);

    if (!LOCAL_ID.test(e.to)) {
      return yield* Effect.fail(
        new InvalidValue({
          target: e.target,
          prop: "id",
          issue: "an id is letters, digits, _ and -",
        }),
      );
    }

    if (e.to === el.local) {
      return parsed.files;
    }
    const full = el.scope ? `${el.scope}/${e.to}` : e.to;
    const clash = elementOf(parsed, full);

    if (clash) {
      return yield* Effect.fail(new DuplicateId({ id: full, ranges: [clash.range, el.range] }));
    }
    const code = src(parsed, el.idRange.file);

    const literal = code.slice(el.idRange.from, el.idRange.to);
    const quote = literal.match(/["']/)?.[0] ?? '"';
    const edits: Array<TextEdit> = [{ ...el.idRange, text: `${quote}${e.to}${quote}` }];

    for (const ref of parsed.refs) {
      const rewritten = renamedRef(parsed, ref, el, full, e.to);

      if (rewritten === undefined) {
        continue;
      }
      const head = rewritten.text.split("/")[0] ?? "";

      if (rewritten.fromScene && ref.scope && elementOf(parsed, `${ref.scope}/${head}`)) {
        return yield* Effect.fail(
          new InvalidValue({
            target: e.target,
            prop: "id",
            issue: `ref("${ref.id}") in ${ref.scope} would point at that component's own "${head}", not at this element`,
          }),
        );
      }

      edits.push({ ...ref.range, text: jsString(rewritten.text) });
    }

    return applyText(parsed.files, edits);
  });

/** What a `ref` becomes, and whether it got there by falling through from a component to the scene. */
interface Rewritten {
  readonly text: string;
  readonly fromScene: boolean;
}

/**
 * What a `ref` becomes when `el` is renamed, or undefined when it doesn't point at `el` or below it. A ref follows
 * core's lookup, innermost first: inside a component, a name that component has an element for means that element,
 * so renaming a scene element of the same name leaves it alone.
 */
const renamedRef = (
  parsed: Parsed,
  { id, scope }: Ref,
  el: Element,
  full: Id,
  to: string,
): Rewritten | undefined => {
  const head = id.split("/")[0] ?? "";
  const shadow = scope ? elementOf(parsed, `${scope}/${head}`) : undefined;

  if (!shadow && (id === el.id || id.startsWith(`${el.id}/`))) {
    return { text: full + id.slice(el.id.length), fromScene: true };
  }

  if (scope && scope === el.scope && (id === el.local || id.startsWith(`${el.local}/`))) {
    return { text: to + id.slice(el.local.length), fromScene: false };
  }

  const at = chainOf(parsed, scope, id)?.indexOf(el) ?? -1;

  if (at > 0) {
    return { text: id.split("/").with(at, to).join("/"), fromScene: false };
  }

  return undefined;
};

const applyOne = (parsed: Parsed, e: Edit): Effect.Effect<Files, EditError> => {
  switch (e.op) {
    case "set":
      return setProp(parsed, e);
    case "unset":
      return unsetProp(parsed, e);
    case "insert":
      return insertElement(parsed, e);
    case "remove":
      return removeElement(parsed, e);
    case "move":
      return moveElement(parsed, e);
    case "rename":
      return renameElement(parsed, e);
    case "replaceFile":
      return Effect.succeed({ ...parsed.files, [e.file]: e.text });
  }
};

const targetOf = (e: Edit): Id => {
  switch (e.op) {
    case "insert":
      return e.parent;
    case "replaceFile":
      return e.file;
    default:
      return e.target;
  }
};

/** What `edit` made: the change, and the source it parses to, so a caller need not parse it again. */
export interface Edited extends Change {
  readonly parsed: Parsed;
}

/**
 * Apply edits in order, each against the source the one before left. Only the text an edit names changes, so
 * everything else reprints byte for byte. Pass `current` (the files as they are now) to refuse edits planned
 * against source that has since changed.
 */
export const edit = (
  parsed: Parsed,
  edits: ReadonlyArray<Edit>,
  current?: Files,
): Effect.Effect<Edited, EditError> =>
  Effect.gen(function* () {
    if (current) {
      const names = new Set([...Object.keys(parsed.files), ...Object.keys(current)]);

      for (const file of names) {
        const expected = Object.hasOwn(parsed.hashes, file) ? parsed.hashes[file] : undefined;
        const text = Object.hasOwn(current, file) ? current[file] : undefined;
        const actual = text === undefined ? undefined : hash(text);

        if (expected !== actual) {
          return yield* Effect.fail(
            new StaleSource({ file, expected: expected ?? "", actual: actual ?? "" }),
          );
        }
      }
    }

    let state = parsed;

    for (const e of edits) {
      const files = yield* applyOne(state, e);

      state = yield* parse(files).pipe(
        Effect.mapError(
          (error) =>
            new InvalidValue({
              target: targetOf(e),
              prop: "",
              issue: `the edit would leave ${error.file} unparseable: line ${error.line}`,
            }),
        ),
      );
    }

    const diff = Object.keys(state.files)
      .map((file) => unified(file, parsed.files[file] ?? "", state.files[file] ?? ""))
      .join("");

    return { files: state.files, diff, parsed: state };
  });
