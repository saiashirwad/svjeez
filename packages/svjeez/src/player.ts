import type { Theme } from "./author/values";
import type { Scheme } from "./model/ir";
import { restyle } from "./restyle";

export type { Scheme };

/** How a scene must look right now: its scheme, and another theme for its tokens than the one it was built with. */
export interface Look {
  readonly scheme: Scheme;
  /**
   * The theme to repaint the scene with, worked out from its markup (a palette that follows the scene's code colors needs
   * to read it), or undefined for the scene as built. Give the same function for the same look: players compare by identity.
   */
  readonly theme?: (svg: string) => Theme | undefined;
}

export interface PlayerOptions {
  /** The URL of the scene's SVG. Defaults to the one in the img's `data-svjeez` (written by `<Scene poster>`), else its `data-live`, else its `src`. */
  readonly live?: string;
  /** The poster of the scene for a scheme, for the img as it is now. Defaults to the narrowest one in `data-svjeez` that is sharp at the img's size and screen. */
  readonly poster?: (scheme: Scheme, img: HTMLImageElement) => string | undefined;
  /** How the scene must look now. Defaults to the OS's scheme and the scene as built. */
  readonly look?: (img: HTMLImageElement) => Look;
  /** How long a change of picture fades, in seconds (default 0.2). */
  readonly fade?: number;
  /** The img already plays `live` as its `src` in the HTML, so its clock starts now and it is only swapped when it must differ. */
  readonly adopt?: boolean;
  /** How far outside the viewport, in pixels, a still may be before it is made again for a new look. */
  readonly near?: number;
}

export interface ShowOptions {
  readonly fade?: boolean;
}

export interface Player {
  readonly img: HTMLImageElement;
  /** What the player last showed: the scene playing, or its still. Undefined until it has shown either. */
  readonly state: "live" | "still" | undefined;
  /** For an adopted img, resolves once it shows what its look needs: at once when the file it already plays will do. */
  readonly ready: Promise<boolean>;
  /** Play the scene, or show its still when the viewer asked for less motion. */
  play(): Promise<boolean>;
  /** Go back to the still, if the scene is playing or about to. */
  stop(options?: ShowOptions): Promise<boolean>;
  /** Show the still. */
  still(options?: ShowOptions): Promise<boolean>;
  /** The look changed (the scheme, a palette): show the scene again in it. A playing scene goes on from where it is. */
  refresh(options?: ShowOptions): Promise<boolean>;
}

/** What `<Scene poster>` writes into an img's `data-svjeez`. */
interface Embedded {
  readonly live?: string;
  readonly posters?: Readonly<
    Partial<Record<Scheme, ReadonlyArray<{ src: string; width: number }>>>
  >;
}

const isPoster = (value: unknown): value is { src: string; width: number } =>
  typeof value === "object" &&
  value !== null &&
  "src" in value &&
  typeof value.src === "string" &&
  "width" in value &&
  typeof value.width === "number";

const isPosterList = (value: unknown): value is ReadonlyArray<{ src: string; width: number }> =>
  Array.isArray(value) && value.every(isPoster);

const isEmbedded = (value: unknown): value is Embedded => {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  if ("live" in value && value.live !== undefined && typeof value.live !== "string") {
    return false;
  }
  if (!("posters" in value) || value.posters === undefined) {
    return true;
  }
  const posters = value.posters;
  if (typeof posters !== "object" || posters === null) {
    return false;
  }
  return (
    (!("light" in posters) || posters.light === undefined || isPosterList(posters.light)) &&
    (!("dark" in posters) || posters.dark === undefined || isPosterList(posters.dark))
  );
};

const embeddedIn = (img: HTMLImageElement): Embedded => {
  try {
    const value: unknown = img.dataset.svjeez ? JSON.parse(img.dataset.svjeez) : {};
    return isEmbedded(value) ? value : {};
  } catch {
    return {};
  }
};

type Frame = { readonly url: string; readonly live?: string; readonly at?: number };

const systemScheme = (): Scheme =>
  matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";

/**
 * The OS's scheme when the page started playing scenes. WebKit keeps an SVG img in the scheme it first loaded in and
 * shares that copy among every img of the URL, so once the OS leaves this scheme a plain file can't follow it: the
 * scene is pinned instead.
 */
