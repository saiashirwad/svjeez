/**
 * A Chrome-free interpreter for the subset of SVG + CSS animations that svjeez emits.
 *
 * It answers "where is this element, and how opaque, at CSS time t" by the rules of the specs (CSS Animations 1,
 * CSS Transforms 2, CSS Easing 1), not by the rules of the emitter: it knows nothing about lanes or channels. So a
 * disagreement with the scene model is a bug in lowering/emit (or in this file), never a tautology.
 *
 * Anything outside the subset throws Unsupported, so a generator that strays is noticed and nothing passes by accident.
 */

export type Matrix = readonly [a: number, b: number, c: number, d: number, e: number, f: number];
export type Point = readonly [x: number, y: number];

export interface El {
  readonly tag: string;
  readonly attrs: Readonly<Record<string, string>>;
  readonly children: Array<El>;
  readonly parent?: El;
  text: string;
}

export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export class Unsupported extends Error {}

const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];

export const times = (m: Matrix, n: Matrix): Matrix => [
  m[0] * n[0] + m[2] * n[1],
  m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3],
  m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4],
  m[1] * n[4] + m[3] * n[5] + m[5],
];

export const apply = (m: Matrix, [x, y]: Point): Point => [
  m[0] * x + m[2] * y + m[4],
  m[1] * x + m[3] * y + m[5],
];

export const corners = ({ x, y, width, height }: Rect): Array<Point> => [
  [x, y],
  [x + width, y],
  [x + width, y + height],
  [x, y + height],
];

const move = (x: number, y: number): Matrix => [1, 0, 0, 1, x, y];

const turn = (degrees: number): Matrix => {
  const angle = (degrees * Math.PI) / 180;

  return [Math.cos(angle), Math.sin(angle), -Math.sin(angle), Math.cos(angle), 0, 0];
};

const skewX = (degrees: number): Matrix => [1, 0, Math.tan((degrees * Math.PI) / 180), 1, 0, 0];

// ---------------------------------------------------------------- XML

const TOKEN =
  /<!\[CDATA\[([\s\S]*?)\]\]>|<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<\/([\w:-]+)\s*>|<([\w:-]+)((?:\s+[\w:.-]+="[^"]*")*)\s*(\/?)>|([^<]+)/g;

const parseXml = (source: string): El => {
  const top: El = { tag: "#document", attrs: {}, children: [], text: "" };
  let current = top;

  for (const match of source.matchAll(TOKEN)) {
    const [, cdata, close, open, attrText, selfClosing, text] = match;

    if (cdata !== undefined || text !== undefined) {
      current.text += cdata ?? text;
    } else if (close !== undefined) {
      if (current.tag !== close || !current.parent) {
        throw new Error("Unbalanced </" + close + "> inside <" + current.tag + ">.");
      }
      current = current.parent;
    } else if (open !== undefined) {
      const attrs = Object.fromEntries(
        [...(attrText ?? "").matchAll(/([\w:.-]+)="([^"]*)"/g)].map((found) => [
          found[1] ?? "",
          found[2] ?? "",
        ]),
      );
      const el: El = { tag: open, attrs, children: [], parent: current, text: "" };

      current.children.push(el);

      if (!selfClosing) {
        current = el;
      }
    }
  }

  if (current !== top) {
    throw new Error("Unclosed <" + current.tag + ">.");
  }
  const [root] = top.children;

  if (!root || root.tag !== "svg") {
    throw new Error("Not an SVG document.");
  }

  return root;
};

const descendants = (el: El): Array<El> =>
  el.children.flatMap((child) => [child, ...descendants(child)]);

// ---------------------------------------------------------------- CSS

type Declarations = Record<string, string>;

interface Block {
  readonly head: string;
  readonly body: string;
}

