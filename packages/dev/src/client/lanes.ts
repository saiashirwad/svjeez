import type { LaneView } from "../workspace.ts";

/*
 * Names for lanes a person can read. A lane's key is the path the compiler gave its node, "#2/ray-0" or "#1/#3";
 * use the author's key when present, otherwise the name the renderer assigned to the factory call.
 */

export interface Row {
  readonly lane: LaneView;
  /** "ray-0", "north › bar", "Chain". */
  readonly name: string;
}

/** Lanes under one name stripped of its number: the rays of a map, the links of a chain. */
export interface LaneGroup {
  readonly id: string;
  readonly name: string;
  readonly rows: ReadonlyArray<Row>;
  /** The properties its lanes move, in order of first use: "opacity", "translate". */
  readonly props: ReadonlyArray<string>;
  readonly line?: number;
}

/** The names in a key, each without the "#n" the compiler numbers repeats with. */
const namesIn = (key: string): Array<string> =>
  key
    .split("/")
    .map((part) => part.replace(/#\d+$/, ""))
    .filter((part) => part !== "" && !part.startsWith("#"));

/** The name a person would call a lane by. */
export const nameOf = (lane: LaneView): string => {
  const names = namesIn(lane.key);
  const written = lane.name ?? (lane.source ? "line " + lane.source.line : "lane");

  const [head, last] = names.slice(-2);

  if (head === undefined) {
    return written;
  }

  if (last === undefined) {
    return /^\d+$/.test(head) ? written + " " + head : head;
  }

  return /^\d+$/.test(last) ? head + " " + last : head + " › " + last;
};

/** A name without the number that tells its repeats apart: "ray-3" and "ray 3" are both "ray". */
const baseOf = (name: string): string =>
  name
    .split(" › ")
    .map((part) => part.replace(/[\s_-]*\d+$/, "") || part)
    .join(" › ");

/** The lanes in groups, each in the order its first lane comes. */
export const groupLanes = (lanes: ReadonlyArray<LaneView>): Array<LaneGroup> => {
  const groups = new Map<
    string,
    { name: string; rows: Array<Row>; props: Set<string>; line?: number }
  >();

  for (const lane of lanes) {
    const name = nameOf(lane);
    const base = baseOf(name);
    const id = base;

    const group = groups.get(id) ?? {
      name: base,
      rows: [],
      props: new Set<string>(),
      ...(lane.source && { line: lane.source.line }),
    };

    group.rows.push({ lane, name });
    group.props.add(lane.lane);
    groups.set(id, group);
  }

  return [...groups].map(([id, group]) => ({
    id,
    name: group.name,
    rows: group.rows,
    props: [...group.props],
    ...(group.line !== undefined && { line: group.line }),
  }));
};
