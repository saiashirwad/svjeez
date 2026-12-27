import cloudflare from "@cloudflare/oxlint-config";
import { recommended } from "@effect/tsgo/oxlint-presets";
import { defineConfig } from "oxlint";

/** The packages written on Effect. Their tsconfig extends tsconfig.effect.json, for the same rules in the editor. */
const EFFECT = [
  "apps/embroidery/**",
  "apps/tab-player/**",
  "packages/bin/**",
  "packages/dev/**",
  "packages/icons/**",
  "packages/live/**",
  "packages/svjeez/**",
  "packages/tab/**",
  "site/**",
];

export default defineConfig({
  extends: [cloudflare],
  env: cloudflare.env,
  jsPlugins: [
    ...(cloudflare.jsPlugins ?? []),
    {
      name: "api",
      specifier: "./tools/oxlint/api-conventions/index.ts",
    },
  ],
  ignorePatterns: [
    ...(cloudflare.ignorePatterns ?? []),
    "packages/icons/src/lucide.ts",
    "packages/icons/src/tabler.ts",
    ".agents/**",
    ".claude/**",
    ".opencode/**",
    ".preview/**",
    "**/dist/**",
    "**/package-dist/**",
  ],
  rules: {
    "oxc/no-accumulating-spread": "error",
    "no-unreachable-loop": "error",
    "react-hooks/exhaustive-deps": "error",
  },
  overrides: [
    {
      // Effect's own rules, from the patched oxlint and tsrs that `bun install` sets up (see "prepare").
      files: EFFECT,
      plugins: [...(cloudflare.plugins ?? []), ...(recommended.plugins ?? [])],
      rules: {
        ...recommended.rules,
        // effect marks FileSystem, Path, ChildProcess and BunRuntime unstable; this repo is built on them.
        "effecttsgo/unstable-api-usage": "off",
      },
    },
    {
      // The apps are built on @effect/ui, which marks its whole API experimental.
      files: ["apps/embroidery/**", "apps/tab-player/**"],
      plugins: [...(cloudflare.plugins ?? []), ...(recommended.plugins ?? [])],
      rules: { "effecttsgo/experimental-api-usage": "off" },
    },
    {
      files: ["packages/*/src/**/*.{ts,tsx}"],
      rules: {
        "api/options-last": "error",
        "api/no-legacy-option-names": "error",
        "api/no-inline-options": "error",
        "api/export-option-types": "error",
      },
    },
    {
      files: ["**/*.astro"],
      globals: { Astro: "readonly" },
    },
    {
      files: ["**/*.svelte", "**/*.svelte.ts"],
      globals: {
        $props: "readonly",
        $state: "readonly",
        $derived: "readonly",
        $effect: "readonly",
      },
    },
    {
      // Command output and test diagnostics intentionally use the console.
      files: [
        "scripts/**",
        "packages/*/scripts/**",
        "packages/bin/src/**",
        "packages/svjeez/bin/**",
        "packages/svjeez/src/cli.ts",
        "**/test/**",
        "**/tests/**",
      ],
      rules: { "no-console": "off" },
    },
    {
      // React's rules are for the React code excluded here; a scene is plain functions.
      files: ["**/*.{ts,tsx,js,jsx}"],
      excludeFiles: [
        "apps/**",
        "examples/dom-react/**",
        "examples/field-site/**",
        "examples/live-editor/**",
        "packages/dom/test/component/**",
      ],
      rules: Object.fromEntries(
        [...Object.keys(cloudflare.rules ?? {}), "react-hooks/exhaustive-deps"].flatMap((rule) =>
          rule.startsWith("react/") ||
          rule.startsWith("react-hooks/") ||
          rule.startsWith("jsx-a11y/") ||
          rule === "@nkzw/require-use-effect-arguments"
            ? [[rule, "off"]]
            : [],
        ),
      ),
    },
    {
      // These consumers are copied into isolated installs by test:package.
      // Their compiler checks run against the installed tarballs there.
      files: ["packages/*/test/consumer/**", "templates/starter/**"],
      rules: {
        "typescript/no-unsafe-argument": "off",
        "typescript/no-unsafe-assignment": "off",
        "typescript/no-unsafe-call": "off",
        "typescript/no-unsafe-member-access": "off",
        "typescript/no-unsafe-return": "off",
      },
    },
    {
      // bun-types declares expect().rejects and .resolves matchers as returning void, but they return a promise the
      // test must await, or the assertion may never run.
      files: ["**/test/**", "**/tests/**", "**/*.test.ts", "**/*.test.tsx"],
      rules: { "typescript/await-thenable": "off" },
    },
    {
      // A void expression discards a promise; it does not handle its rejection.
      files: ["**/*.{ts,tsx,mts,cts}"],
      rules: {
        "typescript/no-floating-promises": ["error", { ignoreVoid: false, checkThenables: true }],
      },
    },
  ],
});