const blocksOf = (css: string): Array<Block> => {
  const out: Array<Block> = [];
  let depth = 0;
  let start = 0;
  let open = 0;

  for (let i = 0; i < css.length; i++) {
    if (css[i] === "{") {
      if (depth === 0) {
        open = i;
      }
      depth++;
    } else if (css[i] === "}") {
      depth--;

      if (depth === 0) {
        out.push({ head: css.slice(start, open).trim(), body: css.slice(open + 1, i) });
        start = i + 1;
      }
    }
  }

  return out;
};

const declarationsOf = (body: string): Declarations =>
  Object.fromEntries(
    body
      .split(";")
      .map((entry) => entry.trim())
      .filter(Boolean)
      .map((entry) => {
        const colon = entry.indexOf(":");

        return [entry.slice(0, colon).trim(), entry.slice(colon + 1).trim()];
      }),
  );

/** Splits a comma list, leaving the commas inside cubic-bezier(...) alone. */
const listOf = (value: string | undefined): Array<string> =>
  value === undefined
    ? []
    : (value.match(/(?:[^,(]|\([^)]*\))+/g) ?? []).map((entry) => entry.trim());

export interface Keyframe {
  readonly offset: number;
  readonly declarations: Declarations;
}

interface Sheet {
  readonly rules: Array<{ readonly className: string; readonly declarations: Declarations }>;
  readonly keyframes: Map<string, Array<Keyframe>>;
}

const parseCss = (css: string): Sheet => {
  const sheet: Sheet = { rules: [], keyframes: new Map() };

  for (const { head, body } of blocksOf(css)) {
    if (head.startsWith("@keyframes")) {
      const name = head.slice("@keyframes".length).trim();

      sheet.keyframes.set(
        name,
        blocksOf(body).flatMap((frame) =>
          frame.head.split(",").map((selector) => {
            const stop = selector.trim();
            const offset = stop === "from" ? 0 : stop === "to" ? 1 : Number.parseFloat(stop) / 100;

            return { offset, declarations: declarationsOf(frame.body) };
          }),
        ),
      );
    } else if (!head.startsWith("@")) {
      // @media (reduced motion, color scheme) and @font-face do not change where things are while it plays.
      for (const selector of head.split(",")) {
        const match = /^\.([\w-]+)$/.exec(selector.trim());

        if (match?.[1] !== undefined) {
          sheet.rules.push({ className: match[1], declarations: declarationsOf(body) });
        }
      }
    }
  }

  return sheet;
};

// ---------------------------------------------------------------- easing

type Easing = (progress: number) => number;

const bezierAt = (a: number, b: number, u: number) =>
  3 * a * u * (1 - u) ** 2 + 3 * b * u * u * (1 - u) + u ** 3;

const bezier = (x1: number, y1: number, x2: number, y2: number): Easing => {
  return (x) => {
    let [lo, hi] = [0, 1];

    for (let i = 0; i < 60; i++) {
      const mid = (lo + hi) / 2;

      if (bezierAt(x1, x2, mid) < x) {
        lo = mid;
      } else {
        hi = mid;
      }
    }

    return bezierAt(y1, y2, (lo + hi) / 2);
  };
};

const NAMED = new Map<string, Easing>([
  ["linear", (x) => x],
  ["ease", bezier(0.25, 0.1, 0.25, 1)],
  ["ease-in", bezier(0.42, 0, 1, 1)],
  ["ease-out", bezier(0, 0, 0.58, 1)],
  ["ease-in-out", bezier(0.42, 0, 0.58, 1)],
  ["step-end", (x) => (x >= 1 ? 1 : 0)],
  ["step-start", () => 1],
]);

