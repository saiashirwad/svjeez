import type { Names } from "./names";
import { SceneError, located, placeOf } from "../model/scene-error";

import { EPSILON } from "../model/time";
import type { Seconds } from "../model/time";
import type { Animated, Box, Layer, SceneNode, Source, Vec } from "../model/ir";
import { atRest, isLane } from "../model/lane";
import { isDerived } from "./derived";
import { isAnchor } from "./refs";
import type { Anchor, ById, Place, Ref } from "./refs";
import { mixGeometry, outlineBoxOf } from "../model/geometry";
import {
  blendNumber,
  blendVec,
  breaksOf,
  commonPeriod,
  follow,
  laneFrom,
  valueAt,
} from "../model/sample";
import type { Idle } from "../model/sample";
import { hiddenOf } from "../model/dark";
import { isTrack } from "./track";
import { lookOf, paintedBoxOf } from "../model/painted";
import { PLACE_LIST, PLACES, homed, homeOf, pinned } from "./pin";
import type { TextAnchorPlace } from "./pin";
import { isArray, isPoint } from "../model/guards";

const laidOut = <T>(names: Names, key: string, run: () => T): T => {
  try {
    return run();
  } catch (error) {
    throw error instanceof Error ? located(error, names.whereOf(key)) : error;
  }
};

export interface Size {
  readonly width?: number | undefined;
  readonly height?: number | undefined;
}

interface ChildMeta {
  readonly name: string;
  readonly baseline?: number;
}

export type Arrange = (
  boxes: ReadonlyArray<Box>,
  where: string,
  meta?: ReadonlyArray<ChildMeta>,
) => {
  readonly slots: ReadonlyArray<Vec>;
  readonly box: Box;
  readonly sizes?: ReadonlyArray<Size | undefined>;
};

export type Connect = (
  ends: ReadonlyArray<Animated<Vec>>,
  children: ReadonlyArray<SceneNode>,
  duration: Seconds,
  /** When the connector is not seen, so what it draws there may hold. */
  idle: ReadonlyArray<Idle>,
) => Array<SceneNode>;

export type Settle =
  | {
      readonly kind: "arrange";
      readonly label: string;
      readonly arrange: Arrange;
      readonly resize?: (size: Size) => Arrange;
    }
  | {
      readonly kind: "connect";
      readonly label: string;
      readonly ends: ReadonlyArray<Vec | Anchor>;
      readonly connect: Connect;
    };

type Kind = SceneNode["kind"];

interface Note {
  readonly anchor?: Anchor;
  readonly arranged?: true;
  readonly placed: boolean;
  /** Its `at` was not written: an `anchor` alone puts the node at [0, 0]. */
  readonly implied?: boolean;
  readonly framed?: true;
  readonly still?: true;
  readonly kind: Kind;
  readonly pin?: TextAnchorPlace;
  readonly pinned?: true;
  readonly origin: Origin | undefined;
  /** Its own still `scale`, `rotate` and `skew`, which a layout measures it with. */
  readonly pose?: Pose;
  readonly settle?: Settle;
  readonly backdrop?: BackdropOf;
  /** The anchors of a shader's point fields, by field name. */
  readonly points?: Readonly<Record<string, Anchor>>;
}

export type BackdropOf = (box: Box) => SceneNode;

export type Aim = (
  read: (anchor: Anchor) => Animated<Vec>,
  self: () => {
    readonly box: Box;
    readonly origin: Vec;
    readonly layers: ReadonlyArray<Layer>;
    readonly home: Vec;
  },
) => Animated<Vec>;

export interface Notes {
  readonly nodes: Map<string, Note>;
  readonly refs: Map<Ref, string>;
  /** The node key of each `id` written in the scene, by its scoped id. */
  readonly ids: Map<string, { readonly key: string; readonly source?: Source }>;
  readonly aims: Map<string, Aim>;
  readonly onAnchor: Set<string>;
  readonly resized: Set<string>;
  readonly names: Names;
}

export const notes = (names: Names): Notes => ({
  nodes: new Map(),
  refs: new Map(),
  ids: new Map(),
  aims: new Map(),
  onAnchor: new Set(),
  resized: new Set(),
  names,
});

const where = (source: Source | undefined): string =>
  source ? placeOf(source) : "an unknown place";

/** Records the id a node was written with. Two nodes with one id in a scope is an error, and nothing renames either. */
export const noteId = (into: Notes, id: string, key: string, source: Source | undefined): void => {
  const taken = into.ids.get(id);

  if (taken !== undefined && taken.key !== key) {
    throw new SceneError(
      `Two nodes have the id "${id}": ${into.names.named(taken.key)} at ${where(taken.source)} and ${into.names.named(key)} at ${where(source)}.`,
      "Give each an id of its own; ids inside a component with an id are scoped by it.",
      into.names.whereOf(key),
    );
  }
  into.ids.set(id, { key, ...(source && { source }) });
};

export const noteResized = (
  into: Notes,
  merged: ReadonlyArray<SceneNode>,
  states: ReadonlyArray<ReadonlyArray<SceneNode>>,
): void => {
  for (const { key } of merged) {
    const boxes = states.flatMap((state) =>
      state.filter((node) => node.key === key).map((node) => node.box),
    );

    const first = boxes[0];
    if (
      boxes.length < states.length ||
      (first !== undefined && boxes.some((box) => !sameBox(box, first)))
    ) {
      into.resized.add(key);
    }
  }
};

