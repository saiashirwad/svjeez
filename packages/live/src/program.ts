import { Effect } from "effect";
import type { StandardSchemaV1 } from "svjeez";
import { parse } from "svjeez/params";
import type { Schema } from "svjeez/params";
import {
  SceneError,
  componentMeta,
  emitBuild,
  isComponent,
  isScene,
  isStandardJsonSchema,
} from "svjeez/render";
import type { Scene, SvgBuild } from "svjeez/render";

import { RenderError } from "./schema.ts";
import { NO_PARAMS, schemaOf, toJson } from "./param-schema.ts";
import type { Controls } from "./signals.ts";
import type { Signals } from "./schema.ts";
import type { JsonSchema } from "./types.ts";
import type { JsonObject } from "./schema.ts";

/** A component a scene file exports: its props as a Standard Schema, and as JSON Schema when the schema can write itself as one. */
export interface ComponentEntry {
  readonly props?: StandardSchemaV1;
  readonly jsonSchema?: JsonSchema;
}

/** What a render makes: the SVG, what the backend warns it cannot draw faithfully, every animated lane, and the clock. */
export type Rendered = SvgBuild;

/** `export const controls = (signals) => ({ ...signals, rhythm: derive(…) })`: a scene's own controls, made from its signals. */
export type ControlsOf = (signals: Signals) => Controls;

/** A compiled scene: draw it with params, and what it declares for a host to build a form from. */
export interface Program {
  readonly render: (params?: JsonObject) => Effect.Effect<Rendered, RenderError>;
  /** Every `component()` the scene files and the add-on libraries they import export, by `module#exportName`: `/groups/a/card.ts#Card`, `wedding#Card`. */
  readonly components: Readonly<Record<string, ComponentEntry>>;
  /** The params the entry takes, as JSON Schema. */
  readonly params: JsonSchema;
  /** The entry's `export const controls`, when it has one. */
  readonly controls?: ControlsOf;
}

/** A module's exports by name: whatever its author wrote, which a guard checks before the value is used. */
export interface Namespace {
  // eslint-disable-next-line quality/no-unsafe-dictionary-type -- User-authored module exports have no common value type; each consumer guards the selected export.
  readonly [name: string]: unknown;
}

// eslint-disable-next-line quality/no-unknown-returns -- A user export may return anything; sceneOf validates its result with isScene.
type SceneFunction = (entered: unknown) => unknown;

type ComponentFunction = Parameters<typeof componentMeta>[0];

const isFunction = (value: unknown): value is SceneFunction => typeof value === "function";

const isControlsOf = (value: unknown): value is ControlsOf => typeof value === "function";

const isRecord = (value: unknown): value is Namespace =>
  typeof value === "object" && value !== null;

const isStandard = (value: unknown): value is StandardSchemaV1 =>
  isRecord(value) && "~standard" in value;

const isParams = (value: unknown): value is Schema =>
  isRecord(value) &&
  !isScene(value) &&
  !isStandard(value) &&
  Object.values(value).every((p) => isRecord(p) && "kind" in p);

const isRegistered = (value: unknown): value is ComponentFunction =>
  // SAFETY: isComponent only looks the function up in a WeakMap, whatever it takes.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- The registry API requires a component signature before it can test membership.
  typeof value === "function" && isComponent(value as ComponentFunction);

const TARGET = "draft-2020-12";

/** A Standard Schema as JSON Schema, when it can write itself as one. */
const jsonSchemaOf = (schema: StandardSchemaV1): JsonSchema | undefined => {
  if (!isStandardJsonSchema(schema)) {
    return undefined;
  }

  try {
    return toJson(schema["~standard"].jsonSchema.input({ target: TARGET }));
  } catch {
    return undefined;
  }
};

const componentsOf = (
  namespaces: Readonly<Record<string, Namespace>>,
): Readonly<Record<string, ComponentEntry>> =>
  Object.fromEntries(
    Object.entries(namespaces).flatMap(([module, namespace]) =>
      Object.entries(namespace)
        .filter((entry): entry is [string, ComponentFunction] => isRegistered(entry[1]))
        .map(([name, component]) => {
          const props = componentMeta(component)?.props;
          const jsonSchema = props && jsonSchemaOf(props);

          return [
            `${module}#${name}`,
            { ...(props && { props }), ...(jsonSchema && { jsonSchema }) },
          ] as const;
        }),
    ),
  );

const paramsOf = (declared: unknown): JsonSchema => {
  if (isParams(declared)) {
    return schemaOf(declared);
  }

  return (isStandard(declared) && jsonSchemaOf(declared)) || NO_PARAMS;
};

/** The values a scene function is called with: the params, checked against what the entry declares. */
// eslint-disable-next-line quality/no-unknown-returns -- Standard Schema may transform params into any output type, which is passed directly to its matching scene function.
const valuesOf = (declared: unknown, given: JsonObject): unknown => {
  if (isParams(declared)) {
    return parse(declared, given);
  }

  if (!isStandard(declared)) {
    return given;
  }
  const result = declared["~standard"].validate(given);

  if ("then" in result) {
    throw new SceneError(
      "The params schema validates asynchronously, but a scene is built in one step.",
      "Use a schema that validates synchronously.",
    );
  }

  if (result.issues) {
    throw new SceneError(
      `The params are rejected by their schema: ${result.issues.map((issue) => issue.message).join("; ")}.`,
    );
  }

  return result.value;
};

const sceneOf = (entry: Namespace, given: JsonObject): Scene | string => {
  const made = isFunction(entry["default"])
    ? entry["default"](valuesOf(entry["params"], given))
    : entry["default"];

  if (isScene(made) || typeof made === "string") {
    return made;
  }

  throw new SceneError(
    "The entry needs a scene or an SVG string as its default export.",
    "Write `export default scene({ ... }, () => ...)`, or a function from params that returns one.",
  );
};

const renderError = (thrown: Error): RenderError =>
  new RenderError({
    message: thrown.message,
    ...(thrown instanceof SceneError && thrown.node !== undefined && { node: thrown.node }),
  });

export interface ProgramOptions {
  readonly ids: boolean;
  /** Called before each render, to restart the loop guard. */
  readonly reset: () => void;
  /** The directory whose files lanes say they were written in, as `emitBuild` takes it. Render while `trace` is on. */
  readonly within?: string;
}

/** The program a loaded entry makes. `namespaces` are all the modules (by path) and add-on libraries (by specifier), so a component is found wherever it is exported. */
export const programOf = (
  entry: Namespace,
  namespaces: Readonly<Record<string, Namespace>>,
  { ids, reset, within }: ProgramOptions,
): Program => ({
  render: (params = {}) =>
    Effect.try({
      try: () => {
        reset();

        return emitBuild(sceneOf(entry, params), { ids, ...(within !== undefined && { within }) });
      },
      catch: (thrown) => renderError(thrown instanceof Error ? thrown : new Error(String(thrown))),
    }),
  components: componentsOf(namespaces),
  params: paramsOf(entry["params"]),
  ...(isControlsOf(entry["controls"]) && { controls: entry["controls"] }),
});
