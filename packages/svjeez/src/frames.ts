import type { Seconds } from "./model/time";
import type { Scheme } from "./model/ir";
import { loopLength, seek } from "./page";
import { rateNote, rateOf } from "./svg/rate";
import { systemColorScheme } from "./scheme";
import { launch, size } from "./browser";

export {
  measurePerf,
  formatPerf,
  type PerfOptions,
  type PerfReport,
  type PerfWindow,
} from "./perf";

export { checkPixels, type CheckOptions, type PixelReport } from "./check/check";

export type { Scheme };

export type FrameTimes =
  | { readonly times: ReadonlyArray<Seconds>; readonly count?: never }
  | { readonly count: number; readonly times?: never };

export interface CaptureOptions {
  readonly scale?: number;
  readonly scheme?: Scheme | "system";
  readonly background?: string;
  readonly executablePath?: string;
  /** The scene's length in seconds, when the caller knows it. Without it the length is read from the animations' periods, which can be shorter than the scene (a `duration: 8` scene whose tracks all `.loop(4)` measures 4s). */
  readonly duration?: Seconds;
  /** How many tabs capture in parallel, each holding its own copy of the scene. Default 1. */
  readonly pages?: number;
}

/** How `CaptureSession.capture` encodes: full-compression PNG, a quicker PNG, or JPEG (no alpha). */
export type CaptureEncoding = "png" | "fast-png" | "jpeg";

export type FrameOptions = FrameTimes &
  CaptureOptions & {
    readonly sheet?: boolean | { readonly columns?: number };
  };

export interface CaptureSession {
  readonly width: number;
  readonly height: number;
  readonly scale: number;
  readonly duration: Seconds;
  /** Whether the scene repeats. When it plays once, `duration` is its length and the last frame is held. */
  readonly loops: boolean;
  readonly playbackRate: number;
  readonly scheme: Scheme;
  /** Captures the scene at `time`. With `pages` above 1, calls run in parallel, one per idle tab. */
  capture(time: Seconds, encoding?: CaptureEncoding): Promise<Uint8Array>;
  /** Runs in the first tab only. */
  evaluate<A, R>(fn: (arg: A) => R | Promise<R>, arg: A): Promise<R>;
  /** Loads the script in the first tab only. */
  addScript(path: string): Promise<void>;
  close(): Promise<void>;
}

export interface Frame {
  readonly time: Seconds;
  readonly png: Uint8Array;
}

export interface Frames {
  readonly scheme: Scheme;
  readonly duration: Seconds;
  readonly loops: boolean;
  /** How many times faster than the scene's own clock it plays: the frame times are in scene seconds. */
  readonly playbackRate: number;
  readonly frames: ReadonlyArray<Frame>;
  readonly sheet?: Uint8Array;
}

const MAX_CAPTURE = 16_000;
const GAP = 12;
const CAPTION = 20;

const label = (time: Seconds): string => `${Number(time.toFixed(3))}s`;

const sheetHtml = (
  frames: ReadonlyArray<Frame>,
  width: number,
  columns: number,
  note: string | undefined,
): string => `<!doctype html>
<style>
  :root { color-scheme: light dark; background: Canvas; font: 12px ui-monospace, Menlo, monospace }
  body { margin: 0; padding: ${GAP}px; display: grid; grid-template-columns: repeat(${columns}, ${width}px); gap: ${GAP}px; width: max-content }
  figure { margin: 0 } img { display: block; width: ${width}px; outline: 1px solid GrayText } figcaption, p { height: ${CAPTION - 4}px; padding-top: 4px } p { margin: 0; grid-column: 1 / -1 }
</style>
${note === undefined ? "" : `<p>${note}</p>`}
${frames.map((frame) => `<figure><img src="data:image/png;base64,${Buffer.from(frame.png).toString("base64")}"><figcaption>t = ${label(frame.time)}</figcaption></figure>`).join("\n")}`;

const isSheetOptions = (sheet: FrameOptions["sheet"]): sheet is { readonly columns?: number } =>
  typeof sheet === "object";

type Browser = Awaited<ReturnType<typeof launch>>;

