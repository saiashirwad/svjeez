import { EASES, isSpan, syntax, valuesOf, view } from "@svjeez/live";
import type {
  Control,
  ControlView,
  Controls,
  Files,
  Rendered,
  Signal,
  SignalValue,
  Signals,
  Site,
  State,
} from "@svjeez/live";
import type { LaneReport } from "svjeez/render";
import { messageOf } from "./api.ts";
import type { Group, GroupedControl, LaneView, Mark, Preview, StateView } from "./api.ts";
import { codeOf, laneNames } from "./code.ts";

/** What every view says about the workspace, whichever scene is open. */
export interface Scope {
  readonly root: string;
  readonly mode: "file" | "project";
  readonly scenes: ReadonlyArray<string>;
}

/** The open scene: its file, its session's state, and how long its last build took. */
export interface Open {
  readonly file: string;
  readonly state: State;
  readonly ms: number;
}

const GROUPS: ReadonlyArray<Group> = [
  "derived",
  "const",
  "field",
  "param",
  "span",
  "prop",
  "chain",
  "literal",
];

const groupOf = (control: Control): Group =>
  control.origin === "pad" || control.origin === "derived" ? "derived" : control.origin;

/** The signals the state's files are written with: none when they do not parse. */
export const signalsOf = (state: State): Signals =>
  state.source._tag === "Parsed" ? state.source.signals : {};

/** A scene's controls, and why its `controls` export could not make them when it threw. */
export interface ControlsRead {
  readonly controls: Controls;
  readonly error?: string;
}

/** The scene's controls: its `controls` export made from its signals, else the signals as they are. */
export const controlsOf = (state: State): ControlsRead => {
  const signals = signalsOf(state);
  const made = state.build._tag === "Built" ? state.build.program.controls : undefined;

  if (!made) {
    return { controls: signals };
  }

  try {
    return { controls: made(signals) };
  } catch (error) {
    return {
      controls: signals,
      error:
        "export const controls threw, so the signals are shown as they are: " +
        (error instanceof Error ? error.message : String(error)),
    };
  }
};

/** Every control as the page draws it, the scene's own first. */
const groupedOf = (controls: Controls, signals: Signals): Array<GroupedControl> => {
  const values = valuesOf(signals);

  return Object.entries(controls)
    .map(([key, control]) => ({ ...view(key, control, signals, values), group: groupOf(control) }))
    .sort((a, b) => GROUPS.indexOf(a.group) - GROUPS.indexOf(b.group));
};

/** Where `file` writes every signal, and reads the named ones. */
const marksOf = (signals: Signals, file: string): Array<Mark> =>
  Object.values(signals).flatMap((signal) => [
    ...signal.sites.flatMap((site) =>
      site.file === file ? [{ key: signal.key, from: site.from, to: site.to }] : [],
    ),
    ...(signal.uses ?? []).flatMap((site) =>
      site.file === file
        ? [{ key: signal.key, from: site.from, to: site.to, use: true as const }]
        : [],
    ),
  ]);

type Source = NonNullable<LaneReport["source"]>;

type Tree = ReturnType<typeof syntax>;

/** The arguments of the call written at `source`: the `.to(…)`, `.set(…)` or `.rewind(…)` a move came from. */
const callAt = (files: Files, trees: Map<string, Tree>, source: Source) => {
  const text = files[source.file];

  if (text === undefined || source.column === undefined) {
    return undefined;
  }
  let start = 0;

  for (let line = 1; line < source.line; line++) {
    start = text.indexOf("\n", start) + 1;

    if (start === 0) {
      return undefined;
    }
  }

  const tree = trees.get(source.file) ?? syntax(text);

  trees.set(source.file, tree);

  for (let at = tree.resolveInner(start + source.column - 1, 1); at.parent; at = at.parent) {
    if (at.name === "CallExpression") {
      const args = at.getChild("ArgList");

      return args ? { file: source.file, from: args.from, to: args.to } : undefined;
    }
  }

  return undefined;
};

/**
 * The signal written in the call a move came from: the chain step that call is, else the span literal in its
 * arguments, or the named span they read. A move that says no call has none.
 */
const signalAt = (
  files: Files,
  trees: Map<string, Tree>,
  signals: ReadonlyArray<Signal>,
  source: Source | undefined,
) => {
  const call = source && callAt(files, trees, source);

  if (!call) {
    return undefined;
  }
  const inside = (site: Site) =>
    site.file === call.file && site.from >= call.from && site.to <= call.to;

  return (
    signals.find(
      (signal) => signal.step && signal.step.kind !== "frame" && inside(signal.sites[0]),
    ) ??
    signals.find(
      (signal) =>
        signal.kind === "span" &&
        signal.origin !== "chain" &&
        (inside(signal.sites[0]) || (signal.uses ?? []).some(inside)),
    )
  )?.key;
};

