import type { Seconds } from "../model/time";
import type { Placed } from "./boxes";
import type { Animated, Paint, Scene, SceneNode, Scheme, TextNode, Vec } from "../model/ir";
import { isLane, mapLane } from "../model/lane";
import {
  between,
  changesOf,
  countAt,
  countOf,
  entriesOf,
  framesOf,
  hiddenOf,
  inCount,
  inside,
  merged,
  ownHidden,
  paintName,
  seconds,
  shownOf,
  textOf,
  units,
  valuesOf,
  zerosOf,
} from "./survey";
import type { Entry, Stretch } from "./survey";

interface Changing {
  readonly value: string;
  readonly from: Seconds;
  readonly to: Seconds;
}

export interface DescribedNode {
  readonly key: string;
  readonly kind: SceneNode["kind"];
  readonly depth: number;
  readonly geometry?: string;
  readonly text?: string;
  readonly box: readonly [x: number, y: number, width: number, height: number];
  readonly opacity?: number;
  readonly rotate?: number;
  readonly scale?: Vec;
  readonly fill?: string;
  readonly stroke?: string;
  readonly changing?: ReadonlyArray<Changing>;
  /** The one color scheme it shows in, when it shows in only one. */
  readonly scheme?: Scheme;
}

export interface DescribedFrame {
  readonly t: Seconds;
  readonly nodes: ReadonlyArray<DescribedNode>;
}

interface Animates {
  readonly value: string;
  readonly spans: ReadonlyArray<Stretch>;
  readonly every?: Seconds;
}

export interface NodeTimeline {
  readonly key: string;
  readonly kind: SceneNode["kind"];
  readonly shown: ReadonlyArray<Stretch>;
  readonly animates: ReadonlyArray<Animates>;
}

export interface Description {
  readonly frames: ReadonlyArray<DescribedFrame>;
  readonly timeline: ReadonlyArray<NodeTimeline>;
  readonly text: string;
}

const round = (n: number): number => Number(units(n));

const short = (text: string): string => (text.length > 40 ? `${text.slice(0, 39)}…` : text);

const paintAt = (paint: Animated<Paint>, t: Seconds): string => {
  const { from, to, amount } = between(paint, t);

  return amount >= 0.5 ? paintName(to) : paintName(from);
};

const changingAt = (node: SceneNode, t: Seconds, duration: Seconds): Array<Changing> => {
  const out: Array<Changing> = [];

  for (const { name, value } of valuesOf(node)) {
    if (!isLane(value)) {
      continue;
    }

    const span = merged(changesOf(value, duration)).find(
      ([a, b]) => b > a && t > a + 1e-6 && t < b - 1e-6,
    );

    if (span && !out.some((c) => c.value === name)) {
      out.push({ value: name, from: span[0], to: span[1] });
    }
  }

  return out;
};

const nodeAt = (entry: Entry, placed: Placed, t: Seconds, duration: Seconds): DescribedNode => {
  const { node } = entry;
  const [a, b, c, d] = placed.matrix;
  const rotate = (Math.atan2(b, a) * 180) / Math.PI;
  const scale: Vec = [Math.hypot(a, b), Math.sign(a * d - b * c) * Math.hypot(c, d)];
  const changing = changingAt(node, t, duration);
  const { x, y, width, height } = placed.box;
  const count = countOf(node);
  const countFill = count ? firstText(node)?.lines[0]?.runs[0]?.fill : undefined;
  if (count && countFill === undefined) {
    throw new Error("A count must contain a text run.");
  }

  const fill =
    countFill !== undefined
      ? paintAt(countFill, t)
      : node.kind === "shape" && node.fill !== undefined
        ? paintAt(node.fill, t)
        : node.kind === "text"
          ? [
              ...new Set(
                node.lines.flatMap((line) => line.runs.map((run) => paintAt(run.fill, t))),
              ),
            ].join("+")
          : undefined;

  const stroke =
    node.kind === "shape" && node.stroke
      ? `${paintAt(node.stroke.color, t)}/${units(Number(valueOf(node.stroke.width, t)))}`
      : undefined;

  return {
    key: node.key,
    kind: count ? "text" : node.kind,
    depth: entry.depth - 1,
    ...(node.kind === "shape" && { geometry: atRest(node.geometry, t).kind }),
    ...(node.kind === "text" && { text: short(textOf(node)) }),
    ...(count && { text: short(countAt(count, t)) }),
    box: [round(x), round(y), round(width), round(height)],
    ...(Math.abs(placed.opacity - 1) > 0.005 && { opacity: Number(placed.opacity.toFixed(2)) }),
    ...(Math.abs(rotate) > 0.5 && { rotate: Math.round(rotate) }),
    ...((Math.abs(scale[0] - 1) > 0.005 || Math.abs(scale[1] - 1) > 0.005) && {
      scale: [Number(scale[0].toFixed(2)), Number(scale[1].toFixed(2))],
    }),
    ...(fill !== undefined && fill !== "" && { fill }),
    ...(stroke !== undefined && { stroke }),
    ...(changing.length > 0 && { changing }),
    ...(node.scheme !== undefined && { scheme: node.scheme }),
  };
};