let firstScheme: Scheme | undefined;

/** Whether the plain file shows `scheme` by itself. */
const follows = (scheme: Scheme) => {
  firstScheme ??= systemScheme();

  return scheme === systemScheme() && scheme === firstScheme;
};

const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

const sources = new Map<string, Promise<string | undefined>>();

const source = (live: string) => {
  let svg = sources.get(live);

  if (!svg) {
    svg = fetch(live)
      .then((response) => (response.ok ? response.text() : undefined))
      .then((text) => text || undefined)
      .catch(() => void sources.delete(live));
    sources.set(live, svg);
  }

  return svg;
};

const turns = new WeakMap<HTMLImageElement, number>();
const clocks = new WeakMap<HTMLImageElement, { live: string; at: number; started: number }>();
const revoke = (url: string | null) => url?.startsWith("blob:") && URL.revokeObjectURL(url);

/** How far in, in seconds, the scene an img plays is. */
const elapsed = (img: HTMLImageElement) => {
  const clock = clocks.get(img);

  return clock ? clock.at + (performance.now() - clock.started) / 1000 : 0;
};

const FIT = new Map([
  ["fill", "100% 100%"],
  ["cover", "cover"],
  ["contain", "contain"],
  ["scale-down", "contain"],
  ["none", "auto"],
]);

const crossfade = (img: HTMLImageElement, old: string, duration: number) => {
  if (!img.offsetParent) {
    return revoke(old);
  }
  const style = getComputedStyle(img);
  const veil = document.createElement("span");
  veil.setAttribute("aria-hidden", "true");
  Object.assign(veil.style, {
    position: "absolute",
    left: `${img.offsetLeft}px`,
    top: `${img.offsetTop}px`,
    width: `${img.offsetWidth}px`,
    height: `${img.offsetHeight}px`,
    borderRadius: style.borderRadius,
    background: `url("${old}") ${style.objectPosition} / ${FIT.get(style.objectFit) ?? "100% 100%"} no-repeat`,
    pointerEvents: "none",
  });
  img.after(veil);
  const cleanup = () => {
    veil.remove();
    revoke(old);
  };
  veil
    .animate({ opacity: [1, 0] }, { duration, easing: "ease-out" })
    .finished.then(cleanup, cleanup);
};

const letGo = (img: HTMLImageElement) => {
  img.removeAttribute("srcset");
  img
    .closest("picture")
    ?.querySelectorAll("source")
    .forEach((one) => one.remove());
};

/**
 * Loads and decodes `url` in an img inside the document. WebKit shares one SVG document per URL among all imgs, and an
 * SVG first loaded without a rendered img (a detached `new Image()`, a preload) stays in the light scheme for all of them.
 */
const preload = async (url: string) => {
  const probe = document.createElement("img");
  probe.alt = "";
  probe.setAttribute("aria-hidden", "true");
  Object.assign(probe.style, {
    position: "fixed",
    left: "0",
    top: "0",
    width: "1px",
    height: "1px",
    opacity: "0",
    pointerEvents: "none",
  });
  document.body.append(probe);
  probe.src = url;
  await probe.decode().catch(() => {});
  probe.remove();
};

/** Show `next` in the img once it has decoded, unless a later call got there first. */
const show = async (
  img: HTMLImageElement,
  next: Frame | Promise<Frame>,
  { fade = false, duration = 200 } = {},
) => {
  const turn = (turns.get(img) ?? 0) + 1;
  turns.set(img, turn);
  const frame = await next;
  const old = img.getAttribute("src");

  if (frame.url !== old) {
    await preload(frame.url);
  }

  if (turns.get(img) !== turn) {
    if (frame.url !== img.getAttribute("src")) {
      revoke(frame.url);
    }

    return false;
  }

  if (frame.url === old) {
    return true;
  }

  if (frame.live) {
    clocks.set(img, { live: frame.live, at: frame.at ?? 0, started: performance.now() });
  } else {
    clocks.delete(img);
  }
  const fades = fade && old && !calm();

  if (fades) {
    crossfade(img, old, duration);
  }
  img.src = frame.url;
  letGo(img);

  if (!fades) {
    revoke(old);
  }

  return true;
};

let lead = 0;

const nearby = new Map<number, IntersectionObserver>();
const watchers = new WeakMap<Element, (near: boolean) => void>();

