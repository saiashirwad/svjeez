import { Effect, Layer } from "effect";
// eslint-disable-next-line import/no-namespace -- The scene module loader exposes the complete svjeez namespace to compiled user modules.
import * as svjeez from "svjeez";
// eslint-disable-next-line import/no-namespace -- Scenes import their drawing and effect tools from svjeez/draw and svjeez/fx, so the loader exposes them whole.
import * as draw from "svjeez/draw";
// eslint-disable-next-line import/no-namespace -- See svjeez/draw above.
import * as fx from "svjeez/fx";
// eslint-disable-next-line import/no-namespace -- Scenes import param declarations from svjeez/params, so the loader exposes it whole.
import * as params from "svjeez/params";
import { asError, compileFailure, load } from "./commonjs.ts";
import type { Body, Define } from "./commonjs.ts";

import type { Namespace } from "./program.ts";
import { Runner } from "./runner.ts";

/** The only `new Function` in the package: a browser has no `vm`. A Web Worker keeps its result away from the page. */
const engine: Define = {
  name: "new Function",
  define: (code, path) => {
    // SAFETY: `new Function("require", "exports", code)` is a function of those two parameters.
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- FunctionConstructor cannot infer the signature from the supplied parameter names.
    return new Function("require", "exports", `${code}\n//# sourceURL=${path}`) as Body;
  },
};

const core = {
  svjeez,
  "svjeez/draw": draw,
  "svjeez/fx": fx,
  "svjeez/params": params,
} satisfies Readonly<Record<string, Namespace>>;

/**
 * Runs scenes where `new Function` is the only way to run text, a browser or a Web Worker. Libraries cannot be
 * imported by name there, so `svjeez` is bundled in and an add-on a scene may import is passed in `libraries`.
 *
 * This is a trusted, in-realm adapter, not a sandbox. The scene's code runs in the realm that calls it and shares its
 * globals, `window` and `document` included, and the compiler's checks only catch mistakes. Use it for code the user
 * wrote themselves, ideally inside a dedicated Web Worker. For code somebody else wrote, run it in a Worker you can
 * terminate, or through `WorkerLoaderRunner`, whose isolate has no network and no way to the host's globals.
 */
export const browserRunner = (
  libraries: Readonly<Record<string, Namespace>> = {},
): Layer.Layer<Runner> =>
  Layer.succeed(Runner, {
    run: (modules, { ids = true } = {}) =>
      Effect.tryPromise({
        try: async () => load(modules, { ...core, ...libraries }, engine, ids),
        catch: (thrown) => compileFailure(modules)(asError(thrown)),
      }),
  });

export const BrowserRunner: Layer.Layer<Runner> = browserRunner();