const firstText = (node: SceneNode): TextNode | undefined =>
  node.kind === "text"
    ? node
    : node.kind === "group"
      ? node.children.map(firstText).find(Boolean)
      : undefined;

const countSpans = (node: SceneNode): Array<Stretch> => {
  const ticks = countOf(node)?.ticks.slice(1) ?? [];

  return merged(
    ticks.map((tick, i): Stretch => {
      const previous = ticks[i - 1];
      return [previous && tick.t - previous.t <= 0.5 ? previous.t : tick.t, tick.t];
    }),
  );
};

const atRest = <T>(value: Animated<T>, t: Seconds): T => {
  const { from, to, amount } = between(value, t);

  return amount >= 0.5 ? to : from;
};

const valueOf = (value: Animated<number>, t: Seconds): number => {
  const { from, to, amount } = between(value, t);

  return from + (to - from) * amount;
};

const trimmedAway = (node: SceneNode, duration: Seconds): Array<Stretch> =>
  node.kind === "shape" && node.fill === undefined && node.trim !== undefined
    ? zerosOf(
        isLane(node.trim)
          ? mapLane(node.trim, ([a, b]) => Math.abs(b - a))
          : Math.abs(node.trim[1] - node.trim[0]),
        duration,
      )
    : [];

const unseenOf = (entry: Entry, duration: Seconds): Array<Stretch> =>
  merged([...hiddenOf(entry, duration), ...trimmedAway(entry.node, duration)]);

const timelineOf = (entry: Entry, duration: Seconds): NodeTimeline | undefined => {
  const hidden = unseenOf(entry, duration);
  const animates: Array<Animates> = [];

  for (const { name, value } of valuesOf(entry.node)) {
    if (!isLane(value)) {
      continue;
    }

    const spans = merged(
      value.period === undefined
        ? changesOf(value, duration)
        : changesOf({ ...value, period: undefined }, value.period),
    );

    if (spans.length === 0) {
      continue;
    }
    const known = animates.find((a) => a.value === name);

    if (known) {
      continue;
    }
    animates.push({
      value: name,
      spans,
      ...(value.period !== undefined && { every: value.period }),
    });
  }

  const counting = countSpans(entry.node);

  if (counting.length > 0) {
    animates.push({ value: "count", spans: counting });
  }

  if (
    ownHidden(entry.node, duration).length === 0 &&
    trimmedAway(entry.node, duration).length === 0 &&
    animates.length === 0
  ) {
    return undefined;
  }

  return { key: entry.node.key, kind: entry.node.kind, shown: shownOf(hidden, duration), animates };
};