/** What a morph's first state wrote about its nodes' own transform: the state visible at rest, which later states overwrite. */
export const restPoses = (
  into: Notes,
  list: ReadonlyArray<SceneNode>,
): Array<[string, Pick<Note, "pose" | "origin">]> =>
  list.flatMap((node) => {
    const note = into.nodes.get(node.key);
    const own: Array<[string, Pick<Note, "pose" | "origin">]> = note
      ? [[node.key, { ...(note.pose && { pose: note.pose }), origin: note.origin }]]
      : [];

    return node.kind === "group" ? [...own, ...restPoses(into, node.children)] : own;
  });

/** Puts back the transforms `restPoses` kept, so a layout around the morph measures its children as they rest. */
export const keepPoses = (
  into: Notes,
  kept: ReadonlyArray<[string, Pick<Note, "pose" | "origin">]>,
): void => {
  for (const [key, { pose, origin }] of kept) {
    const note = into.nodes.get(key);

    if (note) {
      const { pose: _later, ...rest } = note;
      into.nodes.set(key, { ...rest, origin, ...(pose && { pose }) });
    }
  }
};

const sameBox = (a: Box, b: Box): boolean =>
  [a.x - b.x, a.y - b.y, a.width - b.width, a.height - b.height].every(
    (d) => Math.abs(d) <= EPSILON,
  );

const DEG = Math.PI / 180;

/** A node's own still transform: what a layout container measures it with. */
export interface Pose {
  readonly scale: Vec;
  readonly rotate: number;
  readonly skew: number;
}

interface Written {
  readonly ref?: Ref;
  readonly scale?: unknown;
  readonly rotate?: unknown;
  readonly skew?: unknown;
  readonly at?: unknown;
  readonly implied?: boolean;
  readonly still?: boolean;
  readonly anchor?: TextAnchorPlace;
  readonly origin?: Origin | undefined;
}

/**
 * The part of a node's own `scale`, `rotate` and `skew` that holds still. A track is motion, like a motion layer,
 * so layout measures it as if it were not there; undefined when nothing still turns or scales it.
 */
const poseOf = ({ scale, rotate, skew }: Written): Pose | undefined => {
  const [sx, sy] = typeof scale === "number" ? [scale, scale] : isPoint(scale) ? scale : [1, 1];
  const turn = typeof rotate === "number" ? rotate : 0;
  const lean = typeof skew === "number" ? skew : 0;

  return sx === 1 && sy === 1 && turn === 0 && lean === 0
    ? undefined
    : { scale: [sx, sy], rotate: turn, skew: lean };
};

/** The box `box` covers once `pose` turns and scales it about `origin`: its corners' bounds, in the same frame. */
export const posedBox = (box: Box, origin: Vec, pose: Pose | undefined): Box => {
  if (!pose) {
    return box;
  }
  const corners = [
    [box.x, box.y],
    [box.x + box.width, box.y],
    [box.x, box.y + box.height],
    [box.x + box.width, box.y + box.height],
  ].map(([x = 0, y = 0]) => posedPoint([x, y], origin, pose));
  const xs = corners.map(([x]) => x);
  const ys = corners.map(([, y]) => y);
  const [x, y] = [Math.min(...xs), Math.min(...ys)];

  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
};

const posedPoint = ([x, y]: Vec, origin: Vec, { scale, rotate, skew }: Pose): Vec => {
  const angle = rotate * DEG;
  const lean = Math.tan(skew * DEG);
  const [px, py] = [x - origin[0], y - origin[1]];
  const [dx, dy] = [(px + lean * py) * scale[0], py * scale[1]];

  return [
    origin[0] + dx * Math.cos(angle) - dy * Math.sin(angle),
    origin[1] + dx * Math.sin(angle) + dy * Math.cos(angle),
  ];
};

/** The box a layout container places for a child: its box as its own still transform shows it. */
const seenBox = (
  names: Names,
  key: string,
  box: Box,
  origin: Vec,
  note: Note | undefined,
  label: string,
): Box => {
  if (note?.pose && note.origin && isFrameOrigin(note.origin)) {
    throw new SceneError(
      `${names.named(key)} turns or scales about { frame: [...] }, a point in its parent's coordinates, but the ${label} it sits in places it, so that point moves with where it lands.`,
      'Give origin a place such as "center", or a point from its box\'s top-left, such as [0, 0].',
      names.whereOf(key),
    );
  }

  return posedBox(box, origin, note?.pose);
};

export const note = (
  into: Notes,
  key: string,
  props: Written,
  kind: Kind,
  settle?: Settle,
  backdrop?: BackdropOf,
  points?: Note["points"],
): void => {
  const { ref } = props;
  const { names } = into;
  const point = props.at;
  const pose = poseOf(props);

  if (ref) {
    if (ref.named) {
      throw new SceneError(
        `${names.named(key)} is given ref: ${ref.label}, but ref("id") finds a node by its id, never given.`,
        `Give the node id: "${ref.named.id}", and pass its ref only what ref() makes.`,
        names.whereOf(key),
      );
    }

    if (ref.within) {
      throw new SceneError(
        `${names.named(key)} is given ref: ${ref.label}, but a part is found inside its node, never given.`,
        "Give the node a ref() of its own.",
        names.whereOf(key),
      );
    }
    const taken = into.refs.get(ref);

    if (taken !== undefined && taken !== key) {
      throw new SceneError(
        `A ref is on two nodes, ${names.namedAt(taken)} and ${names.named(key)}.`,
        "A ref names one node: make another with ref().",
        names.whereOf(key),
      );
    }
    into.refs.set(ref, key);
  }

  into.nodes.set(key, {
    ...(isAnchor(point) && { anchor: point }),
    placed: props.at !== undefined,
    ...(props.implied && { implied: true }),
    ...(props.at !== undefined &&
      (props.anchor === undefined || props.anchor === "origin") && { framed: true }),
    ...(props.still && { still: true }),
    kind,
    ...(props.anchor !== undefined && props.anchor !== "origin" && { pin: props.anchor }),
    origin: props.origin,
    ...(pose && { pose }),
    ...(settle && { settle }),
    ...(backdrop && { backdrop }),
    ...(points && { points }),
  });
};

