import { SceneError } from "../model/scene-error";
import type { Seconds } from "../model/time";
import { isElement } from "./count";
import type { TextContent } from "./count";
import { sourced, writtenAt } from "./identity";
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

/** How long an element plays, expanded the way `series()` expands its children: for a footer that spans a series, or a `still` before its end. */
export const durationOf = (element: SceneElement): Seconds => {
  const length = rootLength(expand(element));
  const source = writtenAt(element);

  if (length === undefined) {
    throw new SceneError(
      "durationOf() has no length to give: the element holds no sequence() at its root.",
      "Wrap it in sequence({ when: span(0, n) }, [...]), or pass an element that has one.",
      { ...(source && { source }) },
    );
  }

  return length;
};

/** Expands authoring shorthands (`series`) bottom-up so lowering only sees concrete elements. */
export const expand = (element: SceneElement): SceneElement => {
  switch (element.type) {
    case "series": {
      let end = 0;

      const children = element.children.map((child, index): SceneElement => {
        const body = expand(child);
        const duration = rootLength(body);
        const source = writtenAt(child);

        if (duration === undefined) {
          throw new SceneError(
            "A series() child has no length: it holds no sequence() at its root, so there is no telling when the next starts.",
            "Wrap it in sequence({ when: span(0, n) }, [...]).",
            { node: "series()", ...(source && { source }) },
          );
        }
        const start = index === 0 ? 0 : end + element.gap;

        if (start < 0) {
          throw new SceneError(
            `series({ gap: ${element.gap} }) starts its child ${index + 1} at ${start}s, before the series starts.`,
            "Make the gap smaller than the child before it is long.",
            { node: "series()", ...(source && { source }) },
          );
        }
        end = start + duration;

        return { type: "sequence", start, duration, children: [body] };
      });

      return sourced(element, {
        type: "fragment",
        children,
        ...(element.share && { seams: element.share }),
      });
    }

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