export const describe = (scene: Scene, times: ReadonlyArray<Seconds>): Description => {
  for (const t of times) {
    if (!(Number.isFinite(t) && t >= 0)) {
      throw new Error(`describe() takes times in seconds from 0, got ${t}.`);
    }
  }
  const { duration } = scene;

  const entries = entriesOf(scene)
    .slice(1)
    .filter((entry) => !inCount(entry));

  const hidden = new Map(entries.map((entry) => [entry.node.key, unseenOf(entry, duration)]));

  const frames = framesOf(scene, times).map(({ t, frame }): DescribedFrame => {
    const shows = (entry: Entry): boolean => {
      const at = frame.get(entry.node.key);

      return at !== undefined && at.opacity > 0.005 && !inside(hidden.get(entry.node.key) ?? [], t);
    };

    const visible = entries.filter((entry) =>
      entry.node.kind === "group" && !countOf(entry.node)
        ? entries.some(
            (inner) =>
              inner.node.kind !== "group" && inner.ancestors.includes(entry.node) && shows(inner),
          )
        : shows(entry),
    );

    return {
      t,
      nodes: visible.map((entry) => {
        const placed = frame.get(entry.node.key);
        if (!placed) {
          throw new Error(`Visible node "${entry.node.key}" must have a placement.`);
        }
        return nodeAt(entry, placed, t, duration);
      }),
    };
  });

  const timeline = entries.flatMap((entry) => {
    const line = timelineOf(entry, duration);

    return line ? [line] : [];
  });

  return { frames, timeline, text: textFor(scene, entries, frames, timeline) };
};

const span = ([a, b]: Stretch, duration: Seconds): string =>
  a === b ? `at ${seconds(a)}` : `${seconds(a)}–${b >= duration - 1e-6 ? "end" : seconds(b)}`;

const timelineText = (line: NodeTimeline, duration: Seconds): string => {
  const first = line.shown[0];
  const shown =
    line.shown.length === 0
      ? "never shown"
      : line.shown.length === 1 && first && first[0] <= 1e-6 && first[1] >= duration - 1e-6
        ? "shown throughout"
        : `shown ${line.shown.map((s) => span(s, duration)).join(", ")}`;

  const together = new Map<string, Array<string>>();

  for (const a of line.animates) {
    const when =
      a.every === undefined
        ? a.spans.map((s) => span(s, duration)).join(", ")
        : `every ${seconds(a.every)}`;

    together.set(when, [...(together.get(when) ?? []), a.value]);
  }

  return [shown, ...[...together].map(([when, names]) => `${names.join(", ")} ${when}`)].join("; ");
};

const relative = (key: string, parent: string | undefined): string =>
  parent !== undefined && key.startsWith(`${parent}/`) ? key.slice(parent.length + 1) : key;

const keysText = (keys: ReadonlyArray<string>): string => {
  const first = keys[0];
  if (first === undefined) {
    return "{}";
  }
  if (keys.length === 1) {
    return first;
  }
  const parts = keys.map((key) => key.split("/"));
  const head = first.split("/").slice(0, -1).join("/");

  if (parts.every((p) => p.slice(0, -1).join("/") === head)) {
    return `${head === "" ? "" : `${head}/`}{${parts.map((p) => p.at(-1)).join(",")}}`;
  }

  return `{${keys.join(",")}}`;
};

const look = (node: DescribedNode, around: DescribedNode | undefined): string =>
  [
    `${node.geometry ? `${node.kind} ${node.geometry}` : node.kind} ${node.box[2]}×${node.box[3]} × `,
    (node.opacity ?? 1) !== (around?.opacity ?? 1) && `opacity ${node.opacity ?? 1}`,
    node.rotate !== around?.rotate && `rotate ${node.rotate ?? 0}°`,
    node.scale !== undefined &&
      node.scale.join() !== around?.scale?.join() &&
      `scale ${node.scale[0] === node.scale[1] ? node.scale[0] : node.scale.join(",")}`,
    node.fill !== undefined && `fill ${node.fill}`,
    node.stroke !== undefined && `stroke ${node.stroke}`,
    node.text !== undefined && JSON.stringify(node.text),
    node.scheme !== undefined && `${node.scheme} only`,
    node.changing &&
      `~ ${node.changing.map((c) => `${c.value} ${seconds(c.from)}–${seconds(c.to)}`).join(", ")}`,
  ]
    .filter((part) => part !== false && part !== undefined)
    .join(" ");