const behind = (backdrop: BackdropOf | undefined, node: SceneNode, box: Box): Array<SceneNode> => {
  if (!backdrop) {
    return [];
  }
  const drawn = backdrop(box);

  return [{ ...drawn, ...(node.source && { source: node.source }) }];
};

const resizedWithin = (node: SceneNode, resized: ReadonlySet<string>): string | undefined => {
  if (resized.has(node.key)) {
    return node.key;
  }

  if (node.kind !== "group") {
    return undefined;
  }

  for (const child of node.children) {
    const found = resizedWithin(child, resized);

    if (found !== undefined) {
      return found;
    }
  }

  return undefined;
};

interface Draft {
  readonly node: SceneNode;
  readonly parent: Draft | undefined;
  note: Note | undefined;
  children: Array<Draft>;
  at: Animated<Vec>;
  box: Box;
  origin: Vec;
  homed: boolean;
  placing: 0 | 1 | 2;
  measuring: 0 | 1 | 2;
}

const draft = (node: SceneNode, parent: Draft | undefined, nodes: Notes["nodes"]): Draft => {
  const note = nodes.get(node.key);

  const own: Draft = {
    node,
    parent,
    note,
    children: [],
    at: node.at,
    box: node.box,
    origin: node.origin,
    homed: note?.kind !== "group" || !note.placed || note.framed === true || note.pinned === true,
    placing: 0,
    measuring: node.kind === "group" ? 0 : 2,
  };

  if (node.kind === "group") {
    own.children = node.children.map((child) => draft(child, own, nodes));
  }

  return own;
};

interface Spanned {
  readonly at: Animated<Vec>;
  readonly box: Box;
  readonly origin?: Vec;
  readonly note?: { readonly pose?: Pose; readonly origin: Origin | undefined } | undefined;
}

/** The box around children as their at places them and their own still transform shows them, in their parent's frame. */
export const around = (children: ReadonlyArray<Spanned>): Box => {
  if (children.length === 0) {
    return { x: 0, y: 0, width: 0, height: 0 };
  }
  const xs: Array<number> = [];
  const ys: Array<number> = [];

  for (const child of children) {
    const [x, y] = atRest(child.at);
    const { pose, origin: written } = child.note ?? {};
    // A frame origin is a point in the parent's frame; in the child's own it is that point less its at.
    const origin: Vec =
      written && isFrameOrigin(written)
        ? [written.frame[0] - x, written.frame[1] - y]
        : (child.origin ?? [0, 0]);
    const box = posedBox(child.box, origin, pose);

    xs.push(x + box.x, x + box.x + box.width);
    ys.push(y + box.y, y + box.y + box.height);
  }

  const [x, y] = [Math.min(...xs), Math.min(...ys)];

  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
};

/** `around`, for nodes whose notes are kept in `notes`. */
export const aroundNodes = (list: ReadonlyArray<SceneNode>, { nodes }: Notes): Box =>
  around(list.map((node) => ({ ...node, note: nodes.get(node.key) })));

/** A group's measured box with the axes its `width` or `height` fixes set from its own 0 to that length. */
export const sizedBox = (box: Box, size: Size | undefined): Box =>
  size === undefined
    ? box
    : {
        ...(size.width === undefined
          ? { x: box.x, width: box.width }
          : { x: 0, width: size.width }),
        ...(size.height === undefined
          ? { y: box.y, height: box.height }
          : { y: 0, height: size.height }),
      };

/**
 * What a node with a `clip` contributes to layout: its content box cut to the clip's bounds, in its own frame.
 * An animated clip counts as the union of its keyframes' bounds, so layout never moves while it plays.
 */
export const clippedBox = (box: Box, clip: SceneNode["clip"]): Box => {
  if (clip === undefined) {
    return box;
  }
  const cuts = (isLane(clip) ? clip.keys.map((key) => key.value) : [clip]).map(outlineBoxOf);
  const left = Math.min(...cuts.map((cut) => cut.x));
  const top = Math.min(...cuts.map((cut) => cut.y));
  const right = Math.max(...cuts.map((cut) => cut.x + cut.width));
  const bottom = Math.max(...cuts.map((cut) => cut.y + cut.height));
  const x = Math.max(box.x, left);
  const y = Math.max(box.y, top);

  return {
    x,
    y,
    width: Math.max(0, Math.min(box.x + box.width, right) - x),
    height: Math.max(0, Math.min(box.y + box.height, bottom) - y),
  };
};

/**
 * Where `rotate`, `scale`, and `skew` pivot.
 * - a place name, such as `"center"` (the default) or `"topLeft"`, on the node's box
 * - `[x, y]` measured from the box's top-left
 * - `"at"` for the point its `at` places
 * - `"own"` for the node's own `[0, 0]`, wherever its `at` puts it
 * - `{ own: [x, y] }` for a point in the node's own coordinates
 * - `{ frame: [x, y] }` for a point in the parent's coordinates
 */
export type Origin = Place | Vec | "at" | "own" | { readonly own: Vec } | { readonly frame: Vec };

