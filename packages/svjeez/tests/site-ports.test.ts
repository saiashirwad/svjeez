/** Faults that porting the website's old scenes to this API turned up, each cut down to the least that shows it. */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import {
  alpha,
  circle,
  ease,
  enter,
  exit,
  font,
  group,
  mix,
  morph,
  picture,
  rect,
  run,
  scene,
  shape,
  span,
  text,
  tokens,
  track,
  wiggle,
} from "svjeez";
import type { Paint, SceneElement, TextProps, Vec } from "svjeez";
import { check, emitSvg } from "svjeez/render";
import type { Model } from "svjeez/render";
import { checkPixels, openScene } from "svjeez/frames";
import { startTrace, stopTrace } from "../src/svg/traced";
import { fontFixture } from "../../../fixtures/fonts";

const theme = tokens({ light: { ink: "#000000" }, dark: { ink: "#FFFFFF" } });
const display = await font.load(fontFixture("ArchivoBlack-Regular"));

const made = (build: () => SceneElement, duration = 2) =>
  scene({ size: [200, 100], duration, title: "Port", theme }, build);

const textIn = (props: TextProps, words: Parameters<typeof text>[1] = "README.md") =>
  /<text[^>]*>.*?<\/text>/s.exec(emitSvg(made(() => text({ size: 10, ...props }, words))))?.[0] ??
  "";

const codes = (build: () => SceneElement) =>
  check(made(build)).problems.map((problem) => problem.code);

const outlined = (paint: "#0A6CFF" | "#FDFDFD") =>
  check(
    made(() =>
      group([
        shape({ geometry: rect(200, 100), fill: "#FFFFFF" }),
        text(
          {
            font: display,
            size: 40,
            at: [20, 60],
            stroke: { paint, width: 1.5 },
            draw: track(0).to(1, span(0, 1)),
          },
          "A",
        ),
      ]),
    ),
  ).problems.map((problem) => problem.code);

const still = (x: number, motion: ReturnType<typeof enter>) =>
  group([
    shape({ key: "still", geometry: circle(4), fill: theme.ink, motion }),
    shape({ key: "moves", geometry: circle(4), fill: theme.ink, at: [x, 40] }),
  ]);

const seen = async (build: () => SceneElement, duration?: number) =>
  (await checkPixels(emitSvg(made(build, duration)), { scheme: "light" })).problems.map(
    (problem) => problem.code,
  );

const drawn = (fill: boolean) => () =>
  group({ motion: exit(span(3, 1), { curve: ease.in }) }, [
    shape({
      geometry: circle(30),
      at: [100, 50],
      stroke: { paint: "#0A6CFF", width: 4, cap: "butt" },
      draw: track(0).to(1, span(0.5, 1)),
      ...(fill && { fill: "#0A6CFF" as const, fillOpacity: track(0).to(1, span(1.5, 0.5)) }),
    }),
  ]);

const spinning = (scheme: "light" | "dark") =>
  group({ scheme }, [
    shape({
      geometry: rect(20, 20),
      at: [90, 40],
      fill: theme.ink,
      rotate: track(0).to(360, span(0, 2), { curve: ease.linear }),
    }),
  ]);

