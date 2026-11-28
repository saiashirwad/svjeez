import { ease, morph, span } from "svjeez";
import type { Curve, SceneElement, Span, Vec, Theme } from "svjeez";

import { expand } from "svjeez/tools";
import type { Run, Snapshot } from "../schema.ts";
import type { State } from "../record.ts";
import { checkTiming } from "../timing.ts";
import { element } from "./box.tsx";
import { context, withTheme } from "./context.ts";
import type { Diagnostic } from "./context.ts";
import { withCursor } from "./cursor.tsx";
import type { Beat } from "./cursor.tsx";
import { normalize } from "./normalize.ts";
import { pair } from "./pair.ts";
import type { PairBy, Paired } from "./pair.ts";
import { face } from "./text.tsx";
import { typeInFields, typings } from "./typing.ts";
import type { TextPolicy } from "./typing.ts";
import { animate, watchFor } from "./waapi.ts";
import type { Slot } from "./waapi.ts";

const DEFAULT_HOLD = 0.8;

export type { Diagnostic } from "./context.ts";

export type { PairBy } from "./pair.ts";

export {
  fade,
  typeInFields,
  typing,
  type TextChange,
  type TextPolicy,
  type TextTransition,
  type TypingOptions,
} from "./typing.ts";

export interface CompileOptions {
  /** Seconds a move between states takes unless the state says. Default 0.6. */
  readonly duration?: number;
  /**
   * Seconds a state rests before the next move unless it says. Default 0.8, or, for one Snapshot with running animations,
   * as long as they need to be seen: the longest one still to run, or a cycle of an endless one.
   */
  readonly hold?: number;
  /** The easing of a move unless the state says: any `Curve` (`ease.out`, `ease.spring()`, ...). Default `ease.inOut`. */
  readonly curve?: Curve;
  /**
   * Names an element so it is the same thing in every state: it keeps its identity and moves, where an unnamed one is matched by place and wording.
   * Return undefined to leave it to `data-key`, the framework identity, `data-part`, `id`, then matching.
   */
  readonly pairBy?: PairBy;
  /**
   * The tokens the page paints with, as `tokens()` makes them, captured in both schemes: each color that a token, a mix of
   * two at a whole percent, or either at an alpha makes in both schemes is drawn with them, so restyling the tokens
   * restyles the scene. Other colors stay as captured.
   */
  readonly theme?: Theme;
  /** How text that changes between states gets there, unless the state says (`Timing.text`). Default `typeInFields`. */
  readonly text?: TextPolicy;
}

export interface Compiled {
  /** The page as core scene elements, with the root's top-left corner at [0, 0]. With several states, the states morphing one into the next. */
  readonly element: SceneElement;
  /** The border box of the root, or the largest of the roots: the scene to draw it in. */
  readonly size: readonly [width: number, height: number];
  /** Seconds the states take: every hold, and every move between them. Use it as the scene's duration. */
  readonly duration: number;
  /** Everything that was approximated or left out. */
  readonly diagnostics: ReadonlyArray<Diagnostic>;
}

/** The paths of the elements that clip. */
const pathsOf = ({ node, children }: Paired, path: string, into: Set<string>): void => {
  if (node.type === "element" && node.clip) {
    into.add(path);
  }

  for (const child of children) {
    pathsOf(child, `${path}/${child.key}`, into);
  }
};

/**
 * Compiles a Snapshot to core scene elements: groups, shapes, text and pictures, nothing a backend has to guess at.
 *
 * Given states (see `record`), the page is shown as the first, moves into the second over `duration` seconds, rests for `hold`, and so on.
 * Elements are paired across states (see `pair`), and core's `morph.between()` does the blending: what a pair shares moves,
 * resizes and recolors, text crossfades (or is typed, see `Timing.text`), and what has no pair fades in or out.
 *
 *     const { element, size, duration } = compile(await inlineAssets(await record(page, "#app", run)));
 */
export const compile = (
  input: Snapshot | ReadonlyArray<State>,
  options: CompileOptions = {},
): Compiled => withTheme(options.theme, () => compileStates(input, options));

const compileStates = (
  input: Snapshot | ReadonlyArray<State>,
  {
    duration: transitionDuration = 0.6,
    hold,
    curve: easing = ease.inOut,
    pairBy,
    text: policy = typeInFields,
  }: CompileOptions,
): Compiled => {
  const states: ReadonlyArray<State> = "root" in input ? [{ name: "", snapshot: input }] : input;

  if (states.length === 0) {
    throw new Error("compile needs a Snapshot, or at least one state.");
  }
  checkTiming({ duration: transitionDuration, hold }, "compile()");
  states.forEach((state, i) =>
    checkTiming(
      { duration: i > 0 ? state.duration : undefined, hold: state.hold },
      `State "${state.name}"`,
    ),
  );

  const snapshots = states.map((state) => state.snapshot);
  const { roots, diagnostics: moves } = pair(snapshots, pairBy);

  const clips = new Set<string>();

  for (const root of roots) {
    pathsOf(root, root.key, clips);
  }

  const single = states.length === 1;

  const resting =
    hold ??
    (single ? Math.max(DEFAULT_HOLD, ...roots.map(({ node }) => watchFor(node))) : DEFAULT_HOLD);

  const ctx = context(
    snapshots.flatMap((snapshot) => snapshot.fonts ?? []),
    single ? new Set() : clips,
  );

  for (const { path, what } of moves) {
    ctx.note(path, what);
  }

  const spans: Array<Span> = [];
  const curves: Array<Curve> = [];
  const slots: Array<Slot> = [];
  const eases: Array<Curve | undefined> = [];
  let duration = 0;

  states.forEach((state, i) => {
    const start = duration;
    const length = i > 0 ? (state.duration ?? transitionDuration) : 0;

    if (i > 0) {
      spans.push(span(duration, length));
      curves.push(state.curve ?? easing);
      duration += length;
    }

    duration += state.hold ?? resting;
    slots.push({ start, duration: length, end: duration });
    eases.push(i > 0 ? curves.at(-1) : undefined);
  });

  const measurable = (run: Run) => face(ctx, run.font).measurable;

  for (const [path, typing] of typings(roots, states, spans, policy, measurable)) {
    ctx.typings.set(path, typing);
  }

  for (const [path, motion] of animate(roots, slots, eases, ctx)) {
    ctx.motions.set(path, motion);
  }

  const trees = roots.map((root) =>
    expand(element(root, [root.node.rect.x, root.node.rect.y], root.key, ctx)),
  );

  const sizes = roots.map(({ node }) => node.rect);

  const page =
    trees.length === 1
      ? required(trees[0], "single scene tree")
      : morph.between(normalize(trees), spans, { curve: curves });

  const beats = states.map(({ pointer, snapshot: { root } }, i): Beat => {
    const local = ([x, y]: readonly [number, number]): Vec => [x - root.rect.x, y - root.rect.y];
    const { start, duration, end } = required(slots[i], "state slot");
    const before = slots[i - 1];

    return {
      ...(pointer && {
        pointer: {
          at: local(pointer.at),
          down: pointer.down,
          presses: pointer.presses.map(local),
        },
      }),
      start,
      duration,
      end,
      rest: before ? before.end - before.start - before.duration : 0,
      curve: eases[i],
    };
  });

  return {
    element: expand(withCursor(page, beats)),
    size: [
      Math.max(...sizes.map(({ width }) => width)),
      Math.max(...sizes.map(({ height }) => height)),
    ],
    duration,
    diagnostics: ctx.diagnostics,
  };
};
import { required } from "../required.ts";
