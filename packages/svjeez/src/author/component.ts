import { caller, thrownFrom } from "../svg/traced";
import { SceneError, located } from "../model/scene-error";
import { isString } from "../model/guards";
import { remember, sourced, sourceFrom } from "./identity";
import { flat, splitArgs } from "./nodes";
import type { Child, NodeElement, SceneElement } from "./nodes";
import { scoped, scopeNow, within } from "./scope";
import type { StandardSchemaV1 } from "./standard";

/** What a registered component is: the name that survives minification, and the schema of its props, if it has one. */
export interface ComponentMeta {
  readonly name: string;
  readonly props?: StandardSchemaV1;
}

type AnyComponent = (props: never) => SceneElement;

const registered = new WeakMap<AnyComponent, ComponentMeta>();

/** The name and props schema `component()` gave a function, or undefined for any other function. */
export const componentMeta = (fn: AnyComponent): ComponentMeta | undefined => registered.get(fn);

export const isComponent = (fn: AnyComponent): boolean => registered.has(fn);

/** Identity props every `component()` accepts alongside its own props. */
export interface ComponentIdentity {
  readonly id?: string;
  readonly key?: string | number;
}

export interface ComponentOptions<Input, Output> {
  /** Stable across minification, unlike the function's own name. It names the component in errors and to `@svjeez/live`. */
  readonly name: string;
  /** A Standard Schema (Zod, Valibot, ArkType, …) for the props. The props given are checked against it, and `render` gets its output. */
  readonly props?: StandardSchemaV1<Input, Output>;
  readonly render: (props: Output, children?: Child) => Child;
}

export type Component<Input> =
  Record<never, never> extends Input
    ? {
        (props?: Input & ComponentIdentity, children?: Child): SceneElement;
        (children?: Child): SceneElement;
      }
    : (props: Input & ComponentIdentity, children?: Child) => SceneElement;

interface PathSegment {
  readonly key: PropertyKey;
}

const isSegment = (step: PropertyKey | PathSegment): step is PathSegment =>
  typeof step === "object";

const pathOf = (path: ReadonlyArray<PropertyKey | PathSegment> | undefined): string =>
  path && path.length > 0
    ? `${path.map((step) => String(isSegment(step) ? step.key : step)).join(".")}: `
    : "";

const checked = <Output>(
  schema: StandardSchemaV1<unknown, Output>,
  name: string,
  given: unknown,
): Output => {
  const result = schema["~standard"].validate(given);

  if ("then" in result) {
    throw new SceneError(
      `The props schema of ${name}() validates asynchronously, but a scene is built in one step.`,
      "Use a schema that validates synchronously.",
    );
  }

  if (result.issues) {
    throw new SceneError(
      `${name}() got props its schema rejects: ${result.issues.map((issue) => `${pathOf(issue.path)}${issue.message}`).join("; ")}.`,
      "Pass props the schema accepts.",
    );
  }

  return result.value;
};

const IDENTITY: ReadonlySet<string> = new Set(["id", "key"]);

const normalizeChild = (rendered: Child): SceneElement => {
  const items = flat(rendered);

  return items.length === 1 && items[0] !== undefined
    ? items[0]
    : { type: "fragment", children: items };
};

/**
 * A component with a name that survives minification and, optionally, a Standard Schema for its props. It is called
 * as `NoteCard(props, children)`, and also takes `id` and `key`: an `id` scopes the ids written inside it
 * (`NoteCard({ id: "card1" }, [text({ id: "note", ... }, ...)])` makes `"card1/note"`).
 */
export const component = <Input extends object = Record<never, never>, Output = Input>(
  options: ComponentOptions<Input, Output>,
): Component<Input> => {
  const { name, props: schema, render } = options;

  if (name === "") {
    throw new SceneError(
      'component() needs a name, as in component({ name: "NoteCard", render }).',
    );
  }

  const fn = (
    propsOrChildren?: (Input & ComponentIdentity) | Child,
    maybeChildren?: Child,
  ): SceneElement => {
    const at = caller();

    const { props: given, children } = splitArgs<Input & ComponentIdentity, Child>(
      propsOrChildren,
      maybeChildren,
    );

    const id = "id" in given && isString(given.id) ? given.id : undefined;

    const key =
      "key" in given && (typeof given.key === "string" || typeof given.key === "number")
        ? given.key
        : undefined;

    const rest = Object.fromEntries(Object.entries(given).filter(([prop]) => !IDENTITY.has(prop)));

    try {
      // SAFETY: Without a schema, render receives the caller's props; generic key filtering cannot retain Output's shape.
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion
      const value = schema ? checked(schema, name, rest) : (rest as Output);
      const scope = scopeNow();

      const out =
        id !== undefined
          ? withId(
              within([...scope, id], () => normalizeChild(render(value, children))),
              scoped(id),
              key,
            )
          : (() => {
              const element = normalizeChild(render(value, children));

              return key === undefined ? element : withKey(element, key);
            })();

      return remember(out, at, name);
    } catch (error) {
      if (!(error instanceof Error)) {
        throw error;
      }
      const thrown = thrownFrom(error);
      const source = thrown ? sourceFrom(thrown) : at ? sourceFrom(at) : undefined;

      throw located(error, {
        node: `${name}()`,
        ...(source && { source }),
      });
    }
  };

  registered.set(fn, { name, ...(schema && { props: schema }) });

  return fn;
};

const isNode = (element: SceneElement): element is NodeElement =>
  element.type === "group" ||
  element.type === "shape" ||
  element.type === "text" ||
  element.type === "picture";

const setProps = (
  element: NodeElement,
  given: { readonly id?: string; readonly key?: string | number },
): NodeElement => {
  switch (element.type) {
    case "group":
      return sourced(element, { ...element, props: { ...element.props, ...given } });
    case "shape":
      return sourced(element, { ...element, props: { ...element.props, ...given } });
    case "text":
      return sourced(element, { ...element, props: { ...element.props, ...given } });
    case "picture":
      return sourced(element, { ...element, props: { ...element.props, ...given } });
  }
};

/** The element with this key, which it keeps over any it wrote: a list of one component needs a key per instance. */
const withKey = (element: SceneElement, key: string | number): SceneElement =>
  isNode(element)
    ? setProps(element, { key })
    : { type: "group", props: { key }, children: [element] };

/** The element with this id: set on a node that has none, otherwise the element goes in a `group()` that has it. */
export const withId = (element: SceneElement, id: string, key?: string | number): SceneElement =>
  isNode(element) && element.props.id === undefined
    ? setProps(element, { id, ...(key !== undefined && { key }) })
    : { type: "group", props: { id, ...(key !== undefined && { key }) }, children: [element] };
