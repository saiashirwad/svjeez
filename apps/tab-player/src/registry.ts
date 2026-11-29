import { TOOLS } from "@svjeez/tab";
import type { Highlight, TabTool } from "@svjeez/tab";

/** A way to draw notes: marks, colors or labels by chord tone. A file in `highlights/` default-exports one. */
export interface Highlighter {
  readonly id: string;
  readonly title: string;
  readonly description?: string;
  readonly notes: Highlight;
}

type Files<T> = Record<string, { readonly default: T | ReadonlyArray<T> }>;

const isMany = <T>(value: T | ReadonlyArray<T>): value is ReadonlyArray<T> =>
  typeof value === "object" && value !== null && Symbol.iterator in value;

const isOne = <T>(value: T | ReadonlyArray<T>): value is T => !isMany(value);

const collect = <T>(files: Files<T>): ReadonlyArray<T> => {
  const all: Array<T> = [];

  for (const { default: one } of Object.values(files)) {
    if (isMany(one)) {
      all.push(...one);
    } else if (isOne(one)) {
      all.push(one);
    }
  }

  return all;
};

// Files dropped into these folders join the registries; Vite reloads when one appears.
const toolFiles = import.meta.glob<{ default: TabTool | ReadonlyArray<TabTool> }>("../tools/*.ts", {
  eager: true,
});
const highlightFiles = import.meta.glob<{ default: Highlighter | ReadonlyArray<Highlighter> }>(
  "../highlights/*.ts",
  { eager: true },
);

/** The library's tools, then every tool file. */
export const tools: ReadonlyArray<TabTool> = [...TOOLS, ...collect(toolFiles)];

/** Tools from files, as opposed to the library's own. */
export const customTools: ReadonlyArray<TabTool> = collect(toolFiles);

export const highlighters: ReadonlyArray<Highlighter> = collect(highlightFiles);

export const highlighterOf = (id: string | null | undefined) =>
  highlighters.find((h) => h.id === id);

export const toolOf = (id: string) => tools.find((t) => t.id === id);
