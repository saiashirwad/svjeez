import { readFileSync } from "node:fs";
import { basename, dirname } from "node:path";
import { scene } from "svjeez";
import type { Curve, Theme } from "svjeez";

import type { Scene } from "svjeez/render";
import type { Page } from "playwright-core";
import { inlineAssets } from "./assets.ts";
import { cached, cachePath } from "./cache.ts";
import { callerFile } from "./component.ts";
import { reactIdentify } from "./frameworks/react.identify.ts";
import { compile } from "./compile/index.ts";
import type { Diagnostic, TextPolicy } from "./compile/index.ts";
import { themeCss } from "./compile/theme.ts";
import { fromPortable, toPortable } from "./portable.ts";
import { openPage, record } from "./record.ts";
import type { OpenPageOptions, Snap, State } from "./record.ts";
import { serializeProps } from "./props.ts";
import type { Target } from "./target.ts";
import type {} from "./boot.ts";

export interface FilmOptions {
  /** Which `prefers-color-scheme` to capture under; `"both"` makes a scene that follows the viewer's. Default: the page as it is, or `"both"` with a `theme`. */
  readonly scheme?: "light" | "dark" | "both";
  /**
   * The tokens the app paints with, as `tokens()` makes them. The page gets them as CSS variables (`--background`, …)
   * in each scheme, filmed in both, and the scene paints with the tokens: a color that is a token, a `color-mix()` of two
   * at a whole percent, or either at an alpha comes out as that token or `mix()`, so restyling the tokens restyles the
   * scene. Other colors stay as captured.
   */
  readonly theme?: Theme;
  /** The scene's title (the SVG's `<title>`, which assistive tech reads). Default: the component's name (`Card`), else the page's `<title>` (Vite `serve`), else the film file's name (`board.film.tsx` -> "board"; `index.tsx` -> its folder's name). */
  readonly title?: string;
  /**
   * Draw the mouse: wherever the script moves it (`page.mouse`, `locator.click()`, `hover()`, `dragTo()`), an arrow follows it
   * from snap to snap above the page, dipping and ringing where a button goes down. Nothing is added to the app. Default false.
   */
  readonly cursor?: boolean;
  /**
   * Whether the scene loops. Default true. Pass `false` when the script ends on a different state than it began on: the scene plays
   * once and holds the last state, and `check` reports no `loop-seam`. It shapes only the scene, not the recording, so a cached film keeps its states.
   */
  readonly loop?: boolean;
  /** The moment shown, held still, to viewers who ask for reduced motion: a time in seconds, or false to play the motion for them too. Default 85% of the duration. Not part of the cache, like `loop`. */
  readonly still?: number | false;
  /** The browser window. Default 1280x720. */
  readonly viewport?: { readonly width: number; readonly height: number };
  /**
   * Keep the recorded states in a JSON file, and reuse them while the server's `sources()` and these options are unchanged.
   * `true` is `<film file>.states.json` next to the film file (`card.film.tsx` -> `card.film.states.json`); a relative path is
   * relative to the film file, not the working directory; an absolute path is used as is. `SVJEEZ_DOM_REFRESH=1` records again.
   */
  readonly cache?: boolean | string;
  /**
   * How text that changes between states gets there: a policy that sees each change and returns `typing()` or `fade`.
   * Default `typeInFields`: what changes in a focused `<input>` or `<textarea>` is typed, the rest fades. A snap can
   * give its own (`snap(name, { text })`), except in a cached film, which can't keep a function: there, decide by
   * `change.state` here.
   */
  readonly text?: TextPolicy;
  /**
   * The easing of every move unless a snap gives its own (`snap(name, { curve })`): any `Curve` (`ease.out`, `ease.spring()`).
   * Default `ease.inOut`. A curve is not JSON, so a cached film can't keep a per-snap one (`snap` throws): give it here.
   */
  readonly curve?: Curve;
  /** Called with what the compile could not draw faithfully. Default: one `console.warn` listing them. */
  readonly onDiagnostics?: (diagnostics: ReadonlyArray<Diagnostic>) => void;
  /**
   * Decides when the page is ready for a `snap` (and after every `update`). Default: `settleScript`, which waits for
   * the framework adapter's idle signal if it has one, then fonts, transitions and a stable layout.
   */
  readonly settle?: (page: Page, selector: string) => Promise<void>;
  /** Chromium to use instead of the default. */
  readonly executablePath?: OpenPageOptions["executablePath"];
}

