import { afterEach, expect, test } from "bun:test";
import { Schema } from "effect";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const roots: Array<string> = [];
const rules = {
  "api/options-last": "error",
  "api/no-legacy-option-names": "error",
  "api/no-inline-options": "error",
  "api/export-option-types": "error",
};
const Output = Schema.Struct({
  diagnostics: Schema.Array(
    Schema.Struct({
      code: Schema.String,
      message: Schema.String,
      filename: Schema.String,
    }),
  ),
});

afterEach(() => {
  for (const directory of roots.splice(0)) {
    rmSync(directory, { recursive: true, force: true });
  }
});

/** Run Oxlint itself: this exercises plugin loading, TypeScript parsing and diagnostic reporting. */
const lint = async (files: Readonly<Record<string, string>>) => {
  const directory = mkdtempSync(join(tmpdir(), "svjeez-api-lint-"));
  roots.push(directory);
  for (const [file, content] of Object.entries(files)) {
    const path = join(directory, file);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, content);
  }
  const config = join(directory, ".oxlintrc.json");
  writeFileSync(
    config,
    JSON.stringify({
      categories: { correctness: "off" },
      jsPlugins: [{ name: "api", specifier: join(root, "tools/oxlint/api-conventions/index.ts") }],
      rules,
    }),
  );
  const child = Bun.spawn(
    [
      process.execPath,
      join(root, "node_modules/oxlint/bin/oxlint"),
      "--config",
      config,
      "--format",
      "json",
      directory,
    ],
    { cwd: directory, stdout: "pipe", stderr: "pipe" },
  );
  const [exitCode, stdout, stderr] = await Promise.all([
    child.exited,
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
  ]);
  expect(stderr).toBe("");
  const { diagnostics } = Schema.decodeUnknownSync(Schema.fromJsonString(Output))(stdout);
  expect(exitCode).toBe(diagnostics.length === 0 ? 0 : 1);
  return diagnostics;
};

test("options-last checks exports, aliases, defaults, function expressions and destructuring", async () => {
  const diagnostics = await lint({
    "invalid.ts": `
      export interface DrawOptions { duration?: number }
      export function first(options: DrawOptions, source: string) {}
      export const defaulted = (options: DrawOptions = {}, source = "") => source;
      const aliased = function (settings: DrawOptions, source: string) { return source };
      export { aliased as draw };
      export const destructured = ({ duration }: DrawOptions, source: string) => source;
      export const qualified = (settings: Library.DrawOptions, source: string) => source;
    `,
  });
  expect(diagnostics).toHaveLength(5);
  expect(diagnostics.every(({ code }) => code === "api(options-last)")).toBe(true);
});

test("options-last ignores generic payloads, internal functions and the two precise builder shapes", async () => {
  expect(
    await lint({
      "valid.ts": `
      export interface DrawOptions { duration?: number }
      export interface WidgetProps { title: string }
      const internal = (options: DrawOptions, source: string) => source;
      export const target = <Props>(target: Target<Props>, next: string) => next;
      export const context = <Props>(context: FilmContext<Props>, next: string) => next;
      export const generic = <Props>(props: Props, next: string) => next;
      export const point = (point: { x: number; y: number }, radius: number) => radius;
      export const Widget = (props: WidgetProps) => props.title;
      export const scene = (options: DrawOptions, build: () => void) => build();
      export const ogScene = (options: DrawOptions, build: () => void) => build();
      export const afterDefault = (source = "", options: DrawOptions = {}) => source;
    `,
    }),
  ).toEqual([]);
  const diagnostics = await lint({
    "invalid.ts": `
      export interface SceneOptions { duration?: number }
      export const scene = (options: SceneOptions, build: () => void, extra: number) => build();
      export const anotherBuilder = (options: SceneOptions, build: () => void) => build();
    `,
  });
  expect(diagnostics).toHaveLength(2);
});

test("legacy fields are own properties of exported Options/Props, including union/intersection variants", async () => {
  const diagnostics = await lint({
    "invalid.ts": `
      interface CaptureOptions { over?: number; ease?: string; ramp?: string; workers?: number }
      export type { CaptureOptions as CaptureSettings };
      export type VideoOptions = ExternalOptions & (
        { playTime?: number; shareOfA?: number } | { "colorScheme"?: string; ["spacing"]?: number }
      );
    `,
    "valid.ts": `
      import type { BrowserContextOptions } from "playwright-core";
      export interface CaptureOptions extends BrowserContextOptions { scheme?: string; pages?: number }
      export interface Key { ease: string; color: string }
      export type ModelIR = { over: number };
      interface InternalOptions { ease: string }
      export type WrapperOptions = { nested: { ease: string } };
    `,
  });
  expect(diagnostics).toHaveLength(8);
  expect(
    diagnostics.every(
      ({ code, filename }) =>
        code === "api(no-legacy-option-names)" && filename.endsWith("invalid.ts"),
    ),
  ).toBe(true);
});