const watch = (img: HTMLImageElement, margin: number, change: (near: boolean) => void) => {
  let observer = nearby.get(margin);

  if (!observer) {
    observer = new IntersectionObserver(
      (entries) => entries.forEach((entry) => watchers.get(entry.target)?.(entry.isIntersecting)),
      { rootMargin: `${margin}px 0px` },
    );
    nearby.set(margin, observer);
  }

  watchers.set(img, change);
  observer.observe(img);
};

/**
 * Plays a scene's SVG in an `<img>` and shows its still in between: the poster, or when the look differs from what the
 * HTML was built for (Safari answers prefers-color-scheme with the OS's scheme whatever the page says, and a palette
 * is another theme), a copy of the scene restyled for it. A scene keeps its time when its look changes under it.
 */
export const player = (img: HTMLImageElement, options: PlayerOptions = {}): Player => {
  firstScheme ??= systemScheme();
  const embedded = embeddedIn(img);
  const live = options.live ?? embedded.live ?? img.dataset.live ?? img.getAttribute("src");
  if (live === null) {
    throw new Error("player() needs a live URL or an img src");
  }

  const look: (img: HTMLImageElement) => Look =
    options.look ?? (() => ({ scheme: systemScheme() }));

  const poster =
    options.poster ??
    ((scheme: Scheme, one: HTMLImageElement) => {
      const list = embedded.posters?.[scheme] ?? [];
      const wide = one.clientWidth * devicePixelRatio;

      return (list.find((each) => each.width >= wide) ?? list.at(-1))?.src;
    });

  const duration = (options.fade ?? 0.2) * 1000;

  let wanted: "live" | "still" | undefined;
  let state: Player["state"];
  let near = false;
  let shown: Look = { scheme: systemScheme() };

  const pinTo = (now: Look) => (follows(now.scheme) ? undefined : now.scheme);

  const paint = async (now: Look, { at = 0, still = false } = {}) => {
    const svg = await source(live);

    if (!svg) {
      return undefined;
    }
    const out = restyle(svg, { theme: now.theme?.(svg), scheme: pinTo(now), at, still });

    return URL.createObjectURL(new Blob([out], { type: "image/svg+xml" }));
  };

  /** The scene playing from `at` seconds in, in the look it must have: the plain file when that needs nothing. */
  const playing = async (now: Look, at = 0): Promise<Frame> => {
    if (!now.theme && !pinTo(now) && (!at || img.getAttribute("src") === live)) {
      return { url: live, live, at: 0 };
    }
    const url = await paint(now, { at });

    return url ? { url, live, at } : { url: live, live, at: 0 };
  };

  const frozen = async (now: Look, withPoster: boolean): Promise<Frame> => {
    const known = withPoster ? poster(now.scheme, img) : undefined;

    if (!now.theme && (known || !pinTo(now))) {
      return { url: known ?? live };
    }

    return { url: (await paint(now, { still: true })) ?? known ?? live };
  };

  const settle = (now: Look, ok: boolean) => {
    if (ok) {
      shown = now;
    }

    return ok;
  };

  const mark = (to: "loading" | "live" | "still") => {
    img.dataset.state = to;
  };

  const still = async ({ fade = false }: ShowOptions = {}) => {
    wanted = "still";
    state = "still";
    mark("still");
    const now = look(img);

    return settle(now, await show(img, frozen(now, true), { fade, duration }));
  };

  const play = async () => {
    if (calm()) {
      return state === "still" ? true : still();
    }

    if (wanted === "live") {
      return true;
    }
    wanted = "live";
    mark("loading");
    const now = look(img);
    const ok = await show(img, playing(now), { duration });

    if (ok) {
      state = "live";
      mark("live");
    }

    return settle(now, ok);
  };

  const replay = async () => {
    const clock = clocks.get(img);

    if (!clock) {
      return false;
    }
    const asked = performance.now();
    const before = img.getAttribute("src");
    const now = look(img);
    const ok = await show(img, playing(now, elapsed(img) + lead), { fade: true, duration });

    if (ok && img.getAttribute("src") !== before) {
      lead = (performance.now() - asked) / 1000;
    }

    return settle(now, ok);
  };

  const stale = () => {
    const now = look(img);

    return !img.getAttribute("src") || now.scheme !== shown.scheme || now.theme !== shown.theme;
  };

  const refresh = async ({ fade = false }: ShowOptions = {}) => {
    if (options.adopt) {
      return follow(fade);
    }

    if (state === "live") {
      return replay();
    }

    if (wanted === "live") {
      wanted = undefined;

      return play();
    }

    if (stale() && near) {
      return still({ fade });
    }

    return false;
  };

  const follow = async (fade: boolean) => {
    const now = look(img);

    if (calm() && now.theme) {
      return settle(now, await show(img, frozen(now, false), { duration }));
    }

    if (calm()) {
      return settle(now, await show(img, pinTo(now) ? playing(now) : { url: live }, { duration }));
    }

    return clocks.has(img)
      ? replay()
      : settle(now, await show(img, playing(now), { fade, duration }));
  };

  let ready = Promise.resolve(true);

  if (options.adopt) {
    const now = look(img);

    if (calm() || now.theme || pinTo(now)) {
      ready = follow(false);
    } else {
      const start = (started: number) => clocks.set(img, { live, at: 0, started });

      if (!img.complete) {
        img.addEventListener("load", () => start(performance.now()), { once: true });
      } else {
        const [entry] = performance.getEntriesByName(img.src);
        start(
          entry && "responseEnd" in entry && typeof entry.responseEnd === "number"
            ? entry.responseEnd
            : performance.now(),
        );
      }
    }
  } else {
    watch(img, options.near ?? 400, (isNear) => {
      near = isNear;

      if (!isNear) {
        return;
      }

      if (wanted !== "live" && stale()) {
        still().catch(reportError);
      }
    });
  }

  const stop = async ({ fade = true }: ShowOptions = {}) => {
    if (wanted !== "live") {
      return false;
    }
    wanted = undefined;

    return still({ fade });
  };

  return {
    img,
    get state() {
      return state;
    },
    ready,
    play,
    still,
    stop,
    refresh,
  };
};

