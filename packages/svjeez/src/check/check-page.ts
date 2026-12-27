import { seek } from "../browser-seek";

export interface PageElement {
  readonly tag: string;
  readonly key?: string;
  readonly source?: string;
  readonly text?: string;
  readonly order: number;
  readonly masked?: boolean;
  readonly soft?: boolean;
  readonly cycle?: number;
}

export interface PageSetup {
  readonly width: number;
  readonly height: number;
  readonly leaves: ReadonlyArray<PageElement>;
  readonly animated: ReadonlyArray<PageElement>;
}

export type PageBox = readonly [
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
];

export interface PageSeries {
  readonly changes: boolean;
  readonly opacity: ReadonlyArray<number>;
  readonly drawn: ReadonlyArray<number>;
  readonly shown: number;
  readonly filled: boolean;
  readonly hold?: number;
  readonly shownThroughout: boolean;
  readonly empty: boolean;
}

interface State {
  readonly seek: (time: number) => void;
  readonly svg: SVGSVGElement;
  readonly leaves: ReadonlyArray<Element>;
  readonly animated: ReadonlyArray<{
    readonly el: Element;
    readonly css: ReadonlyArray<string>;
    readonly smil: ReadonlyArray<string>;
    readonly keyed: boolean;
  }>;
}

interface Scope {
  readonly document: Document;
  __svjeezCheck?: State;
}