type Stage = Pick<CaptureSession, "width" | "height" | "scale" | "scheme" | "playbackRate"> & {
  readonly background: string;
  readonly duration: Seconds | undefined;
};

const resolve = (caller: string, svg: string, options: CaptureOptions): Stage => {
  const { width, height } = size(caller, svg);
  const scale = options.scale ?? 1;

  if (!(scale > 0 && Number.isFinite(scale))) {
    throw new Error(`${caller} needs a positive, finite scale, got ${scale}.`);
  }

  const scheme =
    !options.scheme || options.scheme === "system" ? systemColorScheme() : options.scheme;

  if (scheme !== "light" && scheme !== "dark") {
    throw new Error(`${caller} needs a scheme of system, light or dark, got ${scheme}.`);
  }

  return {
    width,
    height,
    scale,
    scheme,
    playbackRate: rateOf(svg),
    background: options.background ?? "Canvas",
    duration: options.duration,
  };
};

const ORIGIN = "https://svjeez.local/";

const stage = async (
  browser: Browser,
  svg: string,
  { width, height, scale, scheme, playbackRate, background, duration: given }: Stage,
): Promise<Omit<CaptureSession, "close">> => {
  const page = await browser.newPage({
    viewport: { width: Math.ceil(width), height: Math.ceil(height) },
    deviceScaleFactor: scale,
    colorScheme: scheme,
    reducedMotion: "no-preference",
  });

  const html = `<!doctype html><style>:root{color-scheme:${scheme}}body{margin:0}#stage{display:inline-block;line-height:0;background:${background}}</style><div id="stage">${svg}</div>`;

  await page.route(ORIGIN, (route) =>
    route.fulfill({ contentType: "text/html; charset=utf-8", body: html }),
  );
  await page.goto(ORIGIN);
  await page.evaluate(() => document.fonts.ready);
  const duration = given ?? (await page.evaluate(loopLength, undefined));

  const loops = await page.evaluate(
    () =>
      document.getAnimations().some((each) => each.effect?.getTiming().iterations === Infinity) ||
      [...document.querySelectorAll("animate, animateTransform, animateMotion, set")].some(
        (each) =>
          each.getAttribute("repeatCount") === "indefinite" ||
          (each.getAttribute("begin") ?? "").includes(".begin+"),
      ),
  );

  const session = await page.context().newCDPSession(page);

  await session.send("Emulation.setDefaultBackgroundColorOverride", {
    color: { r: 0, g: 0, b: 0, a: 0 },
  });

  const box = await page.evaluate(() => {
    const element = document.getElementById("stage");
    if (!element) {
      throw new Error("Capture stage is missing");
    }
    const { x, y, width, height } = element.getBoundingClientRect();

    return { x, y, width, height };
  });

  // The clip's scale is the device pixel ratio: CDP captures in CSS pixels otherwise.
  const clip = { ...box, scale };

  return {
    width,
    height,
    scale,
    scheme,
    duration,
    loops,
    playbackRate,
    capture: async (time, encoding = "png") => {
      await page.evaluate(seek, time);

      const { data } = await session.send("Page.captureScreenshot", {
        format: encoding === "jpeg" ? "jpeg" : "png",
        ...(encoding === "jpeg" && { quality: 92 }),
        ...(encoding !== "png" && { optimizeForSpeed: true }),
        clip,
        captureBeyondViewport: false,
        fromSurface: true,
      });

      return new Uint8Array(Buffer.from(data, "base64"));
    },
    // SAFETY: Playwright types the argument as Unboxed<A>, which is A itself for the plain data a CaptureSession passes.
    evaluate: <A, R>(fn: (arg: A) => R | Promise<R>, arg: A) =>
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- CaptureSession passes plain serializable data; Playwright's generic Unboxed<A> cannot express this identity.
      page.evaluate<R, A>(fn as Parameters<typeof page.evaluate<R, A>>[0], arg),
    addScript: async (path) => {
      await page.addScriptTag({ path });
    },
  };
};