const isOwnOrigin = (origin: Origin): origin is { readonly own: Vec } =>
  typeof origin === "object" && origin !== null && !Array.isArray(origin) && "own" in origin;

const isFrameOrigin = (origin: Origin): origin is { readonly frame: Vec } =>
  typeof origin === "object" && origin !== null && !Array.isArray(origin) && "frame" in origin;

export const originOf = (
  names: Names,
  origin: Origin | undefined,
  box: Box,
  key: string,
  home: () => Vec,
): Vec => {
  if (origin === undefined) {
    return [box.x + box.width / 2, box.y + box.height / 2];
  }

  if (origin === "at") {
    return home();
  }

  if (origin === "own") {
    return [0, 0];
  }

  if (isOwnOrigin(origin)) {
    if (!isPoint(origin.own)) {
      throw new SceneError(
        `origin on ${names.named(key)} needs a finite own point [x, y], got ${JSON.stringify(origin.own)}.`,
        undefined,
        names.whereOf(key),
      );
    }

    return origin.own;
  }

  if (isArray(origin)) {
    return [box.x + origin[0], box.y + origin[1]];
  }

  if (isFrameOrigin(origin)) {
    if (!isPoint(origin.frame)) {
      throw new SceneError(
        `origin on ${names.named(key)} needs a finite frame point [x, y], got ${JSON.stringify(origin.frame)}.`,
        undefined,
        names.whereOf(key),
      );
    }

    return origin.frame;
  }

  if (!Object.hasOwn(PLACES, origin)) {
    throw new SceneError(
      `origin on ${names.named(key)} takes a place, one of ${PLACE_LIST}, a point measured from its box's top-left, such as [20, 0], "own" for its own [0, 0] (where its at puts it), { own: [x, y] } in its own coordinates, { frame: [x, y] } in its parent's coordinates, or "at" for the point its at places, got ${JSON.stringify(origin)}.`,
      undefined,
      names.whereOf(key),
    );
  }
  const [u, v] = PLACES[origin];

  return [box.x + box.width * u, box.y + box.height * v];
};

const turns = (layer: Layer): boolean =>
  isLane(layer.rotate) ||
  isLane(layer.scale) ||
  isLane(layer.skew) ||
  layer.skew !== 0 ||
  layer.rotate !== 0 ||
  layer.scale[0] !== 1 ||
  layer.scale[1] !== 1;

export const outward = (
  p: Vec,
  at: Vec,
  origin: Vec,
  layers: ReadonlyArray<Layer>,
  t: Seconds,
): Vec => {
  let [x, y] = p;

  for (const layer of [...layers].reverse()) {
    const [sx, sy] = valueAt(layer.scale, t, blendVec);
    const angle = valueAt(layer.rotate, t, blendNumber) * DEG;
    const lean = Math.tan(valueAt(layer.skew, t, blendNumber) * DEG);
    const [ox, oy] = valueAt(layer.offset, t, blendVec);
    const [px, py] = [x - origin[0], y - origin[1]];
    const [dx, dy] = [(px + lean * py) * sx, py * sy];

    x = origin[0] + ox + dx * Math.cos(angle) - dy * Math.sin(angle);
    y = origin[1] + oy + dx * Math.sin(angle) + dy * Math.cos(angle);
  }

  return [x + at[0], y + at[1]];
};

const inward = (
  names: Names,
  p: Vec,
  at: Vec,
  origin: Vec,
  layers: ReadonlyArray<Layer>,
  t: Seconds,
  key: string,
): Vec => {
  let [x, y] = [p[0] - at[0], p[1] - at[1]];

  for (const layer of layers) {
    const [sx, sy] = valueAt(layer.scale, t, blendVec);
    const angle = -valueAt(layer.rotate, t, blendNumber) * DEG;
    const lean = Math.tan(valueAt(layer.skew, t, blendNumber) * DEG);
    const [ox, oy] = valueAt(layer.offset, t, blendVec);
    const [dx, dy] = [x - origin[0] - ox, y - origin[1] - oy];

    if (Math.abs(sx) < EPSILON || Math.abs(sy) < EPSILON) {
      throw new SceneError(
        `An anchor is resolved inside ${names.named(key)}, which is scaled to 0 at ${t}s, so no point maps into it.`,
        "Attach to a node outside it.",
        names.whereOf(key),
      );
    }

    const v = (dx * Math.sin(angle) + dy * Math.cos(angle)) / sy;

    x = origin[0] + (dx * Math.cos(angle) - dy * Math.sin(angle)) / sx - lean * v;
    y = origin[1] + v;
  }

  return [x, y];
};

const TOLERANCE = 0.05;

const joinPoint = ([x, y]: ReadonlyArray<number>): Vec => {
  if (x === undefined || y === undefined) {
    throw new Error("A sampled point needs two coordinates.");
  }
  return [x, y];
};

const slotAt = (slots: ReadonlyArray<Vec>, index: number): Vec => {
  const slot = slots[index];
  if (slot === undefined) {
    throw new SceneError(`Layout did not provide a slot for child ${index + 1}.`);
  }
  return slot;
};