/** The lanes of a picture, named from the source, each move with the signal written in its call. */
export const lanesOf = (
  lanes: ReadonlyArray<LaneReport>,
  files: Files,
  entry: string,
  signals: Signals,
): Array<LaneView> => {
  const text = files[entry] ?? "";
  const trees = new Map<string, Tree>([[entry, syntax(text)]]);
  const nameOf = laneNames(entry, text, trees.get(entry));
  const all = Object.values(signals);

  return lanes.map((lane) => {
    const name = nameOf(lane);

    return {
      ...lane,
      ...(name !== undefined && { name }),
      spans: lane.spans.map((span) => {
        const signal = signalAt(files, trees, all, span.source);

        return { ...span, ...(signal !== undefined && { signal }) };
      }),
    };
  });
};

const pathIn = (root: string, file: string) =>
  file.startsWith(root + "/") ? file.slice(root.length + 1) : (file.split("/").pop() ?? file);

/** Everything the page draws: the workspace, and the open scene's source, picture, controls and history. */
export const stateView = (scope: Scope, open?: Open): StateView => {
  const base = {
    mode: scope.mode,
    root: scope.root,
    scenes: scope.scenes,
    revision: open?.state.revision ?? 0,
  };

  if (!open) {
    return {
      ...base,
      tokens: [],
      centers: {},
      warnings: [],
      lanes: [],
      controls: [],
      marks: [],
      log: { labels: [], at: 0 },
    };
  }
  const { file, state } = open;
  const text = state.files[file] ?? "";
  const signals = signalsOf(state);
  const code = codeOf(file, text, signals);
  const { controls, error: controlsError } = controlsOf(state);
  const { build, history } = state;
  const picture: Rendered | undefined = build._tag === "Built" ? build.rendered : build.lastGood;

  return {
    ...base,
    file: pathIn(scope.root, file),
    name: file.split("/").pop() ?? file,
    source: text,
    tokens: code.tokens,
    centers: code.centers,
    ...(picture && { svg: picture.svg, ...picture.clock }),
    ms: Math.round(open.ms),
    ...(build._tag === "Failed" && { error: messageOf(build.error) }),
    ...(controlsError !== undefined && { controlsError }),
    warnings: picture?.warnings ?? [],
    lanes: picture ? lanesOf(picture.lanes, state.files, file, signals) : [],
    controls: groupedOf(controls, signals),
    marks: marksOf(signals, file),
    log: { labels: history.entries.map((entry) => entry.label), at: history.at },
  };
};

/** A build that is not kept, for the page to draw while a gesture lasts. */
export const previewView = (
  rendered: Rendered,
  files: Files,
  entry: string,
  signals: Signals,
  ms: number,
): Preview => ({
  svg: rendered.svg,
  ms: Math.round(ms),
  warnings: rendered.warnings,
  lanes: lanesOf(rendered.lanes, files, entry, signals),
  ...(rendered.clock && { duration: rendered.clock.duration }),
});

const round = (value: number, step: number) => {
  const places = Math.max(0, Math.ceil(-Math.log10(step)));

  return Number((Math.round(value / step) * step).toFixed(places));
};

/** A control value as the person wrote it, for a history label. */
export const shown = (value: SignalValue): string =>
  isSpan(value)
    ? "span(" + value.start + ", " + value.duration + ")"
    : Array.isArray(value)
      ? "[" + value.join(", ") + "]"
      : String(value);

/** `count` values across a control's whole range, for small multiples. */
export const sweep = (
  control: ControlView,
  signals: Signals,
  count = 5,
): ReadonlyArray<SignalValue> => {
  const { value } = control;
  const range = "range" in control ? control.range : undefined;

  if (control.kind === "ease") {
    return EASES;
  }

  if (control.kind === "boolean") {
    return [false, true];
  }

  if ("options" in control && control.options) {
    return control.options;
  }

  if (control.kind === "color") {
    return [
      ...new Set([
        value,
        ...Object.values(signals).flatMap((signal) =>
          signal.kind === "color" ? [signal.value] : [],
        ),
      ]),
    ].slice(0, count);
  }

  if (control.kind === "span" && isSpan(value)) {
    const last = Math.max(value.start * 2, (range?.max ?? 1) - value.duration, 0.5);

    return Array.from({ length: count }, (_, i) => ({
      start: round((last * i) / (count - 1), 0.01),
      duration: value.duration,
    }));
  }

  if (typeof value === "number" && range) {
    return [
      ...new Set(
        Array.from({ length: count }, (_, i) =>
          round(range.min + ((range.max - range.min) * i) / (count - 1), range.step),
        ),
      ),
    ];
  }

  return [];
};