describe("text in the viewer's own font is laid out around the point it was placed by", () => {
  test("a center or right anchor is the viewer's to center or end the line on", () => {
    expect(textIn({ at: [80, 20], anchor: "baseline", fill: theme.ink })).toMatch(
      /x="80".*text-anchor="middle"/,
    );
    expect(textIn({ at: [80, 20], anchor: "right", fill: theme.ink })).toMatch(
      /x="80".*text-anchor="end"/,
    );
    expect(textIn({ at: [80, 20], fill: theme.ink })).not.toContain("text-anchor");
  });

  test("a wrapped text's lines are held by their align, in the width it was given", () => {
    const out = textIn({
      at: [10, 20],
      width: 60,
      align: "center",
      anchor: "top-left",
      fill: theme.ink,
    });

    expect(out).toMatch(/x="40".*text-anchor="middle"/);
  });

  test("a run follows the one before it, so no guess leaves a gap between them", () => {
    const out = textIn({ at: [80, 20], anchor: "baseline", fill: theme.ink }, [
      "one ",
      run({ weight: 600 }, "two"),
    ]);

    expect(out.match(/ x="/g)).toHaveLength(1);
  });

  test("a font svjeez can measure is placed by its real width", () => {
    const out = textIn({ font: display, at: [80, 20], anchor: "baseline", fill: theme.ink });

    expect(out).not.toContain("text-anchor");
  });
});

const baselineX = (stroked: boolean) =>
  /translate\(([\d.]+) /.exec(
    emitSvg(
      made(() =>
        text(
          {
            font: display,
            size: 60,
            at: [36, 80],
            stroke: { paint: "#0A6CFF", width: stroked ? 10 : 0.001 },
            draw: track(0).to(1, span(0, 1)),
          },
          "A",
        ),
      ),
    ),
  )?.[1];

test("a stroke does not move a text placed by its baseline", () => {
  expect(Number(baselineX(true))).toBeCloseTo(36, 1);
  expect(Number(baselineX(false))).toBeCloseTo(36, 1);
});

test("a font whose script has no default language embeds", () => {
  const bytes = new Uint8Array(readFileSync(fontFixture("JetBrainsMono")));
  const view = new DataView(bytes.buffer);
  const tables = Array.from({ length: view.getUint16(4) }, (_, i) => 12 + i * 16);
  const tag = (at: number) => String.fromCharCode(...bytes.subarray(at, at + 4));
  const gsub = view.getUint32((tables.find((at) => tag(at) === "GSUB") ?? 0) + 8);
  const scripts = gsub + view.getUint16(gsub + 4);

  for (let i = 0; i < view.getUint16(scripts); i++) {
    view.setUint16(scripts + view.getUint16(scripts + 2 + i * 6 + 4), 0);
  }

  const cut = font(bytes, { family: "No Default" });

  expect(textIn({ font: cut, fill: theme.ink }, "a -> b")).toContain("a -&gt; b");
});

const scaled = (scale: number | readonly [number, number]) =>
  emitSvg(
    made(() =>
      shape({ geometry: circle(9), fill: theme.ink, motion: wiggle({ scale }, { seed: 1 }) }),
    ),
  ).match(/scale:[^;}]*/g) ?? [];

test("wiggle() with one number for its scale keeps the node's shape", () => {
  expect(scaled(0.3).every((value) => !value.includes(" "))).toBe(true);
  expect(scaled([0.3, 0.3]).some((value) => value.includes(" "))).toBe(true);
});

const curveFrom = (from: Paint) =>
  /\.m1\{[^}]*\}/.exec(
    emitSvg(
      made(() =>
        shape({ geometry: circle(9), fill: track<Paint>(from).to("#0A6CFF", span(0, 2)) }),
      ),
    ),
  )?.[0];

test("a hex color eases as a token does", () => {
  expect(curveFrom("#000000")).toBe(curveFrom(theme.ink));
  expect(curveFrom("#000000")).not.toContain("linear");
});

test("a mixed token is named by its whole percent", () => {
  expect(alpha(theme.ink, 0.8).name).toBe("ink-20-c00000000");
  expect(mix(theme.ink, "#FFFFFF", 0.14)).toMatchObject({ name: "ink-14-cFFFFFF" });
});

test("a photo drawn at several sizes is embedded once", () => {
  // A 2 by 1 PNG, with room after its end: only a file worth sharing is shared.
  const file = new Uint8Array(4000);
  file.set(
    Uint8Array.from(
      atob(
        "iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAIAAAB7QOjdAAAAEElEQVR4nGP4z8DAAMQMDAAN/gH/hx3uLQAAAABJRU5ErkJggg==",
      ),
      (char) => char.charCodeAt(0),
    ),
  );
  const photo = picture.from(file);
  const box = { src: photo, width: 40, height: 40 } as const;
  const out = emitSvg(
    made(() =>
      group([
        picture({ ...box, fit: "cover" }),
        picture({ ...box, at: [50, 0], fit: "contain" }),
        picture({ ...box, at: [100, 0], fit: "fill" }),
        picture({ ...box, at: [150, 0], zoom: track(1).to(1.6, span(0, 2)) }),
      ]),
    ),
  );

  expect(out.match(/data:image\/png/g)).toHaveLength(1);
});

test("a photo that pans at one zoom scales from its corner, as its place is worked out", () => {
  const src = { ...picture.from("<svg viewBox='0 0 200 100'/>"), width: 200, height: 100 };
  const view = made(() =>
    picture({
      src,
      width: 100,
      height: 100,
      zoom: track(1.5).to(1.5, span(0, 1)),
      focus: track<Vec>([0, 0]).to([1, 1], span(0, 1)),
    }),
  );
  const origins: Array<Vec> = [];
  const visit = (node: Model.SceneNode): void => {
    if (node.key.endsWith("/zoom")) {
      origins.push(node.origin);
    }

    if (node.kind === "group") {
      node.children.forEach(visit);
    }
  };
  visit(view.root);

  expect(origins).toEqual([[0, 0]]);
});

describe("check()", () => {
  test("judges an outlined text by its outline", () => {
    expect(outlined("#0A6CFF")).not.toContain("low-contrast");
    expect(outlined("#FDFDFD")).toContain("low-contrast");
  });

  test("measures moving-box from the point a group was pinned by", () => {
    const grows = shape({
      geometry: rect(20, 20, { anchor: "center" }),
      fill: theme.ink,
      scale: track(1).to(2, span(0, 1)),
    });

    expect(codes(() => group({ at: [50, 50], anchor: "center" }, grows))).not.toContain(
      "moving-box",
    );
    expect(codes(() => group({ at: [50, 50], anchor: "bottom-right" }, grows))).toContain(
      "moving-box",
    );
  });

  test("takes two enter() calls on different lines for the same motion, as emitSvg() does", () => {
    startTrace({ within: import.meta.dir, sources: true });

    try {
      const first = enter(span(0, 0.5));
      const second = enter(span(0, 0.5));

      expect(() =>
        emitSvg(made(() => morph(still(20, first), still(80, second), span(1, 0.5)))),
      ).not.toThrow();
    } finally {
      stopTrace();
    }
  });
});

const browser = await openScene(
  emitSvg(made(() => shape({ geometry: circle(4), fill: "#000000" }))),
)
  .then(async (opened) => {
    await opened.close();

    return true;
  })
  .catch((error: unknown) => {
    if (process.env.CI) {
      throw error;
    }

    return false;
  });

describe.skipIf(!browser)("check --browser", () => {
  test("an outline still to be drawn, or a fill at no opacity, does not show", async () => {
    expect(await seen(drawn(false), 4)).not.toContain("loop-seam");
    expect(await seen(drawn(true), 4)).not.toContain("loop-seam");
  });

  test("a motion inside a group kept for the other scheme is not static", async () => {
    expect(await seen(() => group([spinning("light"), spinning("dark")]))).not.toContain("static");
  });
});