export const settle = <G extends SceneNode & { readonly kind: "group" }>(
  root: G,
  { nodes, refs, ids, aims, resized, names }: Notes,
  duration: Seconds,
): G => {
  const top = draft(root, undefined, nodes);
  const byKey = new Map<string, Draft>();

  const index = (d: Draft): void => {
    byKey.set(d.node.key, d);
    d.children.forEach(index);
  };

  index(top);
  top.placing = 2;
  top.measuring = 2;

  const loop = (d: Draft, what: string): never => {
    throw new SceneError(
      `${names.named(d.node.key)} can't be placed: its ${what} depends on itself, through an anchor or a container.`,
      "Anchor it to a node outside it, or give a node that turns or scales an origin.",
      names.whereOf(d.node.key),
    );
  };

  const attached = new Map<Draft, Array<string>>();

  const keyOfId = ({ id, scope }: ById, label: string, source: Source | undefined): string => {
    for (let depth = scope.length; depth >= 0; depth--) {
      const found = ids.get([...scope.slice(0, depth), id].join("/"));

      if (found) {
        return found.key;
      }
    }

    const known = [...ids.keys()];

    throw new SceneError(
      `${label} names the id "${id}", but no node has it.${known.length > 0 ? ` The ids written are ${known.map((each) => `"${each}"`).join(", ")}.` : " No node has an id."}`,
      `Give a node id: "${id}", or ref an id that is written.`,
      source && { source },
    );
  };

  const target = (anchor: Anchor): Draft => {
    if (anchor.of === "canvas") {
      return top;
    }
    const { within } = anchor.of;
    const owner = within?.ref ?? anchor.of;
    const key = owner.named ? keyOfId(owner.named, anchor.label, owner.source) : refs.get(owner);

    if (key === undefined) {
      throw new SceneError(
        `${anchor.label} is a ref that is on no node.`,
        "Pass it to one node as its ref.",
        owner.source && { source: owner.source },
      );
    }

    const ownerDraft = byKey.get(key);
    if (ownerDraft === undefined) {
      throw new SceneError(
        `${anchor.label} refers to a node outside this scene.`,
        undefined,
        names.whereOf(key),
      );
    }
    if (!within) {
      return ownerDraft;
    }

    for (let step = 1; step <= within.path.length; step++) {
      const part = `${key}/${within.path.slice(0, step).join("/")}`;
      const sharing = names.sharing(part);

      if (sharing) {
        throw new SceneError(
          `${anchor.label} is ambiguous: lists in ${names.named(part.slice(0, part.lastIndexOf("/")))} each hold a part keyed "${within.path[step - 1]}". They are ${sharing.map((each) => `"${each.slice(key.length + 1)}"`).join(", ")}.`,
          "Give the lists' items keys apart, as in key: `a-${i}` and key: `b-${i}`.",
          owner.source && { source: owner.source },
        );
      }
    }

    const found = byKey.get(`${key}/${within.path.join("/")}`);

    if (found) {
      return found;
    }

    const near = ownerDraft.children.map((child) => child.node.key.slice(key.length + 1));

    throw new SceneError(
      `${names.named(key)} has no part "${within.path.join("/")}", but ${anchor.label} asks for it.${near.length > 0 ? ` The parts right inside it are ${near.map((name) => `"${name}"`).join(", ")}.` : " It has none."}`,
      undefined,
      names.whereOf(key),
    );
  };

  const folds = (d: Draft): boolean =>
    d.note?.settle?.kind === "arrange" &&
    !d.note.anchor &&
    d.note.placed &&
    !isLane(d.node.at) &&
    d.node.clip === undefined &&
    d.node.mask === undefined;

  const measure = (d: Draft): void => {
    if (d.measuring === 2) {
      return;
    }

    if (d.measuring === 1) {
      loop(d, "box");
    }
    d.measuring = 1;
    const { settle: asked } = d.note ?? {};
    let pivot: Vec | undefined;

    if (asked?.kind === "connect") {
      const idle = idleOf(d);

      const ends = asked.ends.map((end, i) => {
        if (isAnchor(end)) {
          return resolve(end, d, idle);
        }

        if (!isPoint(end)) {
          throw new SceneError(
            `${names.named(d.node.key)} is given ${isTrack(end) || isDerived(end) ? "a track" : String(end)} for its ${i === 0 ? "from" : "to"}, but an end is a point or an anchor.`,
            `To move an end, attach it to a ref's anchor, as in ${i === 0 ? "from" : "to"}: card.left, and move the node it is attached to.`,
            names.whereOf(d.node.key),
          );
        }

        return end;
      });

      attached.set(
        d,
        asked.ends.flatMap((end) =>
          isAnchor(end) && end.of !== "canvas" ? [target(end).node.key] : [],
        ),
      );
      d.children = asked
        .connect(
          ends,
          d.children.map((child) => child.node),
          duration,
          idle,
        )
        .map((child) => ({ ...draft(child, d, nodes), placing: 2, measuring: 2 }));
      d.children.forEach(index);
      d.box = around(d.children);
    } else if (asked?.kind === "arrange") {
      for (const child of d.children) {
        const changing = resizedWithin(child.node, resized);

        if (changing !== undefined) {
          throw new SceneError(
            `${names.named(d.node.key)} lays out ${names.named(changing)}, which a morph() resizes, brings in or takes away inside a sequence(), so the ${asked.label} can't make room for it.`,
            `Put the ${asked.label} inside the sequence(), or inside the morph's states, so each state is laid out on its own.`,
            names.whereOf(d.node.key),
          );
        }

        placedInside(names, child.node.key, child.note, asked.label);
        measure(child);
      }

      const seen = (child: Draft): Box =>
        seenBox(names, child.node.key, child.box, child.origin, child.note, asked.label);

      const meta: Array<ChildMeta> = d.children.map((child) => ({
        name: names.named(child.node.key),
        ...(child.node.kind === "text" &&
          child.node.lines[0] !== undefined && {
            baseline:
              posedPoint([child.box.x, child.node.lines[0].at[1]], child.origin, {
                scale: [1, 1],
                rotate: 0,
                skew: 0,
                ...child.note?.pose,
              })[1] - seen(child).y,
          }),
      }));

      const { slots, box, sizes } = laidOut(names, d.node.key, () =>
        asked.arrange(d.children.map(seen), names.named(d.node.key), meta),
      );

      d.children.forEach((child, i) => {
        const want = sizes?.[i];
        const childNote = child.note;
        const own = childNote?.settle;

        if (!want || !childNote || own?.kind !== "arrange" || !own.resize) {
          return;
        }

        if (childNote.pose) {
          throw new SceneError(
            `${names.named(d.node.key)} stretches ${names.named(child.node.key)}, but it is scaled, turned or skewed, so stretching its box would not fill the ${asked.label}.`,
            `Drop stretch and give ${names.named(child.node.key)} its own width or height, or drop its scale, rotate and skew.`,
            names.whereOf(child.node.key),
          );
        }
        child.note = { ...childNote, settle: { ...own, arrange: own.resize(want) } };
        child.children = child.children.filter((each) => !each.node.authored?.backdrop);
        child.measuring = 0;
        measure(child);
      });

      const folded = folds(d);

      const home =
        folded && !d.homed
          ? pinned(d.note?.pin, box, `${names.named(d.node.key)}`)
          : ([0, 0] as const);

      const [x, y] = folded ? [atRest(d.at)[0] - home[0], atRest(d.at)[1] - home[1]] : [0, 0];

      if (folded) {
        d.homed = true;
        pivot = [x + home[0], y + home[1]];
      }

      d.children.forEach((child, i) => {
        const slot = slotAt(slots, i);
        const shown = seen(child);
        child.at = [x + slot[0] - shown.x, y + slot[1] - shown.y];
        child.placing = 2;
      });
      d.box = { ...box, x: box.x + x, y: box.y + y };

      const backdrops = behind(d.note?.backdrop, d.node, d.box).map((node) => ({
        ...draft(node, d, nodes),
        placing: 2 as const,
        measuring: 2 as const,
      }));

      backdrops.forEach(index);
      d.children = [...backdrops, ...d.children];

      if (folded) {
        d.at = [0, 0];
      }
    } else {
      for (const child of d.children) {
        place(child);
        measure(child);
      }

      d.box =
        d.note?.arranged || d.node.authored?.count || d.node.authored?.frame
          ? d.node.box
          : clippedBox(sizedBox(around(d.children), d.node.authored?.size), d.node.clip);
    }

    d.origin = originOf(
      names,
      d.note?.origin,
      d.box,
      d.node.key,
      () =>
        pivot ??
        homeOf(names, d.note?.kind ?? d.node.kind, d.node, d.note?.pin, d.box, unmoved(d.note)),
    );
    d.measuring = 2;
  };

  const place = (d: Draft): void => {
    if (d.placing === 2) {
      return;
    }
    const parent = d.parent;
    // The root is marked placed before traversal; every draft placed here is its descendant.
    if (parent === undefined) {
      throw new Error("An unplaced node must have a parent frame.");
    }

    if (d.placing === 1) {
      loop(d, "place");
    }
    d.placing = 1;

    if (folds(d)) {
      measure(d);
    } else if (d.parent?.note?.settle?.kind === "arrange") {
      measure(d.parent);

      return;
    }

    const { anchor } = d.note ?? {};

    const aim = aims.get(d.node.key);

    const home = (): Vec => {
      measure(d);

      return homeOf(
        names,
        d.note?.kind ?? d.node.kind,
        d.node,
        d.note?.pin,
        d.box,
        unmoved(d.note),
      );
    };

    if (anchor) {
      d.at = homed(resolve(anchor, parent), home());
    } else if (aim) {
      d.at = homed(
        aim(
          (to) => resolve(to, parent),
          () => {
            measure(d);

            return { box: d.box, origin: d.origin, layers: d.node.layers, home: home() };
          },
        ),
        home(),
      );
    } else if (!d.homed) {
      d.at = homed(d.at, home());
    }
    d.homed = true;
    d.placing = 2;
  };

  const ready = (d: Draft): void => {
    place(d);

    if (d.node.layers.some(turns)) {
      measure(d);
    }
  };

  const chain = (from: Draft, to: Draft | undefined): Array<Draft> => {
    const out: Array<Draft> = [];

    for (let d: Draft | undefined = from; d && d !== to; d = d.parent) {
      out.push(d);
    }

    return out;
  };

  /** When nothing `d` draws is seen: it, or a group around it, holds at opacity 0. */
  const idleOf = (d: Draft): Array<Idle> =>
    hiddenOf(
      chain(d, undefined).map((each) => each.node),
      duration,
    );

  /** The point `anchor` names, in `frame`'s space. `idle` is when only `frame` reads it and is not seen, so it may hold. */
  const resolve = (anchor: Anchor, frame: Draft, idle: ReadonlyArray<Idle> = []): Animated<Vec> => {
    const node = target(anchor);

    measure(node);
    const point = anchor.on(node.box);
    const shape = node.node;
    const outline = shape.kind === "shape" && isLane(shape.geometry) ? shape.geometry : undefined;
    const look = shape.kind === "shape" ? lookOf(shape) : undefined;

    const pointAt = (t: Seconds): Vec =>
      outline
        ? anchor.on(
            paintedBoxOf(
              valueAt(outline, t, (a, b, u) => mixGeometry(a, b, u, `"${shape.key}"`)),
              look,
            ),
          )
        : point;

    const above = new Set(chain(frame, undefined));
    const common = chain(node, undefined).find((d) => above.has(d));
    const up = chain(node, common);
    const down = chain(frame, common).reverse();

    for (const d of [...up, ...down]) {
      ready(d);
    }

    const at = (t: Seconds): Vec => {
      let p = pointAt(t);

      for (const d of up) {
        p = outward(p, valueAt(d.at, t, blendVec), d.origin, d.node.layers, t);
      }

      for (const d of down) {
        p = inward(names, p, valueAt(d.at, t, blendVec), d.origin, d.node.layers, t, d.node.key);
      }

      return p;
    };

    const moving: Array<Animated<unknown>> = [
      ...(outline ? [outline] : []),
      ...[...up, ...down].flatMap((d) => [
        d.at,
        ...d.node.layers.flatMap((layer) => [layer.offset, layer.rotate, layer.scale, layer.skew]),
      ]),
    ];

    if (!moving.some(isLane)) {
      return at(0);
    }
    const period = commonPeriod(moving);

    if (period !== undefined) {
      const lane = laneFrom(
        follow(at, breaksOf(moving, period), TOLERANCE, [], moving, true),
        joinPoint,
      );

      return isLane(lane) ? { ...lane, period } : lane;
    }

    return laneFrom(
      follow(at, breaksOf(moving, duration), TOLERANCE, [], moving, true, idle),
      joinPoint,
    );
  };

  for (const d of byKey.values()) {
    place(d);
    measure(d);
  }

  const contains = (d: Draft | undefined): boolean =>
    d?.note?.settle?.kind === "arrange" || d?.note?.arranged === true;

  const flattens = (d: Draft): d is Draft & { at: Vec } =>
    contains(d) &&
    contains(d.parent) &&
    !isLane(d.at) &&
    (d.at[0] !== 0 || d.at[1] !== 0) &&
    d.node.layers.length === 0 &&
    d.node.effects.length === 0 &&
    d.node.clip === undefined &&
    d.node.mask === undefined;

  const shaded = (d: Draft): Pick<SceneNode, "shader"> => {
    const { shader } = d.node;
    const { points } = d.note ?? {};

    if (!shader || !points) {
      return {};
    }
    const [x, y] = [d.box.x, d.box.y];

    return {
      shader: {
        ...shader,
        fields: shader.fields.map((field) => {
          const anchor = field.kind === "point" ? points[field.name] : undefined;

          if (field.kind !== "point" || !anchor) {
            return field;
          }
          const [px, py] = atRest(resolve(anchor, d));

          return { ...field, value: [px - x, py - y] };
        }),
      },
    };
  };

  const build = (d: Draft): SceneNode => {
    const ends = attached.get(d);

    const frameOrigin =
      d.note?.origin && isFrameOrigin(d.note.origin) ? d.note.origin.frame : undefined;

    const settledAt = atRest(d.at);

    const origin: Vec = frameOrigin
      ? [frameOrigin[0] - settledAt[0], frameOrigin[1] - settledAt[1]]
      : d.origin;

    const placed = {
      ...d.node,
      ...shaded(d),
      at: d.at,
      box: d.box,
      origin,
      ...(ends && ends.length > 0 && { authored: { ...d.node.authored, ends } }),
    };

    if (placed.kind !== "group") {
      return placed;
    }
    const children = d.children.map(build);

    if (!flattens(d)) {
      return { ...placed, children };
    }
    const [x, y] = d.at;

    return {
      ...placed,
      at: [0, 0],
      box: { ...d.box, x: d.box.x + x, y: d.box.y + y },
      origin: [d.origin[0] + x, d.origin[1] + y],
      children: children.map((child) => ({ ...child, at: homed(child.at, [-x, -y]) })),
    };
  };

  // SAFETY: the root is drafted from a group and built back from that draft, so it is still the same kind of group.
  // The generic also carries caller-owned root metadata, preserved by build's spread.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  return build(top) as G;
};

