import { definitionOf, elementOf } from "./source.ts";
import type { Program } from "./program.ts";

/** What a description reads from a program: its components' schemas and its params. */
type Declared = Pick<Program, "components" | "params">;
import type { Description, Element, JsonSchema, Node, Parsed, Prop, Property } from "./types.ts";
import type { Json, JsonObject } from "./schema.ts";

const isObject = (value: Json | undefined): value is JsonObject =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** A JSON Schema for a value the component declares nothing about, read from how the literal is written. */
const inferred = (property: Property & { readonly kind: "literal" }): JsonSchema => {
  const { lit, value } = property;

  switch (lit) {
    case "string":
      return { type: "string" };
    case "color":
      return { type: "string", format: "color" };
    case "number":
      return { type: "number" };
    case "boolean":
      return { type: "boolean" };
    case "null":
      return { type: "null" };
    case "ease":
    case "json":
      return Array.isArray(value) ? { type: "array" } : isObject(value) ? { type: "object" } : {};
  }
};

/** What the component's JSON Schema says about one prop, if it says anything. */
const declared = (
  program: Declared,
  definition: string | undefined,
  name: string,
): JsonSchema | undefined => {
  const { components } = program;

  const entry =
    definition !== undefined && Object.hasOwn(components, definition)
      ? components[definition]
      : undefined;

  const properties = entry?.jsonSchema?.["properties"];

  if (!isObject(properties) || !Object.hasOwn(properties, name)) {
    return undefined;
  }
  const property = properties[name];

  return isObject(property) ? property : undefined;
};

const propOf = (program: Declared, definition: string | undefined, property: Property): Prop => {
  if (property.kind !== "literal") {
    return {
      editable: false,
      reason: property.kind,
      text: property.text,
      range: property.range,
      ...(property.param !== undefined && { param: property.param }),
    };
  }

  const schema = declared(program, definition, property.name);

  return {
    editable: true,
    value: property.value,
    schema: schema ?? inferred(property),
    range: property.range,
  };
};

const nodeOf = (parsed: Parsed, program: Declared, element: Element): Node => {
  const definition = definitionOf(parsed, element)?.key;

  return {
    id: element.id,
    component: element.component,
    ...(definition !== undefined && { definition }),
    range: element.range,
    props: Object.fromEntries(
      element.properties
        .filter((property) => property.name !== "id")
        .map((property) => [property.name, propOf(program, definition, property)]),
    ),
    children: element.children,
  };
};

/**
 * What a host needs to build a form: every addressable element with its props, each marked editable (a literal, with
 * its schema) or read-only (a param, an expression, a spread), plus the scene's params.
 */
export const describe = (parsed: Parsed, program: Declared): Description => {
  const elements = parsed.order.flatMap((id) => elementOf(parsed, id) ?? []);

  return {
    root:
      (
        elements.find((element) => element.parent === undefined && element.scope === "") ??
        elements.find((element) => element.parent === undefined)
      )?.id ??
      parsed.order[0] ??
      "",
    nodes: Object.fromEntries(
      elements.map((element) => [element.id, nodeOf(parsed, program, element)]),
    ),
    params: program.params,
  };
};