/** Something that plays and stops a player, and the way to undo it. */
export type Trigger = (player: Player) => () => void;

const listen = (target: EventTarget, type: string, run: (event: Event) => void) => {
  target.addEventListener(type, run);
  return () => target.removeEventListener(type, run);
};

const isNode = (value: unknown): value is Node =>
  typeof value === "object" &&
  value !== null &&
  "nodeType" in value &&
  typeof value.nodeType === "number";

/**
 * Plays while the pointer rests on `on` for `delay` milliseconds, and stops when it leaves. Focus on `focus` does the same
 * at once. Over `ignore` (a menu in the card) the wait starts over.
 */
export const hovered =
  (
    on: Element,
    { delay = 150, ignore, focus }: { delay?: number; ignore?: Element; focus?: HTMLElement } = {},
  ): Trigger =>
  (player) => {
    let timer: ReturnType<typeof setTimeout> | undefined;

    const later = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        player.play().catch(reportError);
      }, delay);
    };

    const leave = () => {
      clearTimeout(timer);
      player.stop().catch(reportError);
    };

    const undo = [
      listen(on, "pointerenter", later),
      listen(on, "pointerleave", leave),
      ...(ignore
        ? [
            listen(ignore, "pointerenter", () => clearTimeout(timer)),
            listen(ignore, "pointerleave", (event) => {
              const to = "relatedTarget" in event ? event.relatedTarget : null;
              if (isNode(to) && on.contains(to) && !ignore.contains(to)) {
                later();
              }
            }),
          ]
        : []),
      ...(focus
        ? [
            listen(focus, "focus", () => {
              player.play().catch(reportError);
            }),
            listen(focus, "blur", leave),
          ]
        : []),
    ];

    return () => {
      clearTimeout(timer);
      undo.forEach((off) => off());
    };
  };

/** Plays while at least `threshold` of the img is on screen, and stops when it is not. */
export const seen =
  ({ threshold = 0.75 }: { threshold?: number } = {}): Trigger =>
  (player) => {
    const observer = new IntersectionObserver(
      (entries) =>
        entries.forEach((entry) => {
          (entry.isIntersecting ? player.play() : player.stop()).catch(reportError);
        }),
      { threshold },
    );

    observer.observe(player.img);

    return () => observer.disconnect();
  };