export const outsider = (node: SceneNode, notes: Notes): string | undefined => {
  const own = notes.nodes.get(node.key);

  if (
    own?.anchor ||
    own?.points ||
    own?.settle?.kind === "connect" ||
    notes.onAnchor.has(node.key)
  ) {
    return node.key;
  }

  if (node.kind !== "group") {
    return undefined;
  }

  for (const child of node.children) {
    const found = outsider(child, notes);

    if (found !== undefined) {
      return found;
    }
  }

  return undefined;
};

export const arrangeState = (list: ReadonlyArray<SceneNode>, into: Notes): Array<SceneNode> => {
  const { names } = into;
  const first = new Map<string, Note | undefined>();

  const arranged = (node: SceneNode, size?: Size): SceneNode => {
    if (node.kind !== "group") {
      return node;
    }

    if (!first.has(node.key)) {
      first.set(node.key, into.nodes.get(node.key));
    }
    const note = first.get(node.key);
    const given = note?.settle;

    const asked =
      size && given?.kind === "arrange" && given.resize
        ? { ...given, arrange: given.resize(size) }
        : given;

    const children = (
      asked?.kind === "arrange"
        ? node.children.filter((child) => !child.authored?.backdrop)
        : node.children
    ).map((child) => arranged(child));

    const pin = (box: Box): Animated<Vec> => {
      if (
        note?.kind !== "group" ||
        !note.placed ||
        note.framed ||
        note.pinned ||
        note.anchor ||
        outsider(node, into) !== undefined
      ) {
        return node.at;
      }

      const current = into.nodes.get(node.key);
      if (current === undefined) {
        throw new Error("A placed group must retain its layout note.");
      }
      into.nodes.set(node.key, { ...current, pinned: true });

      return homed(node.at, pinned(note?.pin, box, `${names.named(node.key)}`));
    };

    if (asked?.kind !== "arrange") {
      const box =
        node.authored?.count || node.authored?.frame
          ? node.box
          : clippedBox(
              sizedBox(
                around(children.map((child) => ({ ...child, note: into.nodes.get(child.key) }))),
                node.authored?.size,
              ),
              node.clip,
            );

      return {
        ...node,
        children,
        box,
        at: pin(box),
        origin: originOf(names, note?.origin, box, node.key, () =>
          homeOf(names, node.kind, node, note?.pin, box, unmoved(note)),
        ),
      };
    }

    for (const child of children) {
      placedInside(names, child.key, into.nodes.get(child.key), asked.label);
      const inside = outsider(child, into);

      if (inside !== undefined) {
        throw new SceneError(
          `A ${asked.label} in a morph() state holds ${names.named(inside)}, which is placed by an anchor, a track going to an anchor, or as an arrow's end. A morph arranges each state on its own, before anchors are known.`,
          `Attach it outside the ${asked.label}, or outside the morph.`,
          names.whereOf(inside),
        );
      }
    }

    const seen = (child: SceneNode): Box =>
      seenBox(names, child.key, child.box, child.origin, into.nodes.get(child.key), asked.label);

    const { slots, box, sizes } = laidOut(names, node.key, () =>
      asked.arrange(children.map(seen), names.named(node.key)),
    );

    if (note === undefined) {
      throw new Error("An arranged group must have a layout note.");
    }
    const { settle: _arranged, backdrop, ...kept } = note;

    into.nodes.set(node.key, { ...kept, arranged: true });

    const placed = children.map((child, i) => {
      const want = sizes?.[i];

      if (!want) {
        return child;
      }
      const raw = node.children.find((each) => each.key === child.key);
      const own = first.get(child.key)?.settle;

      if (own?.kind !== "arrange" || !own.resize) {
        return child;
      }
      if (into.nodes.get(child.key)?.pose) {
        throw new SceneError(
          `${names.named(node.key)} stretches ${names.named(child.key)}, but it is scaled, turned or skewed, so stretching its box would not fill the ${asked.label}.`,
          `Drop stretch and give ${names.named(child.key)} its own width or height, or drop its scale, rotate and skew.`,
          names.whereOf(child.key),
        );
      }
      if (raw === undefined) {
        throw new Error("An arranged child must belong to its source group.");
      }
      return arranged(raw, want);
    });

    return {
      ...node,
      box,
      at: pin(box),
      origin: originOf(names, note.origin, box, node.key, () =>
        homeOf(names, node.kind, node, note.pin, box, unmoved(note)),
      ),
      children: [
        ...behind(backdrop, node, box),
        ...placed.map((child, i) => {
          const slot = slotAt(slots, i);
          const shown = seen(child);
          return {
            ...child,
            at: [slot[0] - shown.x, slot[1] - shown.y] as const,
          };
        }),
      ],
    };
  };

  return list.map((node) => arranged(node));
};

