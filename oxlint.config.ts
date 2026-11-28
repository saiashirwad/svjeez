import cloudflare from "@cloudflare/oxlint-config";
import { defineConfig } from "oxlint";

export default defineConfig({
  extends: [cloudflare],
  env: cloudflare.env,
  ignorePatterns: [
    ...(cloudflare.ignorePatterns ?? []),
    "packages/icons/src/lucide.ts",
    "packages/icons/src/tabler.ts",
    ".claude/**",
    ".opencode/**",
    ".preview/**",
    "**/dist/**",
    "**/package-dist/**",
  ],
  rules: {
    "oxc/no-accumulating-spread": "error",
  },
  overrides: [
    {
      files: ["**/*.astro"],
      globals: { Astro: "readonly" },
    },
    {
      files: ["**/*.svelte"],
      globals: { $props: "readonly" },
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
      // Scene JSX is compiled by svjeez, not reconciled by React.
      files: ["**/*.{ts,tsx,js,jsx}"],
      excludeFiles: [
        "examples/dom-react/**",
        "examples/field-site/**",
        "examples/live-editor/**",
        "packages/dom/test/component/**",
      ],
      rules: Object.fromEntries(
        Object.keys(cloudflare.rules ?? {})
          .filter(
            (rule) =>
              rule.startsWith("react/") ||
              rule.startsWith("react-hooks/") ||
              rule.startsWith("jsx-a11y/") ||
              rule === "@nkzw/require-use-effect-arguments",
          )
          .map((rule) => [rule, "off"]),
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
      // Bun's .rejects matchers return promises at runtime but are typed void.
      files: ["**/*.{test,spec}.{ts,tsx}"],
      rules: {
        "typescript/await-thenable": "off",
      },
    },
  ],
});