const worthALine = (node: SceneNode): boolean =>
  node.kind !== "group" ||
  countOf(node) !== undefined ||
  !/^\d+$/.test(node.key.slice(node.key.lastIndexOf("/") + 1)) ||
  node.layers.length > 0 ||
  isLane(node.at) ||
  node.clip !== undefined ||
  node.mask !== undefined ||
  node.scheme !== undefined ||
  node.effects.length > 0;

const place = (look: string, at: string): string => {
  const [kind, ...rest] = look.split(" × ");

  return [kind, `at ${at}`, rest.join(" × ").trim()].filter((part) => part !== "").join(" ");
};

const frameText = (frame: DescribedFrame, byKey: ReadonlyMap<string, Entry>): Array<string> => {
  const lines: Array<{ indent: number; parent: string; key: string; look: string; at: string }> =
    [];
  const described = new Map(frame.nodes.map((node) => [node.key, node]));

  for (const node of frame.nodes) {
    const entry = byKey.get(node.key);
    if (!entry) {
      throw new Error(`Described node "${node.key}" must have a survey entry.`);
    }

    if (!worthALine(entry.node)) {
      continue;
    }
    const parents = entry.ancestors.slice(1).filter(worthALine);
    const parent = parents.at(-1)?.key ?? "";

    lines.push({
      indent: parents.length,
      parent,
      key: relative(node.key, parent || undefined),
      look: look(node, described.get(parent)),
      at: `${node.box[0]},${node.box[1]}`,
    });
  }

  const out: Array<string> = [];

  for (let i = 0; i < lines.length;) {
    const line = lines[i];
    if (!line) {
      throw new Error("A frame text run must start with a line.");
    }
    let j = i + 1;

    while (j < lines.length && !line.look.startsWith("group")) {
      const next = lines[j];
      if (
        !next ||
        next.parent !== line.parent ||
        next.indent !== line.indent ||
        next.look !== line.look
      ) {
        break;
      }
      j++;
    }
    const run = lines.slice(i, j);
    const pad = "  ".repeat(line.indent + 1);

    out.push(
      run.length === 1
        ? `${pad}${line.key} ${place(line.look, line.at)}`
        : `${pad}${keysText(run.map((r) => r.key))} ×${run.length} ${place(line.look, run.map((r) => r.at).join("; "))}`,
    );
    i = j;
  }

  return out;
};

const parentKey = (key: string) => key.split("/").slice(0, -1).join("/");

const textFor = (
  scene: Scene,
  entries: ReadonlyArray<Entry>,
  frames: ReadonlyArray<DescribedFrame>,
  timeline: ReadonlyArray<NodeTimeline>,
): string => {
  const { duration } = scene;
  const byKey = new Map(entries.map((entry) => [entry.node.key, entry]));
  const [width, height] = scene.size;
  const lines = [`scene ${width}×${height}, ${seconds(duration)}${scene.loop ? ", loops" : ""}`];

  const said: Array<{ keys: Array<string>; text: string }> = [];

  for (const line of timeline) {
    const text = timelineText(line, duration);
    const last = said.at(-1);
    const firstKey = last?.keys[0];

    if (
      last &&
      firstKey !== undefined &&
      last.text === text &&
      parentKey(firstKey) === parentKey(line.key)
    ) {
      last.keys.push(line.key);
    } else {
      said.push({ keys: [line.key], text });
    }
  }

  const listed = new Set(timeline.map((line) => line.key));

  const still = entries.filter(
    (entry) => entry.node.kind !== "group" && !listed.has(entry.node.key),
  ).length;

  lines.push("timeline:");

  for (const { keys, text } of said) {
    lines.push(`  ${keysText(keys)}: ${text}`);
  }

  if (still > 0) {
    lines.push(
      `  the ${still} other shapes, texts and images show when their groups do and never change`,
    );
  }

  for (const frame of frames) {
    lines.push(`at ${seconds(frame.t)}:`, ...frameText(frame, byKey));
  }

  return lines.join("\n");
};
