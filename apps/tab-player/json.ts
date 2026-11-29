export type JsonValue = string | number | boolean | null | ReadonlyArray<JsonValue> | Json;
export interface Json {
  readonly [key: string]: JsonValue;
}

/** Rebuilds a value from `JSON.parse` or a socket as JSON, dropping anything JSON cannot hold. */
export const toJson = (value: unknown): JsonValue => {
  if (
    value === null ||
    typeof value === "string" ||
    typeof value === "number" ||
    typeof value === "boolean"
  ) {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map(toJson);
  }
  if (typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, toJson(item)]));
  }

  return null;
};

export const isJson = (value: JsonValue | undefined): value is Json =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export const text = (value: JsonValue | undefined): string | undefined =>
  typeof value === "string" ? value : undefined;

/** A value as a JSON object, or an empty one when it is not an object. */
export const jsonObject = (value: unknown): Json => {
  const json = toJson(value);

  return isJson(json) ? json : {};
};