export interface FilmContext<Props = never> {
  /** The page, to drive with Playwright. */
  readonly page: Page;
  /** Waits for the page to settle, then records a state. See `record`. */
  readonly snap: Snap;
  /** Component targets only: merges `props` into the mounted component's props, re-renders and waits for the page to settle. */
  readonly update: (props: Props) => Promise<void>;
}

/**
 * The default readiness check, as a page script: the framework adapter's `settled()` (component targets) if it has one,
 * fonts loaded, running transitions done, and the root's box unchanged for a few frames.
 */
export const settleScript = (selector: string) => `(async () => {
  const root = document.querySelector(${JSON.stringify(selector)});
  const frame = () => new Promise((done) => requestAnimationFrame(() => done()));
  const box = () => { const r = root.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].join(); };
  await window.__svjeez?.settled?.();
  await document.fonts.ready;
  let last = "", still = 0;
  for (let i = 0; i < 120 && still < 3; i++) {
    await frame();
    await Promise.all(document.getAnimations().filter((a) => a instanceof CSSTransition).map((a) => a.finished.catch(() => {})));
    const now = box();
    still = now === last ? still + 1 : 0;
    last = now;
  }
})()`;

/** A component target's identities, from its mounted adapter. Self-contained, so `record` can ship it as source. */
const mountedIdentify = (el: Element): string | undefined => window.__svjeez?.identify?.(el);

/** A title from the film file's path: `board.film.tsx` is "board", `index.tsx` is the folder it is in. */
export const titleFromFile = (file: string | undefined): string => {
  if (!file) {
    return "Untitled";
  }

  const [name = ""] = basename(file).split(".");

  return name === "index" ? basename(dirname(file)) : name;
};

const warn = (diagnostics: ReadonlyArray<Diagnostic>) => {
  if (diagnostics.length > 0) {
    // oxlint-disable-next-line eslint/no-console -- This is the documented default diagnostic sink; callers can supply onDiagnostics.
    console.warn(
      `svjeez/dom: ${diagnostics.length} approximation${diagnostics.length === 1 ? "" : "s"}\n${diagnostics.map(({ path, what }) => `  ${path}: ${what}`).join("\n")}`,
    );
  }
};

/** What the interaction script is, for the cache: the `run` function's source (whitespace-normalized) and the film file's text. */
export const scriptInputs = (run: { toString(): string }, film: string | undefined): string => {
  let file = "";

  try {
    if (film) {
      file = readFileSync(film, "utf8");
    }
  } catch {
    // A source file is optional: generated/evaluated films still hash the callback source.
  }

  return `${run.toString().replaceAll(/\s+/g, " ")}\n${file}`;
};

/**
 * Films a target: opens it, runs your interaction script, and returns the scene that morphs between the states you `snap`.
 *
 *     export default await film(serve(index, { selector: "#app" }), async ({ page, snap }) => {
 *       await snap("start");
 *       await page.getByRole("button").click();
 *       await snap("done", { duration: 0.7 });
 *     }, { scheme: "both", title: "Demo" });
 *
 * A target is an app (`serve`) or one mounted component (`component`, whose script can also `update` its props).
 * Throws if the page throws or logs a console error. Everything is closed afterwards, errors included.
 */