export const easingOf = (text: string): Easing => {
  const named = NAMED.get(text);

  if (named) {
    return named;
  }
  const curve = /^cubic-bezier\(([^)]*)\)$/.exec(text);

  if (curve?.[1] !== undefined) {
    const [x1 = 0, y1 = 0, x2 = 1, y2 = 1] = curve[1].split(",").map(Number);

    return bezier(x1, y1, x2, y2);
  }
  const steps = /^steps\((\d+)(?:,\s*(end|jump-end))?\)$/.exec(text);

  if (steps?.[1] !== undefined) {
    const count = Number(steps[1]);

    return (x) => (x >= 1 ? 1 : Math.floor(x * count + 1e-9) / count);
  }

  throw new Unsupported("timing function " + text);
};

// ---------------------------------------------------------------- values

type Value = ReadonlyArray<number> | string;

const numbers = (text: string): Array<number> =>
  (text.match(/-?(?:\d+\.?\d*|\.\d+)(?:e-?\d+)?/g) ?? []).map(Number);

const parseValue = (property: string, text: string): Value => {
  switch (property) {
    case "opacity":
    case "stroke-dashoffset":
    case "fill-opacity":
    case "stroke-width":
      return [Number.parseFloat(text)];
    case "translate": {
      const [x = 0, y = 0] = text === "none" ? [] : numbers(text);

      return [x, y];
    }
    case "rotate":
      return text === "none" ? [0] : [Number.parseFloat(text)];
    case "scale": {
      const [x = 1, y = x] = text === "none" ? [] : numbers(text);

      return [x, y];
    }
    default:
      return text;
  }
};

const REST = new Map([
  ["opacity", "1"],
  ["translate", "none"],
  ["rotate", "none"],
  ["scale", "none"],
  ["visibility", ""],
]);

const blend = (property: string, from: Value, to: Value, amount: number): Value => {
  if (typeof from !== "string" && typeof to !== "string") {
    return from.map((value, index) => value + ((to[index] ?? value) - value) * amount);
  }

  if (property === "visibility") {
    // CSS: between visible and hidden it is visible for the whole interval, ends excluded.
    return amount <= 0
      ? from
      : amount >= 1
        ? to
        : from === "visible" || to === "visible"
          ? "visible"
          : from;
  }

  if (property === "transform" && typeof from === "string" && typeof to === "string") {
    const [a, b] = [from, to].map((text) =>
      /^skewX\((.*)deg\)$/.exec(text === "" || text === "none" ? "skewX(0deg)" : text),
    );

    if (a && b) {
      return "skewX(" + (Number(a[1]) + (Number(b[1]) - Number(a[1])) * amount) + "deg)";
    }

    throw new Unsupported("animated transform " + from + " -> " + to);
  }

  return amount < 0.5 ? from : to;
};

const transformOf = (text: string): Matrix =>
  [...text.matchAll(/(\w+)\(([^)]*)\)/g)].reduce<Matrix>((matrix, [, name, args = ""]) => {
    const [a = 0, b, c, d, e, f] = numbers(args);

    switch (name) {
      case "translate":
        return times(matrix, move(a, b ?? 0));
      case "rotate":
        return times(
          matrix,
          [move(b ?? 0, c ?? 0), turn(a), move(-(b ?? 0), -(c ?? 0))].reduce(times),
        );
      case "scale":
        return times(matrix, [a, 0, 0, b ?? a, 0, 0]);
      case "skewX":
        return times(matrix, skewX(a));
      case "matrix":
        return times(matrix, [a, b ?? 0, c ?? 0, d ?? 1, e ?? 0, f ?? 0]);
      default:
        throw new Unsupported("transform function " + String(name));
    }
  }, IDENTITY);

// ---------------------------------------------------------------- the interpreter

const SMIL = new Set(["animate", "set", "animateTransform", "animateMotion"]);
const SHAPES = new Set(["rect", "circle", "ellipse", "line", "polygon", "polyline", "path", "use"]);

interface Animation {
  readonly name: string;
  readonly duration: number;
  readonly iterations: number;
  readonly easing: string;
}