test("inline options means an explicit options binding, not every object-shaped domain input", async () => {
  const diagnostics = await lint({
    "invalid.ts": `
      export const draw = (source: string, options: { duration?: number } = {}) => source;
      function render(options: { pages?: number } | undefined) {}
      export { render as capture };
    `,
    "valid.ts": `
      export interface DrawOptions { duration?: number }
      export const draw = (options: DrawOptions = {}) => options;
      export const point = (point: { x: number; y: number }, radius: number) => radius;
      export const destructured = ({ x }: { x: number }, radius: number) => radius;
      const internal = (options: { duration?: number }) => options;
    `,
  });
  expect(diagnostics).toHaveLength(2);
  expect(diagnostics.every(({ code }) => code === "api(no-inline-options)")).toBe(true);
});

test("caller option types must be exported locally; imported types and generic type parameters are exempt", async () => {
  const diagnostics = await lint({
    "invalid.ts": `
      interface HiddenOptions { duration?: number }
      type HiddenProps = { title: string };
      export const draw = (source: string, config: HiddenOptions = {}) => source;
      export function Widget(props: HiddenProps) { return props.title }
    `,
    "valid.ts": `
      import type { ImportedOptions } from "external";
      interface LocalOptions { duration?: number }
      export type { LocalOptions as PublicSettings };
      export const draw = (options: LocalOptions = {}) => options;
      export const imported = (options: ImportedOptions) => options;
      export const qualified = (options: External.Options) => options;
      export const generic = <Props>(props: Props) => props;
      interface InternalOptions { duration?: number }
      const internal = (options: InternalOptions) => options;
    `,
  });
  expect(diagnostics).toHaveLength(2);
  expect(diagnostics.every(({ code }) => code === "api(export-option-types)")).toBe(true);
  expect(diagnostics.map(({ message }) => message)).toEqual(
    expect.arrayContaining([
      "draw(): export the local HiddenOptions type so callers can name its options.",
      "Widget(): export the local HiddenProps type so callers can name its options.",
    ]),
  );
});

test("named default exports and separately exported functions are checked without inspecting nested functions", async () => {
  const diagnostics = await lint({
    "invalid.ts": `
      export interface RunOptions { duration?: number }
      export default function run(options: RunOptions, source: string) {}
      function later(options: RunOptions, source: string) {}
      export { later as renamed };
    `,
    "valid.ts": `
      interface InternalOptions { ease: string }
      export const outer = () => {
        const inner = (options: InternalOptions, source: string) => source;
        return inner;
      };
    `,
  });
  expect(diagnostics).toHaveLength(2);
  expect(diagnostics.every(({ code }) => code === "api(options-last)")).toBe(true);
});

test("anonymous default exports and overload signatures are checked", async () => {
  const diagnostics = await lint({
    "arrow.ts": `
      export interface DrawOptions { duration?: number }
      export default (options: DrawOptions, source: string) => source;
    `,
    "function.ts": `
      export interface DrawOptions { duration?: number }
      export default function (options: DrawOptions, source: string) { return source }
    `,
    "overload.ts": `
      export interface DrawOptions { duration?: number }
      export function draw(options: DrawOptions, source: string): string;
      export function draw(first: unknown, second: unknown) { return "" }
    `,
  });
  expect(diagnostics).toHaveLength(3);
  expect(diagnostics.every(({ code }) => code === "api(options-last)")).toBe(true);
});

test("intentional exceptions use ordinary rule-specific Oxlint directives", async () => {
  const diagnostics = await lint({
    "exception.ts": `
      export interface DrawOptions { duration?: number }
      // oxlint-disable-next-line api/options-last -- Adapter must implement an external callback order.
      export const adapter = (options: DrawOptions, source: string) => source;
      export const accidental = (options: DrawOptions, source: string) => source;
    `,
  });
  expect(diagnostics).toHaveLength(1);
  expect(diagnostics[0]?.message).toBe("accidental(): put the options parameter last.");
});

test("merged interfaces check every declaration while preserving local export-type checks", async () => {
  const diagnostics = await lint({
    "invalid.ts": `
      export interface DrawOptions { ease?: string }
      export interface DrawOptions { duration?: number }
      interface CaptureOptions { over?: number }
      interface CaptureOptions { workers?: number }
      export type { CaptureOptions as CaptureSettings };
      interface HiddenOptions { duration?: number }
      interface HiddenOptions { pages?: number }
      export const capture = (options: HiddenOptions) => options;
    `,
    "valid.ts": `
      interface InternalOptions { ease?: string }
      interface InternalOptions { duration?: number }
      export interface PublicOptions { nested?: { ease: string } }
      export interface PublicOptions { duration?: number }
      export const draw = (options: PublicOptions) => options;
    `,
  });
  expect(diagnostics.every(({ filename }) => filename.endsWith("invalid.ts"))).toBe(true);
  expect(diagnostics.map(({ message }) => message).sort()).toEqual([
    "CaptureOptions.over is a legacy public option; rename it to the current API vocabulary.",
    "CaptureOptions.workers is a legacy public option; rename it to the current API vocabulary.",
    "DrawOptions.ease is a legacy public option; rename it to the current API vocabulary.",
    "capture(): export the local HiddenOptions type so callers can name its options.",
  ]);
});

