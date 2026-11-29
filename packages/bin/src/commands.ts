import { existsSync, readdirSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join, relative, resolve } from "node:path";
import { Effect } from "effect";
import { Argument, Command, Flag } from "effect/cli";
import { assets } from "./assets";
import { tsconfigFor } from "./types";

const STARTER = `import { google } from "@svjeez/fonts";
import { circle, ease, enter, group, scene, shape, span, text, track } from "svjeez";

// Fetched from Google Fonts on the first run, then read from ~/.cache/svjeez/fonts.
const geist = await google("Geist");

export default scene(
  {
    size: [320, 180],
    duration: 3,
    loop: false,
    title: "Hello",
    desc: "A dot drops in and the word hello fades in beside it.",
  },
  (canvas) =>
    group([
      shape({ geometry: canvas.rect, fill: "#0E1014" }),
      shape({
        key: "dot",
        geometry: circle(18),
        anchor: "center",
        at: track([110, 40]).to([110, 90], span(0.2, 0.8), { curve: ease.out }),
        fill: "#5EA0FF",
        motion: [enter(span(0.2, 0.3))],
      }),
      text(
        { key: "word", font: geist, size: 28, at: [140, 100], fill: "#E5E5EA", motion: [enter(span(0.8, 0.5))] },
        "hello",
      ),
    ]),
);
`;

const initFlags = {
  dir: Argument.String("dir").pipe(
    Argument.withDefault("."),
    Argument.withDescription("the folder to ready"),
  ),
  force: Flag.Boolean("force").pipe(
    Flag.withDefault(false),
    Flag.withDescription("replace a tsconfig.json already there"),
  ),
};

const initScenes = async (
  values: Command.Command.Config.Infer<typeof initFlags>,
): Promise<void> => {
  const folder = resolve(values.dir);
  const given = await assets();
  const home = join(folder, ".svjeez");
  const types = join(home, "types");
  const wrote: Array<string> = [];

  const files = [
    ...Object.entries(given.types).map(([path, text]) => [join(types, path), text] as const),
    ...Object.entries(given.node).map(
      ([path, text]) => [join(home, "node_modules", path), text] as const,
    ),
  ];

  for (const [path, text] of files) {
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, text);
  }

  await writeFile(join(home, ".gitignore"), "*\n");
  wrote.push(`.svjeez/types (svjeez ${given.version})`);

  const tsconfig = join(folder, "tsconfig.json");

  if (existsSync(tsconfig) && !values.force) {
    console.warn(
      "tsconfig.json is already here, so it was left alone. Run with --force to replace it, or copy the paths from `svjeez init --force` in an empty folder.",
    );
  } else {
    await writeFile(tsconfig, `${JSON.stringify(tsconfigFor(given, folder, home), null, 2)}\n`);
    wrote.push("tsconfig.json");
  }

  const scenes = readdirSync(folder).filter((name) => /\.[jt]s$/.test(name));

  if (scenes.length === 0) {
    await writeFile(join(folder, "scene.ts"), STARTER);
    wrote.push("scene.ts");
  }

  const where = relative(process.cwd(), folder) || ".";
  console.log(`wrote ${wrote.join(", ")} in ${where}`);

  if (scenes.length === 0) {
    console.log(
      `next: svjeez check ${join(where, "scene.ts")}, then svjeez frames ${join(where, "scene.ts")} --sheet`,
    );
  }
};

const registry = async () => (await import("playwright-core/lib/coreBundle")).registry;

export const initCommand = Command.make("init", initFlags, (values) =>
  Effect.promise(() => initScenes(values)),
).pipe(
  Command.withDescription(
    "Ready a folder for scenes: copy the types of everything the binary carries into <dir>/.svjeez/types, write a tsconfig.json that points at them, and a scene.ts when the folder has no scene yet. Editors then know svjeez; svjeez check reports type errors without it.",
  ),
);

export const browserCommand = Command.make("browser").pipe(
  Command.withDescription("Manage the browser that frames, video and check --browser render with."),
  Command.withSubcommands([
    Command.make("install", {}, () =>
      Effect.promise(async () =>
        (await registry()).installBrowsersForNpmInstall(["chromium-headless-shell"]),
      ),
    ).pipe(
      Command.withDescription(
        "Download the headless Chromium to render with. Without it, rendering uses an installed Google Chrome.",
      ),
    ),
  ]),
);

/**
 * Playwright downloads a browser in a child process: it forks its oopBrowserDownload.js, which a compiled binary
 * runs as itself with that path as the first argument. Answer for it when that is the case.
 */
export const downloadChild = async (argv: ReadonlyArray<string>): Promise<boolean> => {
  if (!argv[2]?.endsWith("oopBrowserDownload.js")) {
    return false;
  }

  (await registry()).runOopDownloadBrowserMain();

  return true;
};