export interface Interpreted {
  readonly root: El;
  readonly keyframes: ReadonlyMap<string, ReadonlyArray<Keyframe>>;
  /** Every element, in document order. */
  readonly elements: ReadonlyArray<El>;
  /** The computed value of an animatable property at CSS time t, in seconds. */
  valueAt(el: El, property: string, t: number): Value;
  /** The element's own coordinates to the viewBox's, at CSS time t. */
  matrixAt(el: El, t: number): Matrix;
  /** How much of it shows at CSS time t: the product of the opacities above it, or 0 while it is hidden. */
  alphaAt(el: El, t: number): number;
  /** Its geometry's box in its own coordinates. */
  boxOf(el: El, t: number): Rect;
  /** The one drawing element at or under el. */
  leafOf(el: El): El;
}

const number = (value: Value, index: number): number => {
  const entry = typeof value === "string" ? undefined : value[index];

  if (entry === undefined || !Number.isFinite(entry)) {
    throw new Error("Not a number: " + JSON.stringify(value));
  }

  return entry;
};

export const interpret = (svg: string): Interpreted => {
  const root = parseXml(svg);
  const elements = [root, ...descendants(root)];
  const sheet = parseCss(
    elements.flatMap((el) => (el.tag === "style" ? [el.text] : [])).join("\n"),
  );
  const byId = new Map(
    elements.flatMap((el) => (el.attrs.id === undefined ? [] : [[el.attrs.id, el] as const])),
  );
  const styles = new Map<El, Declarations>();

  const styleOf = (el: El) => {
    const known = styles.get(el);

    if (known) {
      return known;
    }
    const classes = new Set((el.attrs.class ?? "").split(/\s+/));
    const style: Declarations = {};

    for (const name of ["opacity", "visibility", "transform", "display"]) {
      if (el.attrs[name] !== undefined) {
        style[name] = el.attrs[name];
      }
    }

    for (const rule of sheet.rules) {
      if (classes.has(rule.className)) {
        Object.assign(style, rule.declarations);
      }
    }
    Object.assign(style, declarationsOf(el.attrs.style ?? ""));
    styles.set(el, style);

    return style;
  };

  const animationsOf = (el: El): Array<Animation> => {
    const style = styleOf(el);
    const names = listOf(style["animation-name"]);

    if (names.length === 0) {
      return [];
    }

    if (
      style["animation-fill-mode"] !== "both" ||
      !/^(var\(--t0,0s\)|0s)$/.test(style["animation-delay"] ?? "0s")
    ) {
      throw new Unsupported(
        "fill " + style["animation-fill-mode"] + ", delay " + style["animation-delay"],
      );
    }
    const pick = (property: string, index: number): string => {
      const list = listOf(style[property]);
      const value = list[index % list.length];

      if (value === undefined) {
        throw new Unsupported("an animation without " + property);
      }

      return value;
    };

    return names.map((name, index) => {
      const count = pick("animation-iteration-count", index);

      return {
        name,
        duration: Number.parseFloat(pick("animation-duration", index)),
        iterations: count === "infinite" ? Infinity : Number(count),
        easing: pick("animation-timing-function", index),
      };
    });
  };

  const animatedAt = (
    animation: Animation,
    property: string,
    underlying: Value,
    t: number,
  ): Value | undefined => {
    const frames = sheet.keyframes.get(animation.name);

    if (!frames) {
      throw new Error("No @keyframes " + animation.name + ".");
    }
    const stops = new Map<number, { readonly value: Value; readonly easing: string }>();

    for (const frame of frames) {
      const text = frame.declarations[property];

      if (text !== undefined) {
        stops.set(frame.offset, {
          value: parseValue(property, text),
          easing: frame.declarations["animation-timing-function"] ?? animation.easing,
        });
      }
    }

    if (stops.size === 0) {
      return undefined;
    }

    for (const edge of [0, 1]) {
      if (!stops.has(edge)) {
        stops.set(edge, { value: underlying, easing: animation.easing });
      }
    }
    const ordered = [...stops].sort(([a], [b]) => a - b);
    const ended = t >= animation.duration * animation.iterations;
    const progress = t <= 0 ? 0 : ended ? 1 : (t % animation.duration) / animation.duration;
    const index = Math.min(
      ordered.findLastIndex(([offset]) => offset <= progress),
      ordered.length - 2,
    );
    const [from, to] = [ordered[index], ordered[index + 1]];

    if (!from || !to) {
      throw new Error("@keyframes " + animation.name + " has no interval at " + progress + ".");
    }
    const local = (progress - from[0]) / (to[0] - from[0]);

    return blend(property, from[1].value, to[1].value, easingOf(from[1].easing)(local));
  };

  const valueAt = (el: El, property: string, t: number): Value => {
    const rest = parseValue(property, styleOf(el)[property] ?? REST.get(property) ?? "");

    // Of the animations that set a property, the last one named wins.
    return animationsOf(el).reduce(
      (value, animation) => animatedAt(animation, property, rest, t) ?? value,
      rest,
    );
  };

  /**
   * SMIL, as far as svjeez's cull toggle goes: a discrete <animateTransform type="scale"> replaces the transform
   * attribute with scale(v), where v is the value whose keyTime was last passed. Undefined without one.
   */
  const smilScaleAt = (el: El, t: number): number | undefined => {
    const toggle = el.children.find((child) => child.tag === "animateTransform");

    if (!toggle) {
      return undefined;
    }
    const {
      type,
      calcMode,
      values = "",
      keyTimes = "",
      dur = "",
      repeatCount,
      fill,
      begin,
    } = toggle.attrs;

    if (
      type !== "scale" ||
      calcMode !== "discrete" ||
      begin !== undefined ||
      styleOf(el).transform !== undefined
    ) {
      throw new Unsupported(
        "<animateTransform type=" + type + " calcMode=" + calcMode + " begin=" + begin + ">",
      );
    }
    const length = Number.parseFloat(dur);
    const ended = repeatCount !== "indefinite" && t >= length;

    if (ended && fill !== "freeze") {
      return undefined;
    }
    const progress = t <= 0 ? 0 : ended ? 1 : (t % length) / length;
    const index = keyTimes
      .split(";")
      .map(Number)
      .findLastIndex((time) => time <= progress);

    return Number(values.split(";")[index]);
  };

  const refuseSmil = (el: El): void => {
    const smil = el.children.find(
      (child) => SMIL.has(child.tag) && child.tag !== "animateTransform",
    );

    if (smil) {
      throw new Unsupported(
        "<" + smil.tag + " attributeName=" + smil.attrs.attributeName + "> on <" + el.tag + ">",
      );
    }
  };

  const geometryOf = (el: El): Rect => {
    refuseSmil(el);
    const n = (name: string): number => Number.parseFloat(el.attrs[name] ?? "0");

    switch (el.tag) {
      case "rect":
        return { x: n("x"), y: n("y"), width: n("width"), height: n("height") };
      case "circle":
        return { x: n("cx") - n("r"), y: n("cy") - n("r"), width: 2 * n("r"), height: 2 * n("r") };
      case "ellipse":
        return {
          x: n("cx") - n("rx"),
          y: n("cy") - n("ry"),
          width: 2 * n("rx"),
          height: 2 * n("ry"),
        };
      case "use": {
        const target = byId.get((el.attrs.href ?? "").slice(1));

        if (!target) {
          throw new Error("<use> of nothing: " + el.attrs.href);
        }
        const box = geometryOf(target);

        return { ...box, x: box.x + n("x"), y: box.y + n("y") };
      }
      default:
        throw new Unsupported("the box of <" + el.tag + ">");
    }
  };

  const boxOf = (el: El, t: number): Rect => {
    if (el.tag !== "g") {
      return geometryOf(el);
    }
    const points = el.children
      .filter((child) => child.tag === "g" || SHAPES.has(child.tag))
      .flatMap((child) =>
        corners(boxOf(child, t)).map((point) => apply(ownMatrix(child, t), point)),
      );
    const xs = points.map(([x]) => x);
    const ys = points.map(([, y]) => y);

    return {
      x: Math.min(...xs),
      y: Math.min(...ys),
      width: Math.max(...xs) - Math.min(...xs),
      height: Math.max(...ys) - Math.min(...ys),
    };
  };

  const originOf = (el: El, t: number): Point => {
    const style = styleOf(el);
    const text = style["transform-origin"];

    if (style["transform-box"] === "fill-box") {
      const box = boxOf(el, t);

      if (text === "center") {
        return [box.x + box.width / 2, box.y + box.height / 2];
      }
      const [x, y] = numbers(text ?? "");

      if (x === undefined || y === undefined || /%|[a-z]{3}/.test(text ?? "")) {
        throw new Unsupported("fill-box with transform-origin " + text);
      }

      return [box.x + x, box.y + y];
    }

    if (text === undefined) {
      return [0, 0];
    }
    const [x, y] = numbers(text);

    if (x === undefined || y === undefined || /%|center|left|right|top|bottom/.test(text)) {
      throw new Unsupported("transform-origin " + text);
    }

    return [x, y];
  };

  /** CSS Transforms 2: translate, then rotate, then scale, then transform, all about transform-origin. */
  const ownMatrix = (el: El, t: number): Matrix => {
    refuseSmil(el);
    const [translate, rotate, scale] = ["translate", "rotate", "scale"].map((name) =>
      valueAt(el, name, t),
    );
    const toggled = smilScaleAt(el, t);
    // A culled element draws nothing (alphaAt says so); it is measured as if it were not culled.
    const transform =
      toggled === undefined || toggled === 0
        ? valueAt(el, "transform", t)
        : "scale(" + toggled + ")";

    if (
      translate === undefined ||
      rotate === undefined ||
      scale === undefined ||
      typeof transform !== "string"
    ) {
      throw new Error("Missing transform value.");
    }
    const pivots =
      number(rotate, 0) !== 0 ||
      number(scale, 0) !== 1 ||
      number(scale, 1) !== 1 ||
      /rotate|scale|skew|matrix/.test(transform);
    const [ox, oy] = pivots ? originOf(el, t) : [0, 0];

    return [
      move(ox, oy),
      move(number(translate, 0), number(translate, 1)),
      turn(number(rotate, 0)),
      [number(scale, 0), 0, 0, number(scale, 1), 0, 0] as const,
      transformOf(transform),
      move(-ox, -oy),
    ].reduce(times);
  };

  const chainOf = (el: El): Array<El> =>
    el.parent && el.parent.tag !== "#document" ? [...chainOf(el.parent), el] : [el];

  return {
    root,
    keyframes: sheet.keyframes,
    elements,
    valueAt,
    boxOf,
    matrixAt: (el, t) =>
      chainOf(el)
        .slice(1)
        .reduce((matrix, each) => times(matrix, ownMatrix(each, t)), IDENTITY),
    alphaAt: (el, t) => {
      const chain = chainOf(el);
      const visibility = chain
        .map((each) => valueAt(each, "visibility", t))
        .findLast((value) => value !== "");

      if (
        visibility === "hidden" ||
        chain.some((each) => styleOf(each).display === "none" || smilScaleAt(each, t) === 0)
      ) {
        return 0;
      }

      return chain.reduce((alpha, each) => alpha * number(valueAt(each, "opacity", t), 0), 1);
    },
    leafOf: (el) => {
      const leaves = SHAPES.has(el.tag)
        ? [el]
        : descendants(el).filter((each) => SHAPES.has(each.tag));
      const [leaf] = leaves;

      if (!leaf || leaves.length !== 1) {
        throw new Unsupported(leaves.length + " drawing elements under one shape");
      }

      return leaf;
    },
  };
};
