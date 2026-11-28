import { LiteElement } from "mathjax-full/js/adaptors/lite/Element.js";
import { liteAdaptor } from "mathjax-full/js/adaptors/liteAdaptor.js";
import { RegisterHTMLHandler } from "mathjax-full/js/handlers/html.js";
import { TeX } from "mathjax-full/js/input/tex.js";
import { AllPackages } from "mathjax-full/js/input/tex/AllPackages.js";
import { mathjax } from "mathjax-full/js/mathjax.js";
import { SVG } from "mathjax-full/js/output/svg.js";
import { SceneError } from "svjeez/render";
import { apply, identity, multiply, parseTransform, scale, translate } from "./matrix.ts";
import type { Matrix } from "./matrix.ts";
import { boxRing, mapRing, parsePath, pointsOf, reversed } from "./path.ts";
import type { Ring } from "./path.ts";

export interface Mark {
  readonly char: string;
  readonly rings: ReadonlyArray<Ring>;
  readonly color?: string;
  readonly parts: ReadonlyArray<string>;
}

export interface Typeset {
  readonly box: readonly [x: number, y: number, width: number, height: number];
  readonly marks: ReadonlyArray<Mark>;
}

type Node = LiteElement;

const PACKAGES = AllPackages.filter((name) => name !== "noundefined" && name !== "noerrors");

const adaptor = liteAdaptor();

let document: ReturnType<typeof mathjax.document> | undefined;

const convert = (source: string, display: boolean): Node => {
  if (!document) {
    RegisterHTMLHandler(adaptor);
    document = mathjax.document("", {
      InputJax: new TeX({ packages: PACKAGES }),
      OutputJax: new SVG({ fontCache: "none" }),
    });
  }

  const converted: unknown = document.convert(source, { display });
  // MathJax's untyped conversion boundary must return its own Lite DOM element.
  // oxlint-disable-next-line @nkzw/no-instanceof
  if (!(converted instanceof LiteElement)) {
    throw new SceneError("MathJax returned a non-element outline.");
  }
  return converted;
};

const attribute = (node: Node, name: string): string | undefined => {
  const value: unknown = adaptor.getAttribute(node, name);
  if (value === undefined) {
    return undefined;
  }
  if (typeof value !== "string") {
    throw new SceneError(`MathJax returned a non-string ${name} attribute.`);
  }
  return value;
};

const num = (node: Node, name: string): number => Number(attribute(node, name) ?? 0);

const placed = (rings: ReadonlyArray<Ring>, m: Matrix): Array<Ring> =>
  rings.map((ring) => mapRing(ring, ([x, y]) => apply(m, x, y)));

const isBox = (ring: Ring): boolean => {
  if (ring.segments.length !== 4) {
    return false;
  }
  let from = ring.start;
  for (const { to, via } of ring.segments) {
    if (via || (to[0] !== from[0] && to[1] !== from[1])) {
      return false;
    }
    from = to;
  }
  return true;
};

type ClipRect = readonly [x0: number, y0: number, x1: number, y1: number];

const clipped = (
  rings: ReadonlyArray<Ring>,
  [x0, y0, x1, y1]: ClipRect,
  quoted: string,
): Array<Ring> =>
  rings.map((ring) => {
    const points = pointsOf(ring);

    const inside = points.every(
      ([x, y]) => x >= x0 - 1e-6 && x <= x1 + 1e-6 && y >= y0 - 1e-6 && y <= y1 + 1e-6,
    );

    if (inside) {
      return ring;
    }

    if (!isBox(ring)) {
      throw new SceneError(
        `tex() can't draw ${quoted}: a stretched symbol in it is built from pieces it can't cut.`,
        "Write it without that stretchy command, or with a fixed-size symbol.",
      );
    }
    const xs = points.map(([x]) => Math.min(Math.max(x, x0), x1));
    const ys = points.map(([, y]) => Math.min(Math.max(y, y0), y1));
    const [left, top] = [Math.min(...xs), Math.min(...ys)];

    return boxRing(left, top, Math.max(...xs) - left, Math.max(...ys) - top);
  });

const lineRing = (node: Node): Ring => {
  const width = num(node, "stroke-width");
  const [x1, y1, x2, y2] = [num(node, "x1"), num(node, "y1"), num(node, "x2"), num(node, "y2")];
  const length = Math.hypot(x2 - x1, y2 - y1) || 1;
  const [nx, ny] = [((y2 - y1) / length) * (width / 2), ((x1 - x2) / length) * (width / 2)];

  return {
    start: [x1 + nx, y1 + ny],
    segments: [
      { to: [x2 + nx, y2 + ny] },
      { to: [x2 - nx, y2 - ny] },
      { to: [x1 - nx, y1 - ny] },
      { to: [x1 + nx, y1 + ny] },
    ],
  };
};

