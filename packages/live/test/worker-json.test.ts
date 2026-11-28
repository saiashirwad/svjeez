import { expect, test } from "bun:test";
import type { SvgWarning } from "svjeez/render";
import { schemaOf, toJson } from "../src/param-schema.ts";
import { descriptionOf, replyOf, validationOf } from "../src/worker-json.ts";

test("worker descriptions validate nested param declarations before conversion", () => {
  const described = descriptionOf({
    params: {
      declared: {
        rows: {
          kind: "list",
          min: 0,
          item: {
            title: { kind: "text", value: "Hello" },
            width: { kind: "number", value: 10, min: 0, max: 20, step: 1 },
          },
          value: [{ title: "First", width: 5 }],
        },
      },
    },
    components: { "/card.ts#card": { hasProps: true, jsonSchema: { type: "object" } } },
  });

  expect(schemaOf(described.params.declared ?? {})).toMatchObject({
    properties: { rows: { type: "array", default: [{ title: "First", width: 5 }] } },
  });
  expect(() =>
    descriptionOf({
      params: { declared: { width: { kind: "number", value: "bad" } } },
      components: {},
    }),
  ).toThrow("Invalid worker description");
});

test("worker replies preserve warnings and reject malformed warning fields", () => {
  const warning = {
    severity: "warning",
    key: "box",
    message: "approximation",
    source: { file: "scene.ts", line: 1, column: 2 },
  } satisfies SvgWarning;
  expect(replyOf({ svg: "<svg/>", warnings: [warning] })).toEqual({
    svg: "<svg/>",
    warnings: [warning],
  });
  expect(() => replyOf({ svg: 7 })).toThrow("Invalid worker render reply");
  expect(() => replyOf({ warnings: [{ ...warning, severity: "error" }] })).toThrow(
    "Invalid worker render reply",
  );
});

test("worker validation decodes success and issue paths, and never accepts an error as success", () => {
  expect(validationOf({ value: { title: "Hello" } })).toEqual({ value: { title: "Hello" } });
  expect(validationOf({})).toEqual({ value: undefined });
  const issues = [{ message: "invalid", path: ["rows", 0, { key: "title" }] }];
  expect(validationOf({ issues })).toEqual({ issues });
  expect(() => validationOf({ error: { message: "schema threw" } })).toThrow(
    "Invalid worker validation reply",
  );
  expect(() => validationOf({ issues: [{ message: "invalid", path: [true] }] })).toThrow(
    "Invalid worker validation reply",
  );
});

test("JSON conversion retains serialization semantics rather than structured-clone semantics", () => {
  expect(toJson({ omitted: undefined, nested: { retained: 1, omitted: undefined } })).toEqual({
    nested: { retained: 1 },
  });
  expect(toJson({ toJSON: () => ({ type: "object" }) })).toEqual({ type: "object" });
  expect(() => toJson([])).toThrow("Expected a JSON object");
});