export const film = async <Props = never>(
  target: Target<Props> | Promise<Target<Props>>,
  run: (context: FilmContext<Props>) => Promise<void>,
  options: FilmOptions = {},
): Promise<Scene> => {
  const {
    theme,
    cursor,
    viewport,
    cache,
    text,
    curve,
    loop,
    still,
    onDiagnostics = warn,
    executablePath,
  } = options;

  const scheme = theme ? "both" : options.scheme;
  const caller = callerFile();
  const app = await target;
  const { selector } = app;
  const settle = options.settle ?? ((page: Page) => page.evaluate(settleScript(selector)));

  try {
    if (theme && options.scheme && options.scheme !== "both") {
      throw new Error(
        `film: a theme is filmed in both schemes, so its scene follows the viewer's. Leave scheme out, or make it "both", not ${JSON.stringify(options.scheme)}.`,
      );
    }

    const errors: Array<string> = [];

    const report = () =>
      new Error(`film: the page reported errors:\n${errors.map((e) => `  ${e}`).join("\n")}`);

    const check = () => {
      if (errors.length > 0) {
        throw report();
      }
    };

    let fail: ((error: Error) => void) | undefined;

    const failed = new Promise<never>((_, reject) => {
      fail = reject;
    });

    failed.catch(() => {});

    const capture = async (): Promise<Array<State>> => {
      const { page, close } = await openPage({
        url: app.url,
        ...(viewport && { viewport }),
        ...(executablePath && { executablePath }),
        ...(theme && { css: themeCss(theme) }),
        onError: (message) => {
          errors.push(message);
          fail?.(report());
        },
      });

      try {
        await Promise.race([page.waitForSelector(selector), failed]);
        await settle(page, selector);
        check();

        const identify = (await page.evaluate("Boolean(window.__svjeez?.identify)"))
          ? mountedIdentify
          : reactIdentify;

        const recorded = await record(
          page,
          selector,
          (snap) =>
            run({
              page,
              snap: async (name, timing) => {
                if (file && timing?.text) {
                  throw new Error(
                    `film: snap("${name}") has a text policy, which a cached film can't keep. Give it to film's text option instead, and decide by change.state.`,
                  );
                }

                if (file && timing?.curve) {
                  throw new Error(
                    `film: snap("${name}") has its own curve, which a cached film can't keep (a spring is not JSON). Give it to film's curve option instead.`,
                  );
                }

                await settle(page, selector);

                return snap(name, timing);
              },
              update: async (props) => {
                // SAFETY: `Props` is a plain object type; the runtime check in `serializeProps` is what holds it to JSON.
                const wire = serializeProps(props, "update");

                if (!(await page.evaluate("Boolean(window.__svjeez)"))) {
                  throw new Error(
                    "film: update() needs a component target. Make one with component() from @svjeez/dom/vite or @svjeez/dom/bun.",
                  );
                }

                await page.evaluate(`window.__svjeez.update(${JSON.stringify(wire)})`);
                await settle(page, selector);
                check();
              },
            }),
          { ...(scheme && { scheme }), ...(cursor && { cursor }), identify },
        );

        check();

        return recorded;
      } finally {
        await close();
      }
    };

    const origin = new URL(app.url).origin;
    const base = app.base ?? process.cwd();

    const file = cache ? cachePath(cache, app.film ?? caller) : undefined;

    const states = file
      ? fromPortable(
          await cached(
            file,
            {
              sources: await app.sources(),
              selector,
              scheme: scheme ?? null,
              ...(theme && { theme: themeCss(theme) }),
              viewport: viewport ?? null,
              ...(cursor && { cursor }),
              script: scriptInputs(run, app.film ?? caller),
            },
            async () => toPortable(await capture(), origin, base),
          ),
          origin,
          base,
        )
      : await capture();

    const { element, size, duration, diagnostics } = compile(await inlineAssets(states), {
      ...(theme && { theme }),
      ...(text && { text }),
      ...(curve && { curve }),
    });

    onDiagnostics(diagnostics);

    const title = options.title ?? app.title ?? titleFromFile(app.film ?? caller);

    return scene(
      {
        size,
        duration,
        title,
        ...(loop !== undefined && { loop }),
        ...(still !== undefined && { still }),
      },
      () => element,
    );
  } finally {
    await app.close();
  }
};
