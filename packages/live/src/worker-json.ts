import type { StandardSchemaV1 } from "svjeez";
import type { Fields, Param, ScalarParam, Schema } from "svjeez/params";
import type { LaneReport } from "svjeez/render";
import { isJsonObject } from "./param-schema.ts";
import type { JsonSchema } from "./types.ts";
import type { Json, JsonObject } from "./schema.ts";

export interface Described {
  readonly params: { readonly declared?: Schema; readonly json?: JsonSchema };
  readonly components: Readonly<
    Record<string, { readonly jsonSchema?: JsonSchema; readonly hasProps?: boolean }>
  >;
}

export interface Reply {
  readonly svg?: string;
  readonly warnings?: ReadonlyArray<string>;
  readonly lanes?: ReadonlyArray<LaneReport>;
  readonly clock?: { readonly duration: number; readonly loop: boolean };
  readonly error?: { readonly message: string; readonly node?: string };
}

const isObject = (value: Json | undefined): value is JsonObject =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isArray = (value: Json | undefined): value is ReadonlyArray<Json> => Array.isArray(value);

const isEase = (value: Json | undefined): boolean =>
  isObject(value) &&
  (value["kind"] === "linear" ||
    (value["kind"] === "steps" && typeof value["count"] === "number") ||
    (value["kind"] === "bezier" &&
      isArray(value["points"]) &&
      value["points"].length === 4 &&
      value["points"].every((point) => typeof point === "number")));

const isScalar = (value: unknown): value is ScalarParam => {
  if (
    !isJsonObject(value) ||
    (value["label"] !== undefined && typeof value["label"] !== "string")
  ) {
    return false;
  }
  switch (value["kind"]) {
    case "number":
      return (
        ["value", "min", "max", "step"].every((key) => typeof value[key] === "number") &&
        (value["unit"] === undefined || typeof value["unit"] === "string") &&
        (value["scale"] === undefined || value["scale"] === "linear" || value["scale"] === "log")
      );
    case "color":
      return typeof value["value"] === "string" && /^#[\da-f]+$/i.test(value["value"]);
    case "easing":
      return isEase(value["value"]);
    case "choice":
      return (
        typeof value["value"] === "string" &&
        isArray(value["options"]) &&
        value["options"].every((option) => typeof option === "string")
      );
    case "text":
      return (
        typeof value["value"] === "string" &&
        (value["maxLength"] === undefined || typeof value["maxLength"] === "number")
      );
    default:
      return false;
  }
};

const isFields = (value: unknown): value is Fields =>
  isJsonObject(value) && Object.values(value).every(isScalar);

const matchesScalar = (param: ScalarParam, value: Json | undefined): boolean => {
  switch (param.kind) {
    case "number":
      return typeof value === "number";
    case "easing":
      return isEase(value);
    case "color":
      return typeof value === "string" && /^#[\da-f]+$/i.test(value);
    case "choice":
    case "text":
      return typeof value === "string";
  }
};

const isParam = (value: unknown): value is Param => {
  if (isScalar(value)) {
    return true;
  }
  if (
    !isJsonObject(value) ||
    value["kind"] !== "list" ||
    typeof value["min"] !== "number" ||
    (value["max"] !== undefined && typeof value["max"] !== "number") ||
    (value["label"] !== undefined && typeof value["label"] !== "string")
  ) {
    return false;
  }
  const item = value["item"];
  const values = value["value"];
  if (!isArray(values)) {
    return false;
  }
  if (isScalar(item)) {
    return values.every((entry) => matchesScalar(item, entry));
  }
  if (!isFields(item)) {
    return false;
  }
  const fields: Fields = item;
  return values.every(
    (entry) =>
      isObject(entry) &&
      Object.entries(fields).every(([key, param]) => matchesScalar(param, entry[key])),
  );
};

const isSchema = (value: unknown): value is Schema =>
  isJsonObject(value) && Object.values(value).every(isParam);

const isDescription = (value: unknown): value is Described => {
  if (!isJsonObject(value)) {
    return false;
  }
  const params = value["params"];
  const components = value["components"];
  return (
    isObject(params) &&
    (params["declared"] === undefined || isSchema(params["declared"])) &&
    (params["json"] === undefined || isObject(params["json"])) &&
    isObject(components) &&
    Object.values(components).every(
      (component) =>
        isObject(component) &&
        (component["jsonSchema"] === undefined || isObject(component["jsonSchema"])) &&
        (component["hasProps"] === undefined || typeof component["hasProps"] === "boolean"),
    )
  );
};

/** A lane as the isolate reports it. An isolate is not traced, so it says nothing of sources; its eases pass as JSON. */
const isLane = (value: Json): value is JsonObject & LaneReport =>
  isObject(value) &&
  typeof value["key"] === "string" &&
  typeof value["lane"] === "string" &&
  (value["backend"] === "css" || value["backend"] === "smil") &&
  (value["period"] === undefined || typeof value["period"] === "number") &&
  isArray(value["spans"]) &&
  value["spans"].every(
    (span) =>
      isObject(span) && typeof span["start"] === "number" && typeof span["duration"] === "number",
  );

const isClock = (value: Json | undefined): value is JsonObject & NonNullable<Reply["clock"]> =>
  isObject(value) && typeof value["duration"] === "number" && typeof value["loop"] === "boolean";

const isReply = (value: unknown): value is Reply => {
  if (!isJsonObject(value)) {
    return false;
  }
  const warnings = value["warnings"];
  const lanes = value["lanes"];
  const error = value["error"];
  return (
    (value["svg"] === undefined || typeof value["svg"] === "string") &&
    (warnings === undefined ||
      (isArray(warnings) && warnings.every((warning) => typeof warning === "string"))) &&
    (lanes === undefined || (isArray(lanes) && lanes.every(isLane))) &&
    (value["clock"] === undefined || isClock(value["clock"])) &&
    (error === undefined ||
      (isObject(error) &&
        typeof error["message"] === "string" &&
        (error["node"] === undefined || typeof error["node"] === "string")))
  );
};

const isIssue = (value: Json): value is JsonObject & StandardSchemaV1.Issue => {
  if (!isObject(value) || typeof value["message"] !== "string") {
    return false;
  }
  const path = value["path"];
  return (
    path === undefined ||
    (isArray(path) &&
      path.every(
        (segment) =>
          typeof segment === "string" ||
          typeof segment === "number" ||
          (isObject(segment) &&
            (typeof segment["key"] === "string" || typeof segment["key"] === "number")),
      ))
  );
};

export const descriptionOf = (value: unknown): Described => {
  if (!isDescription(value)) {
    throw new TypeError("Invalid worker description.");
  }
  return value;
};

export const replyOf = (value: unknown): Reply => {
  if (!isReply(value)) {
    throw new TypeError("Invalid worker render reply.");
  }
  return value;
};

export const validationOf = (value: unknown): StandardSchemaV1.Result<unknown> => {
  if (!isJsonObject(value)) {
    throw new TypeError("Invalid worker validation reply.");
  }
  const issues = value["issues"];
  if (issues === undefined && !("error" in value)) {
    return { value: value["value"] };
  }
  if (isArray(issues) && issues.every(isIssue)) {
    return { issues };
  }
  throw new TypeError("Invalid worker validation reply.");
};