const unmoved = (note: Note | undefined): boolean => note?.framed === true || note?.still === true;

const placedInside = (names: Names, key: string, note: Note | undefined, label: string): void => {
  if (note?.placed && note.settle?.label === "align()") {
    throw new SceneError(
      `${names.named(key)} places itself against the canvas or a ref, so it can't sit inside the ${label}, which places its children.`,
      `Move the align() out of the ${label} into a group(), and put what it centers inside the align().`,
      names.whereOf(key),
    );
  }

  if (note?.placed && !note.implied) {
    throw new SceneError(
      `${names.named(key)} has its own at, but the ${label} it sits in places it.`,
      "Drop its at; to nudge it, give it a motion layer with an offset.",
      names.whereOf(key),
    );
  }

  if (note?.pin !== undefined) {
    throw new SceneError(
      `${names.named(key)} has anchor=${JSON.stringify(note.pin)}, but the ${label} it sits in lines up its box itself.`,
      `Drop anchor, and say where children sit with the ${label}'s own align, justify or place.`,
      names.whereOf(key),
    );
  }
};

const placing = (
  names: Names,
  anchor: Anchor | undefined,
  refs: ReadonlyMap<Ref, string>,
): string => {
  if (!anchor) {
    return "at a point";
  }
  const owner = anchor.of === "canvas" ? undefined : refs.get(anchor.of.within?.ref ?? anchor.of);

  return `at ${owner === undefined ? anchor.label : anchor.label.replace(/^ref\(\)/, names.named(owner))}`;
};

export const sameAnchors = (
  list: ReadonlyArray<SceneNode>,
  { nodes, refs, names }: Notes,
  seen: Map<string, Anchor | undefined>,
): void => {
  const visit = (node: SceneNode): void => {
    const anchor = nodes.get(node.key)?.anchor;

    if (seen.has(node.key)) {
      const before = seen.get(node.key);

      const alike =
        before === anchor || (before?.of === anchor?.of && before?.label === anchor?.label);

      if (!alike) {
        throw new SceneError(
          `${names.named(node.key)} is placed ${placing(names, before, refs)} in one morph() state and ${placing(names, anchor, refs)} in another. A morph blends points, not anchors.`,
          "Place it the same way in every state, or put it in a group() placed at the anchor in every state and move it inside.",
          names.whereOf(node.key),
        );
      }
    } else {
      seen.set(node.key, anchor);
    }

    if (node.kind === "group") {
      node.children.forEach(visit);
    }
  };

  list.forEach(visit);
};
