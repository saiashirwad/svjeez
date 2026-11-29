# API convention rules

These local Oxlint rules run with `bun run lint` on `packages/*/src/**/*.{ts,tsx}`.
The Cloudflare preset still supplies the general quality rules.

| Rule | Checks |
| --- | --- |
| `api/options-last` | An `options` parameter, or one typed with a name ending in `Options`/`Props`, comes last. `scene(options, build)`, `ogScene(options, build)`, and two-parameter node factories `(props: *Props, children?)` are explicit exceptions. |
| `api/no-legacy-option-names` | Exported `*Options`/`*Props` declarations do not declare `over`, `ease`, `ramp`, `workers`, `playTime`, `shareOfA`, `colorScheme`, or `spacing`. |
| `api/no-inline-options` | A parameter named `options` uses a named type instead of an inline object type, including inline union/intersection members. |
| `api/export-option-types` | Locally declared `*Options`/`*Props` types referenced directly by exported function parameters are also exported. |

## Scope

The rules inspect each file's exports: function declarations, callable constants,
default exports, and local export specifiers, including aliases. They also check
module-exported implementation helpers, even when a package barrel does not expose
them.

This is syntax-based checking. It does not resolve imported types, follow package
barrels, check methods or higher-order function results, or infer option objects
from arbitrary parameter names. `Target<Props>` is a payload type, not an options
type; generic type parameters are also excluded. Inline destructured domain data
such as `{ x, y }: { x: number; y: number }` is allowed.

Only properties declared directly on the named options type are checked for legacy
names. Inherited third-party fields, nested domain objects, and model types such
as `Key.ease` are unaffected. These rules cannot establish semantic equivalence
between option types or verify timing units.

The rules have no autofixes: renaming properties, moving parameters, and changing
exports require updating callers. A deliberate exception can use a narrowly scoped
`oxlint-disable-next-line api/<rule>` with its reason.

## Regression tests

Run `cd scripts && bun test api-conventions.test.ts`. Tests launch Oxlint against
temporary TypeScript fixtures, exercising the real plugin loader and diagnostics.
They also run as part of `bun run test`.