const rectRings = (node: Node): Array<Ring> => {
  const [x, y, w, h] = [num(node, "x"), num(node, "y"), num(node, "width"), num(node, "height")];

  if (attribute(node, "fill") !== "none") {
    return [boxRing(x, y, w, h)];
  }
  const half = num(node, "stroke-width") / 2;

  return [
    boxRing(x - half, y - half, w + half * 2, h + half * 2),
    reversed(boxRing(x + half, y + half, w - half * 2, h - half * 2)),
  ];
};

interface Inherited {
  readonly matrix: Matrix;
  readonly color?: string;
  readonly parts: ReadonlyArray<string>;
  readonly clip?: { readonly matrix: Matrix; readonly rect: ClipRect };
}

export function typeset(source: string, display: boolean): Typeset {
  const quoted = JSON.stringify(source);
  let container: Node;

  try {
    container = convert(source, display);
  } catch (error) {
    throw new SceneError(
      `tex() can't read ${quoted}: ${error instanceof Error ? error.message : String(error)}`,
    );
  }

  const svg = adaptor
    .childNodes(container)
    .find(
      (node): node is LiteElement & { kind: "svg" } => "children" in node && node.kind === "svg",
    );

  const view = (svg ? (attribute(svg, "viewBox") ?? "") : "").split(/\s+/).map(Number);
  const [x, y, width, height] = view;

  if (
    !svg ||
    view.length !== 4 ||
    view.some(Number.isNaN) ||
    x === undefined ||
    y === undefined ||
    width === undefined ||
    height === undefined
  ) {
    throw new SceneError(
      `tex() can't place ${quoted}: it has no size of its own.`,
      String.raw`Leave out \tag and full-width environments.`,
    );
  }
  const marks: Array<Mark> = [];

  const walk = (parent: Node, inherited: Inherited) => {
    for (const node of adaptor.childNodes(parent)) {
      if (!("children" in node) || node.kind === "title") {
        continue;
      }
      const kind = node.kind;
      const error = attribute(node, "data-mjx-error");

      if (error !== undefined) {
        throw new SceneError(`tex() can't read ${quoted}: ${error}`);
      }
      const color = attribute(node, "fill");
      const id = attribute(node, "id");

      const here: Inherited = {
        ...inherited,
        matrix: multiply(inherited.matrix, parseTransform(attribute(node, "transform"), quoted)),
        ...(color && color !== "none" && color !== "currentColor" && { color }),
        parts: id ? [...inherited.parts, id] : inherited.parts,
      };

      const mark = (char: string, rings: ReadonlyArray<Ring>) => {
        const inner = placed(rings, here.matrix);

        marks.push({
          char,
          rings: here.clip
            ? placed(clipped(inner, here.clip.rect, quoted), here.clip.matrix)
            : inner,
          ...(here.color !== undefined && { color: here.color }),
          parts: here.parts,
        });
      };

      if (kind === "g" || kind === "a") {
        walk(node, here);
      } else if (kind === "svg") {
        const [vx, vy, vw, vh] = (attribute(node, "viewBox") ?? "").split(/\s+/).map(Number);

        if (vx === undefined || vy === undefined || vw === undefined || vh === undefined) {
          throw new SceneError(`tex() can't place ${quoted}: a nested symbol has no viewBox.`);
        }
        const [w, h] = [num(node, "width"), num(node, "height")];

        const fit = multiply(
          multiply(here.matrix, translate(num(node, "x"), num(node, "y"))),
          multiply(scale(w / vw, h / vh), translate(-vx, -vy)),
        );

        walk(node, {
          ...here,
          matrix: identity,
          clip: { matrix: fit, rect: [vx, vy, vx + vw, vy + vh] },
        });
      } else if (kind === "text") {
        const drawn = adaptor.textContent(node).trim();

        if (drawn) {
          throw new SceneError(
            `tex() can't draw ${JSON.stringify(drawn)} in ${quoted}: the TeX font has no glyph for it.`,
            "Write it with a TeX command, or leave it out.",
          );
        }
      } else if (kind === "path") {
        const d = attribute(node, "d");

        if (!d) {
          continue;
        }
        const code = Number.parseInt(attribute(node, "data-c") ?? "", 16);
        const char = Number.isNaN(code) ? "path" : String.fromCodePoint(code).normalize("NFKC");

        mark(char, parsePath(d, quoted));
      } else if (kind === "rect") {
        if (attribute(node, "data-hitbox") !== undefined) {
          continue;
        }
        mark("rule", rectRings(node));
      } else if (kind === "line") {
        mark("rule", [lineRing(node)]);
      } else {
        throw new SceneError(
          `tex() can't draw ${quoted}: it holds a shape (${kind}) it has no outline for.`,
          "Write it without that command.",
        );
      }
    }
  };

  walk(svg, { matrix: identity, parts: [] });

  return { box: [x, y, width, height], marks };
}