test.each([
  { name: "satisfies", wrap: (expression: string) => `(${expression}) satisfies Function` },
  { name: "as", wrap: (expression: string) => `(${expression}) as Function` },
  { name: "type assertion", wrap: (expression: string) => `<Function>(${expression})` },
  { name: "non-null", wrap: (expression: string) => `(${expression})!` },
])("$name wrappers preserve callable checks and generic exclusions", async ({ wrap }) => {
  const diagnostics = await lint({
    "constant.ts": `
      export const draw = ${wrap("(options: { duration?: number }, source: string) => source")};
    `,
    "default.ts": `
      export default ${wrap("function (options: { duration?: number }, source: string) { return source }")};
    `,
    "hidden.ts": `
      interface HiddenOptions { duration?: number }
      const draw = ${wrap("(options: HiddenOptions) => options")};
      export { draw as capture };
    `,
    "valid.ts": `
      const internal = ${wrap("(options: { duration?: number }, source: string) => source")};
      interface Props { ease: string }
      export const generic = ${wrap("<Props>(props: Props, next: string) => next")};
      export const outer = ${wrap("() => (options: { duration?: number }) => options")};
    `,
  });
  expect(diagnostics.map(({ code, filename }) => `${basename(filename)}: ${code}`).sort()).toEqual([
    "constant.ts: api(no-inline-options)",
    "constant.ts: api(options-last)",
    "default.ts: api(no-inline-options)",
    "default.ts: api(options-last)",
    "hidden.ts: api(export-option-types)",
  ]);
});

test("nested wrappers preserve identifier default exports", async () => {
  const diagnostics = await lint({
    "default.ts": `
      const draw = ((options: { duration?: number }, source: string) => source) satisfies Function;
      export default ((<Function>draw) as Function)!;
    `,
  });
  expect(diagnostics.map(({ message }) => message).sort()).toEqual([
    "default(): put the options parameter last.",
    "default(): replace the inline options object with a named, exported options type.",
  ]);
});

test("builder exceptions use public aliases and cannot hide nonexempt or default exports", async () => {
  const diagnostics = await lint({
    "valid.ts": `
      export interface DrawOptions { duration?: number }
      function makeScene(options: DrawOptions, build: () => void) { build() }
      const makeOgScene = (options: DrawOptions, build: () => void) => build();
      export { makeScene as scene, makeOgScene as "ogScene" };
    `,
    "renamed.ts": `
      export interface DrawOptions { duration?: number }
      function scene(options: DrawOptions, build: () => void) { build() }
      export { scene as draw };
    `,
    "mixed.ts": `
      export interface DrawOptions { duration?: number }
      const makeScene = (options: DrawOptions, build: () => void) => build();
      export { makeScene as scene, makeScene as draw, makeScene as ogScene };
    `,
    "default.ts": `
      export interface DrawOptions { duration?: number }
      export default function scene(options: DrawOptions, build: () => void) { build() }
    `,
    "default-alias.ts": `
      export interface DrawOptions { duration?: number }
      export const scene = (options: DrawOptions, build: () => void) => build();
      export { scene as default };
    `,
  });
  expect(diagnostics.every(({ code }) => code === "api(options-last)")).toBe(true);
  expect(
    diagnostics.map(({ filename, message }) => `${basename(filename)}: ${message}`).sort(),
  ).toEqual([
    "default-alias.ts: default(): put the options parameter last.",
    "default.ts: default(): put the options parameter last.",
    "mixed.ts: draw(): put the options parameter last.",
    "renamed.ts: draw(): put the options parameter last.",
  ]);
});

test("options-last allows two-parameter (props, children?) node factories including overloads", async () => {
  expect(
    await lint({
      "valid.ts": `
      export interface GroupProps { id?: string }
      export interface TextProps { size?: number }
      export function group(props: GroupProps, children?: string): string;
      export function group(children?: string): string;
      export function group(propsOrChildren?: GroupProps | string, children?: string) {
        return String(children ?? propsOrChildren ?? "");
      }
      export const text = ({ size }: TextProps, children?: string) => String(size ?? 0) + String(children ?? "");
      export const stack = (props: GroupProps, children?: Array<string>) => [props, children];
    `,
    }),
  ).toEqual([]);

  const diagnostics = await lint({
    "invalid.ts": `
      export interface DrawOptions { duration?: number }
      export interface BoxProps { width?: number }
      export const badOptionsParam = (options: DrawOptions, children?: string) => children;
      export const badOptionsType = (props: DrawOptions, children?: string) => children;
      export const badThirdParam = (props: BoxProps, children: string, extra: number) => extra;
    `,
  });
  expect(diagnostics.every(({ code }) => code === "api(options-last)")).toBe(true);
  expect(diagnostics.map(({ message }) => message).sort()).toEqual([
    "badOptionsParam(): put the options parameter last.",
    "badOptionsType(): put the options parameter last.",
    "badThirdParam(): put the options parameter last.",
  ]);
});
