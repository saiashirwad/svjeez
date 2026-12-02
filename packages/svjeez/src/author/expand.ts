import type { Seconds } from "../model/time";
import { isElement } from "./count";
import type { TextContent } from "./count";
import { sourced } from "./identity";
import { flat } from "./nodes";
import type { Common, SceneElement, TextChild } from "./nodes";

export interface Provided {
  readonly context: object;
  readonly value: NonNullable<unknown> | null | undefined;
}

/** The values the contexts above the code being built provide, nearest last. */
let provided: ReadonlyArray<Provided> = [];

export const snapshotProvided = (): ReadonlyArray<Provided> => provided;

export const withProvided = <T>(stack: ReadonlyArray<Provided>, build: () => T): T => {
  const before = provided;
  provided = stack;

  try {
    return build();
  } finally {
    provided = before;
  }
};

export interface Context<T> {
  /** Runs `build` with `value` visible to every `read()` called inside it, however deep. */
  readonly provide: <R>(value: T, build: () => R) => R;
  /** The value of the nearest enclosing `provide()`, or the initial value outside any. */
  readonly read: () => T;
}

/** A value that any helper called inside `provide(value, () => ...)` can read without taking it as a parameter. */
export const context = <T>(initial: T): Context<T> => {
  const ctx: Context<T> = {
    provide: <R>(value: T, build: () => R): R =>
      withProvided([...provided, { context: ctx, value }], build),

    read: (): T => {
      const found = provided.findLast((entry) => entry.context === ctx);

      // SAFETY: only this context's provide() writes an entry with this identity, and it writes a T.
      // oxlint-disable-next-line no-unsafe-type-assertion -- Context identity ties this stored value to T.
      return found ? (found.value as T) : initial;
    },
  };

  return ctx;
};

function inText(child: TextChild): TextChild;
function inText(child: TextContent): TextContent;
function inText(child: TextContent): TextContent {
  if (Array.isArray(child)) {
    return child.map(inText);
  }

  return isElement(child) ? expand(child) : child;
}

const masked = <P extends Pick<Common, "mask">>(props: P): P => {
  const { mask } = props;

  if (mask === undefined) {
    return props;
  }

  return {
    ...props,
    mask:
      typeof mask === "function" ? (own) => flat(mask(own)).map(expand) : flat(mask).map(expand),
  };
};

/** How long what is at the root of an element plays: the end of its last `sequence()`, seen through fragments and groups. */
export const rootLength = (element: SceneElement): Seconds | undefined => {
  if (element.type === "sequence") {
    return element.start + (element.duration ?? 0);
  }

  if (element.type !== "fragment" && element.type !== "group") {
    return undefined;
  }
  const ends = element.children.flatMap((child) => rootLength(child) ?? []);

  return ends.length === 0 ? undefined : Math.max(...ends);
};

/** Expands what holds elements (masks, text children, morph states) bottom-up, so lowering sees them expanded. */
export const expand = (element: SceneElement): SceneElement => {
  switch (element.type) {
    case "fragment":
    case "sequence":
      return sourced(element, { ...element, children: element.children.map(expand) });
    case "group":
      return sourced(element, {
        ...element,
        props: masked(element.props),
        children: element.children.map(expand),
      });
    case "shape":
      return sourced(element, { ...element, props: masked(element.props) });
    case "picture":
      return sourced(element, { ...element, props: masked(element.props) });
    case "text":
      return sourced(element, {
        ...element,
        props: {
          ...masked(element.props),
          ...(element.props.children !== undefined && { children: inText(element.props.children) }),
        },
      });
    case "run":
      return sourced(element, {
        ...element,
        props: {
          ...element.props,
          ...(element.props.children !== undefined && { children: inText(element.props.children) }),
        },
      });
    case "morph":
      return sourced(element, {
        ...element,
        states: element.states.map((state) => state.map(expand)),
      });
    default:
      return element;
  }
};