const pooled = (
  first: Omit<CaptureSession, "close">,
  ...rest: Array<Omit<CaptureSession, "close">>
): Omit<CaptureSession, "close"> => {
  const idle = [first, ...rest];
  const waiting: Array<(page: Omit<CaptureSession, "close">) => void> = [];

  const take = () =>
    idle.pop() ??
    new Promise<Omit<CaptureSession, "close">>((resolve) => {
      waiting.push(resolve);
    });

  const give = (page: Omit<CaptureSession, "close">) => {
    const next = waiting.shift();

    if (next) {
      next(page);
    } else {
      idle.push(page);
    }
  };

  return {
    ...first,
    capture: async (time, encoding) => {
      const page = await take();

      try {
        return await page.capture(time, encoding);
      } finally {
        give(page);
      }
    },
  };
};

export interface OpenSceneOptions extends CaptureOptions {
  /** Name used in capture diagnostics when another API opens the scene. */
  readonly caller?: string;
}

export const openScene = async (
  svg: string,
  { caller = "openScene()", ...options }: OpenSceneOptions = {},
): Promise<CaptureSession> => {
  const settings = resolve(caller, svg, options);
  const pages = options.pages ?? 1;

  if (!(Number.isInteger(pages) && pages > 0)) {
    throw new Error(`${caller} needs a positive whole number of pages, got ${pages}.`);
  }
  const browser = await launch(caller, options.executablePath);

  try {
    const [first, ...rest] = await Promise.all(
      Array.from({ length: pages }, () => stage(browser, svg, settings)),
    );

    if (!first) {
      throw new Error("Capture needs at least one page");
    }
    return { ...pooled(first, ...rest), close: () => browser.close() };
  } catch (error) {
    await browser.close();
    throw error;
  }
};

export const renderFrames = async (svg: string, options: FrameOptions): Promise<Frames> => {
  const settings = resolve("renderFrames()", svg, options);

  if (options.times !== undefined) {
    if (options.times.length === 0) {
      throw new Error("renderFrames() needs at least one time, got an empty list.");
    }

    for (const time of options.times) {
      if (!(Number.isFinite(time) && time >= 0)) {
        throw new Error(`renderFrames() needs finite, non-negative times, got ${time}.`);
      }
    }
  } else if (!(Number.isInteger(options.count) && options.count > 0)) {
    throw new Error(`renderFrames() needs a positive whole count, got ${options.count}.`);
  }

  const columns = isSheetOptions(options.sheet) ? options.sheet.columns : undefined;

  if (columns !== undefined && !(Number.isInteger(columns) && columns > 0)) {
    throw new Error(
      `renderFrames() needs a positive whole number of sheet columns, got ${columns}.`,
    );
  }
  const browser = await launch("renderFrames()", options.executablePath);

  try {
    const { duration, loops, scheme, capture, playbackRate } = await stage(browser, svg, settings);

    const spread =
      loops || options.times !== undefined ? undefined : Math.max(1, options.count - 1);

    const times =
      options.times ??
      Array.from({ length: options.count }, (_, i) =>
        spread === undefined ? (i * duration) / options.count : (i * duration) / spread,
      );

    const frames: Array<Frame> = [];

    for (const time of times) {
      frames.push({ time, png: await capture(time) });
    }

    if (!options.sheet) {
      return { duration, loops, scheme, playbackRate, frames };
    }
    const across = Math.min(columns ?? 4, frames.length);
    const { width, height, scale } = settings;

    const sheetSize = Math.max(
      across * (width + GAP) + GAP,
      Math.ceil(frames.length / across) * (height + GAP + CAPTION) + GAP + CAPTION,
    );

    const sheetPage = await browser.newPage({
      viewport: { width: 1, height: 1 },
      deviceScaleFactor: Math.min(scale, MAX_CAPTURE / sheetSize),
      colorScheme: scheme,
    });

    await sheetPage.setContent(
      sheetHtml(
        frames,
        width,
        across,
        playbackRate === 1 ? undefined : rateNote(duration, playbackRate),
      ),
    );
    const sheet = new Uint8Array(await sheetPage.locator("body").screenshot());

    return { duration, loops, scheme, playbackRate, frames, sheet };
  } finally {
    await browser.close();
  }
};