const setupPage = (seekPage: typeof seek): PageSetup => {
  const svg = document.querySelector("svg");

  if (!svg) {
    throw new Error("checkPixels() found no <svg> in the page.");
  }

  // oxlint-disable-next-line unicorn/consistent-function-scoping -- This function is serialized into the browser, so its guards must travel with it.
  const isKeyframeEffect = (effect: AnimationEffect | null): effect is KeyframeEffect =>
    effect !== null && "getKeyframes" in effect && typeof effect.getKeyframes === "function";

  // oxlint-disable-next-line unicorn/consistent-function-scoping -- CSSOM's base CSSRule type does not discriminate subclasses, and this guard must be serialized.
  const isKeyframesRule = (rule: CSSRule): rule is CSSKeyframesRule =>
    rule.type === CSSRule.KEYFRAMES_RULE;

  // oxlint-disable-next-line unicorn/consistent-function-scoping -- CSSOM's base CSSRule type does not discriminate subclasses, and this guard must be serialized.
  const isKeyframeRule = (rule: CSSRule): rule is CSSKeyframeRule =>
    rule.type === CSSRule.KEYFRAME_RULE;

  // oxlint-disable-next-line unicorn/consistent-function-scoping -- Grouping rules expose their child rule list; the guard is part of the serialized callback.
  const hasRules = (rule: CSSRule): rule is CSSRule & { cssRules: CSSRuleList } =>
    "cssRules" in rule &&
    typeof rule.cssRules === "object" &&
    rule.cssRules !== null &&
    "item" in rule.cssRules &&
    typeof rule.cssRules.item === "function";

  // oxlint-disable-next-line unicorn/consistent-function-scoping -- Animation's base type does not expose CSSAnimation.animationName; this guard must be serialized.
  const isCSSAnimation = (animation: Animation): animation is CSSAnimation =>
    "animationName" in animation && typeof animation.animationName === "string";

  const UNPAINTED = new Set([
    "defs",
    "clippath",
    "mask",
    "pattern",
    "marker",
    "symbol",
    "lineargradient",
    "radialgradient",
    "filter",
    "title",
    "desc",
    "style",
    "script",
    "metadata",
    "foreignobject",
  ]);

  const LEAF = new Set([
    "path",
    "rect",
    "circle",
    "ellipse",
    "line",
    "polyline",
    "polygon",
    "text",
    "image",
    "use",
  ]);

  const painted = (el: Element): boolean => {
    for (let at: Element | null = el.parentElement; at && at !== svg; at = at.parentElement) {
      if (UNPAINTED.has(at.localName.toLowerCase()) || at.localName === "text") {
        return false;
      }
    }

    return true;
  };

  const all = [...svg.querySelectorAll("*")];
  const order = new Map(all.map((el, index) => [el, index]));

  const describe = (el: Element): PageElement => {
    const source = el.closest("[data-source]")?.getAttribute("data-source") ?? undefined;
    const key = el.closest("[data-key]")?.getAttribute("data-key") ?? undefined;

    const text =
      el.localName === "text"
        ? (el.textContent ?? "").replaceAll(/\s+/g, " ").trim().slice(0, 40)
        : undefined;

    let masked = false;

    for (let at: Element | null = el; at && at !== svg && !masked; at = at.parentElement) {
      masked = getComputedStyle(at).mask !== "none" && getComputedStyle(at).mask !== "";
    }

    const paint = getComputedStyle(el);
    const soft = paint.fill.startsWith("url(") && paint.stroke === "none";
    const rate = Number.parseFloat(svg.getAttribute("data-playback-rate") ?? "") || 1;
    let cycle: number | undefined;

    for (let at: Element | null = el; at && at !== svg; at = at.parentElement) {
      for (const animation of at.getAnimations()) {
        const effect = animation.effect;
        const timing = effect?.getTiming();
        const length = Number(timing?.duration) || 0;
        const keys = isKeyframeEffect(effect) ? effect.getKeyframes() : [];

        const stepped =
          keys.length > 1 &&
          keys.slice(0, -1).every((key) => /^steps?\(|^step-/.test(String(key.easing)));

        if (
          stepped &&
          timing?.iterations === Infinity &&
          length > 0 &&
          Math.abs((((timing.delay ?? 0) / length) % 1) * length) < 1
        ) {
          cycle = Math.min(cycle ?? Infinity, (length / 1000) * rate);
        }
      }
    }

    return {
      tag: el.localName,
      order: order.get(el) ?? 0,
      ...(key !== undefined && { key }),
      ...(source && { source }),
      ...(text !== undefined && { text }),
      ...(masked && { masked }),
      ...(soft && { soft }),
      ...(cycle !== undefined && { cycle }),
    };
  };

  const leaves = all.filter((el) => LEAF.has(el.localName) && painted(el));
  const targets = new Map<Element, { css: Set<string>; smil: Set<string>; keyed: boolean }>();

  const entry = (el: Element) => {
    const found = targets.get(el) ?? {
      css: new Set<string>(),
      smil: new Set<string>(),
      keyed: false,
    };

    targets.set(el, found);

    return found;
  };

  const SKIP = new Set(["offset", "easing", "composite", "computedOffset"]);

  const declared = new Map<string, Set<string>>();
  const varies = new Set<string>();

  const scan = (rules: CSSRuleList) => {
    for (const rule of rules) {
      if (isKeyframesRule(rule)) {
        const names = declared.get(rule.name) ?? new Set<string>();
        declared.set(rule.name, names);

        const seen = new Map<string, string>();

        for (const frame of rule.cssRules) {
          if (isKeyframeRule(frame)) {
            for (let i = 0; i < frame.style.length; i++) {
              const property = frame.style.item(i);
              const value = frame.style.getPropertyValue(property).trim();
              names.add(property);

              if (property === "animation-timing-function") {
                continue;
              }

              if (seen.has(property) && seen.get(property) !== value) {
                varies.add(rule.name);
              }
              seen.set(property, value);
            }
          }
        }
      } else if (hasRules(rule)) {
        scan(rule.cssRules);
      }
    }
  };

  for (const sheet of document.styleSheets) {
    scan(sheet.cssRules);
  }

  for (const el of all) {
    for (const animation of el.getAnimations()) {
      const effect = animation.effect;

      if (!isKeyframeEffect(effect) || effect.target !== el) {
        continue;
      }
      const css = entry(el).css;

      for (const frame of effect.getKeyframes()) {
        for (const key of Object.keys(frame)) {
          if (!SKIP.has(key)) {
            css.add(key);
          }
        }
      }

      if (isCSSAnimation(animation) && varies.has(animation.animationName)) {
        entry(el).keyed = true;
      }

      if (isCSSAnimation(animation)) {
        for (const key of declared.get(animation.animationName) ?? []) {
          if (key !== "animation-timing-function") {
            css.add(key);
          }
        }
      }
    }
  }

  // oxlint-disable-next-line unicorn/consistent-function-scoping -- Playwright serializes setupPage without module bindings.
  const moves = (animation: Element, target: Element, name: string): boolean => {
    const values = animation.getAttribute("values");

    if (values !== null) {
      return new Set(values.split(";").map((value) => value.trim())).size > 1;
    }

    if (animation.localName === "animateMotion" || animation.hasAttribute("by")) {
      return true;
    }

    const to = animation.getAttribute("to");
    const from = animation.getAttribute("from") ?? target.getAttribute(name);

    return to !== null && to.trim() !== from?.trim();
  };

  for (const animation of svg.querySelectorAll("animate, animateTransform, animateMotion, set")) {
    const href = animation.getAttribute("href") ?? animation.getAttribute("xlink:href");
    const target = href ? document.getElementById(href.slice(1)) : animation.parentElement;

    if (!target) {
      continue;
    }

    const name =
      animation.localName === "animateMotion"
        ? "transform"
        : (animation.getAttribute("attributeName") ?? "transform");

    const found = entry(target);
    found.smil.add(name);

    if (moves(animation, target, name)) {
      found.keyed = true;
    }
  }

  /** In a group kept for the other color scheme, whose animations still run while nothing of it is drawn. */
  const otherScheme = (el: Element): boolean => {
    for (let at: Element | null = el; at && at !== svg; at = at.parentElement) {
      if (["defs", "mask", "clipPath"].includes(at.localName)) {
        return false;
      }

      if (getComputedStyle(at).display === "none") {
        return true;
      }
    }

    return false;
  };

  const animated = [...targets].flatMap(([el, { css, smil, keyed }]) =>
    otherScheme(el) ? [] : [{ el, css: [...css], smil: [...smil], keyed }],
  );

  const scope: Scope = window;
  scope.__svjeezCheck = { seek: (time) => seekPage(time, document, svg), svg, leaves, animated };
  const box = svg.viewBox.baseVal;

  return {
    width: box && box.width > 0 ? box.width : svg.getBoundingClientRect().width,
    height: box && box.height > 0 ? box.height : svg.getBoundingClientRect().height,
    leaves: leaves.map(describe),
    animated: animated.map(({ el }) => describe(el)),
  };
};

// SAFETY: Playwright serializes this callback, including both function bodies and no imports.
// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- Function's constructor type cannot express the return type of the embedded, typed setupPage callback.
export const setup = new Function(`return (${setupPage})(${seek});`) as () => PageSetup;

export const measure = ({ time, before }: { time: number; before: number }): Array<PageBox> => {
  const scope: Scope = window;
  const state = scope.__svjeezCheck;

  if (!state) {
    throw new Error("checkPixels() measured a page it had not set up.");
  }
  const { seek, svg, leaves } = state;
  const isGraphics = (el: Element): el is SVGGraphicsElement =>
    el.namespaceURI === svg.namespaceURI && "getBBox" in el && "getScreenCTM" in el;
  const isClip = (el: Element | null): el is SVGClipPathElement =>
    el !== null && el.namespaceURI === svg.namespaceURI && el.localName === "clipPath";
  const frame = svg.getBoundingClientRect();
  const view = svg.viewBox.baseVal;
  const sx = view && view.width > 0 ? view.width / frame.width : 1;
  const sy = view && view.height > 0 ? view.height / frame.height : 1;
  const ox = view && view.width > 0 ? view.x : 0;
  const oy = view && view.height > 0 ? view.y : 0;

  const snapshot = () => {
    const styles = new Map<Element, CSSStyleDeclaration>();

    const style = (el: Element) => {
      let found = styles.get(el);

      if (!found) {
        found = getComputedStyle(el);
        styles.set(el, found);
      }

      return found;
    };

    const clipOf = (el: Element): DOMRect | undefined => {
      const id = /url\(["']?#([^"')]+)/.exec(style(el).clipPath)?.[1];
      const clip = id ? document.getElementById(id) : null;

      if (!isClip(clip) || clip.clipPathUnits.baseVal !== 1 || !isGraphics(el)) {
        return undefined;
      }
      const ctm = el.getScreenCTM();
      const page = svg.getScreenCTM()?.inverse();

      if (!ctm || !page) {
        return undefined;
      }

      let x0 = Infinity,
        y0 = Infinity,
        x1 = -Infinity,
        y1 = -Infinity;

      for (const child of clip.children) {
        if (!isGraphics(child)) {
          continue;
        }
        const b = child.getBBox();
        // Its CSS scale and translate count too: typed() opens its clip with them.
        const own = child.getScreenCTM();
        const m = own ? ctm.multiply(page.multiply(own)) : ctm;

        for (const [x, y] of [
          [b.x, b.y],
          [b.x + b.width, b.y],
          [b.x, b.y + b.height],
          [b.x + b.width, b.y + b.height],
        ] as const) {
          const p = new DOMPoint(x, y).matrixTransform(m);
          x0 = Math.min(x0, p.x);
          y0 = Math.min(y0, p.y);
          x1 = Math.max(x1, p.x);
          y1 = Math.max(y1, p.y);
        }
      }

      return x0 <= x1 ? new DOMRect(x0, y0, x1 - x0, y1 - y0) : undefined;
    };

    const clips = new Map<Element, DOMRect | null>();

    return leaves.map((el): PageBox => {
      let opacity = 1;
      let r = el.getBoundingClientRect();
      const parts = [...el.querySelectorAll("tspan")];

      // typed() keeps the letters still to come in place, hidden.
      if (parts.some((part) => style(part).visibility === "hidden")) {
        let left = r.right;
        let right = r.left;
        for (const part of parts) {
          if (style(part).visibility !== "hidden") {
            const box = part.getBoundingClientRect();
            left = Math.min(left, box.left);
            right = Math.max(right, box.right);
          }
        }
        r = new DOMRect(left, r.top, Math.max(0, right - left), r.height);
      }

      let x0 = r.left,
        y0 = r.top,
        x1 = r.right,
        y1 = r.bottom;

      for (let at: Element | null = el; at && at !== svg; at = at.parentElement) {
        const s = style(at);
        opacity *= Number.parseFloat(s.opacity) || 0;

        if (s.clipPath === "none") {
          continue;
        }
        let clip = clips.get(at);

        if (clip === undefined) {
          clip = clipOf(at) ?? null;
          clips.set(at, clip);
        }

        if (clip) {
          x0 = Math.max(x0, clip.left);
          y0 = Math.max(y0, clip.top);
          x1 = Math.min(x1, clip.right);
          y1 = Math.min(y1, clip.bottom);
        }
      }

      const s = style(el);

      // draw() and trim() set the path's length to 1 and slide one dash as long as what is drawn along it.
      const undrawn =
        el.getAttribute("pathLength") === "1" &&
        Number.parseFloat(s.strokeDashoffset) >= Number.parseFloat(s.strokeDasharray);

      const paints =
        s.visibility !== "hidden" &&
        s.display !== "none" &&
        r.width + r.height > 0 &&
        x1 - x0 > 0.5 &&
        y1 - y0 > 0.5 &&
        (el.localName === "image" ||
          el.localName === "use" ||
          (s.fill !== "none" && Number.parseFloat(s.fillOpacity) > 0) ||
          (s.stroke !== "none" && !undrawn));

      r = new DOMRect(
        (x0 - frame.left) * sx + ox,
        (y0 - frame.top) * sy + oy,
        Math.max(0, x1 - x0) * sx,
        Math.max(0, y1 - y0) * sy,
      );
      let middle = [(r.left + r.right) / 2, (r.top + r.bottom) / 2, Math.sqrt(r.width * r.height)];

      if (isGraphics(el)) {
        const own = el.getBBox();
        const m = el.getScreenCTM();

        if (m) {
          const p = new DOMPoint(own.x + own.width / 2, own.y + own.height / 2).matrixTransform(m);
          const scale = Math.sqrt(Math.abs(m.a * m.d - m.b * m.c));
          middle = [
            (p.x - frame.left) * sx + ox,
            (p.y - frame.top) * sy + oy,
            Math.sqrt(own.width * own.height) * scale * sx,
          ];
        }
      }

      return [
        r.left,
        r.top,
        r.right,
        r.bottom,
        opacity,
        paints ? 1 : 0,
        1,
        middle[0] ?? 0,
        middle[1] ?? 0,
        middle[2] ?? 0,
      ];
    });
  };

  seek(before);
  const then = snapshot();
  seek(time);
  const now = snapshot();

  return now.map((box, index) => {
    const old = then[index] ?? box;

    const still =
      box.slice(0, 4).every((v, i) => Math.abs(v - (old[i] ?? v)) < 0.5) &&
      Math.abs(box[4] - old[4]) < 0.02 &&
      box[5] === old[5];

    return [box[0], box[1], box[2], box[3], box[4], box[5], still ? 1 : 0, box[7], box[8], box[9]];
  });
};

export const sweep = ({
  duration,
  steps,
  within,
}: {
  duration: number;
  steps: number;
  within: number;
}): Array<PageSeries> => {
  const scope: Scope = window;
  const state = scope.__svjeezCheck;

  if (!state) {
    throw new Error("checkPixels() measured a page it had not set up.");
  }
  const { seek, svg, animated } = state;
  const isGraphics = (el: Element): el is SVGGraphicsElement =>
    el.namespaceURI === svg.namespaceURI && "getCTM" in el;

  const smilValue = (el: Element, name: string, style: CSSStyleDeclaration): string => {
    if (name !== "transform" || !isGraphics(el)) {
      return style.getPropertyValue(name);
    }
    const m = el.getCTM();

    return m ? [m.a, m.b, m.c, m.d, m.e, m.f].map((v) => v.toFixed(3)).join(",") : "";
  };

  const signatures: Array<Array<string>> = animated.map(() => []);
  const opacity: Array<Array<number>> = animated.map(() => []);
  const drawn: Array<Array<number>> = animated.map(() => []);
  const shown: Array<number> = [];
  const filled: Array<boolean> = [];

  const UNPAINTED = [
    "defs",
    "clipPath",
    "mask",
    "pattern",
    "marker",
    "symbol",
    "linearGradient",
    "radialGradient",
    "filter",
  ];

  const rendered = animated.map(({ el }) => !UNPAINTED.some((tag) => el.closest(tag)));
  const boxed = animated.map(() => false);

  for (let step = 0; step < steps; step++) {
    seek((step * duration) / steps);
    animated.forEach(({ el, css, smil }, index) => {
      const style = getComputedStyle(el);
      signatures[index]?.push(
        [
          ...css.map((name) =>
            style.getPropertyValue(
              name.startsWith("--")
                ? name
                : name.replaceAll(/[A-Z]/g, (c) => `-${c.toLowerCase()}`),
            ),
          ),
          ...smil.map((name) => smilValue(el, name, style)),
        ].join("|"),
      );
      opacity[index]?.push(Number.parseFloat(style.opacity) || 0);
      const rect = el.getBoundingClientRect();

      if (rect.width > 0 || rect.height > 0) {
        boxed[index] = true;
      }
      const dash = Number.parseFloat(style.strokeDasharray.split(/[\s,]+/)[0] ?? "");
      const offset = Number.parseFloat(style.strokeDashoffset);
      drawn[index]?.push(
        dash > 0 && Number.isFinite(offset) ? Math.max(0, Math.min(1, 1 - offset / dash)) : 1,
      );

      if (step > 0) {
        return;
      }
      let product = style.visibility === "hidden" ? 0 : 1;

      for (let at: Element | null = el; at && at !== svg; at = at.parentElement) {
        product *= Number.parseFloat(getComputedStyle(at).opacity) || 0;
      }
      const box = el.getBoundingClientRect();
      const frame = svg.getBoundingClientRect();

      const onCanvas =
        box.right > frame.left &&
        box.left < frame.right &&
        box.bottom > frame.top &&
        box.top < frame.bottom &&
        box.width + box.height > 0;

      shown.push(onCanvas ? product : 0);
      filled.push(
        style.fill !== "none" &&
          (Number.parseFloat(style.fillOpacity) || 0) > 0 &&
          el.localName !== "g" &&
          !css.includes("fill"),
      );
    });
  }

  const holds = animated.map(({ el }, index) => {
    const values = opacity[index] ?? [];

    const cut = values.findIndex(
      (value, i) => i > 0 && value <= 0.05 && (values[i - 1] ?? 0) > 0.5,
    );

    if (
      (values[0] ?? 0) <= 0.5 ||
      cut <= 0 ||
      values.slice(0, cut).some((value) => Math.abs(value - (values[0] ?? 0)) > 0.01)
    ) {
      return undefined;
    }

    const valueAt = (time: number) => {
      seek(time);

      return Number.parseFloat(getComputedStyle(el).opacity) || 0;
    };

    const found = (cut * duration) / steps;
    let hidden = found;

    for (let time = ((cut - 1) * duration) / steps; time < found; time += 0.01) {
      if (valueAt(time) <= 0.05) {
        hidden = time;
        break;
      }
    }

    for (let time = found; time <= found + within; time += 0.01) {
      if (valueAt(time) > 0.05) {
        return time - hidden;
      }
    }

    return undefined;
  });

  return animated.map((_, index) => {
    const series = signatures[index] ?? [];
    const hold = holds[index];

    const only =
      animated[index]?.css.every((name) => name === "visibility") &&
      animated[index]?.smil.length === 0;

    return {
      shownThroughout: Boolean(only) && series[0] === "visible",
      empty: Boolean(rendered[index]) && !boxed[index],
      ...(hold !== undefined && { hold }),
      changes: Boolean(animated[index]?.keyed) || series.some((value) => value !== series[0]),
      opacity: opacity[index] ?? [],
      drawn: drawn[index] ?? [],
      shown: shown[index] ?? 0,
      filled: filled[index] ?? false,
    };
  });
};
