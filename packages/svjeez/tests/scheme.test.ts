import { describe, expect, test } from "bun:test";
import { renderFrames } from "svjeez/frames";
import { restyle } from "svjeez/page";
import {
  enter,
  exit,
  font,
  group,
  morph,
  path,
  rect,
  scene,
  shape,
  span,
  stack,
  text,
  tokens,
  track,
} from "svjeez";
import type { SceneElement, ShapeProps, Vec } from "svjeez";
import { boxesOf, check, emitSvg } from "svjeez/render";
import type { Code, Model, Problem } from "svjeez/render";
import { fontFixture } from "../../../fixtures/fonts";

const mono = await font.load(fontFixture("SpaceMono-Regular"));

const made = (build: () => SceneElement, duration = 4): Model.Scene =>
  scene({ size: [200, 100], duration, title: "Scheme" }, build);

const only = (model: Model.Scene, code: Code): Array<Problem> =>
  check(model).problems.filter((found) => found.code === code);

const HIDE_IN_LIGHT = "@media (prefers-color-scheme:light){.sd{display:none!important}}";
const HIDE_IN_DARK = "@media (prefers-color-scheme:dark){.sl{display:none!important}}";

const stackAHiddenNodeStillTakesItsSpaceInA = (scheme?: "light" | "dark") =>
  boxesOf(
    made(() =>
      stack({ direction: "row", gap: 4 }, [
        shape({ key: "a", geometry: rect(10, 10), fill: "#FF0000", scheme }),
        shape({ key: "b", geometry: rect(10, 10), fill: "#FF0000" }),
      ]),
    ),
  );

describe("scheme", () => {
  test("a node shows in one scheme through a class and one rule per scheme", () => {
    const out = emitSvg(
      made(() =>
        group([
          shape({ geometry: rect(10, 10), fill: "#FF0000", scheme: "light" }),
          shape({
            geometry: rect(10, 10),
            at: [20, 0],
            fill: "#00FF00",
            scheme: "light",
          }),
          group({ scheme: "dark" }, [
            shape({ geometry: rect(10, 10), fill: "#0000FF" }),
            shape({ geometry: rect(10, 10), at: [20, 0], fill: "#0000FF" }),
          ]),
          text(
            {
              font: mono,
              size: 12,
              fill: "#000000",
              at: [0, 40],
              anchor: "top-left",
              scheme: "dark",
            },
            "night",
          ),
        ]),
      ),
    );

    expect(out.match(/class="sl"/g)).toHaveLength(2);
    expect(out.match(/class="sd"/g)).toHaveLength(2);
    expect(out.split(HIDE_IN_DARK)).toHaveLength(2);
    expect(out.split(HIDE_IN_LIGHT)).toHaveLength(2);
  });

  test("no scheme, no rule; a prefix prefixes the class", () => {
    const plain = emitSvg(made(() => shape({ geometry: rect(10, 10), fill: "#FF0000" })));

    expect(plain).not.toContain("display:none!important");

    const prefixed = emitSvg(
      made(() => shape({ geometry: rect(10, 10), fill: "#FF0000", scheme: "dark" })),
      { prefix: "p" },
    );

    expect(prefixed).toContain('class="psd"');
    expect(prefixed).toContain(".psd{display:none!important}");
  });

  test("a moving node keeps its own animation class beside the scheme's", () => {
    const out = emitSvg(
      made(() =>
        shape({
          geometry: rect(10, 10),
          fill: "#FF0000",
          scheme: "dark",
          motion: enter(span(0, 1), { from: { opacity: 0 } }),
        }),
      ),
    );

    expect(out).toMatch(/class="[^"]*\bsd\b[^"]*"/);
    expect(out).toMatch(/class="[^"]*\ba\b[^"]*"/);
  });

  test("a hidden node still takes its space in a stack", () => {
    expect(stackAHiddenNodeStillTakesItsSpaceInA("dark")["0/b"]).toEqual(
      stackAHiddenNodeStillTakesItsSpaceInA()["0/b"],
    );
  });

  test("a copied drawing keeps its scheme on the copy", () => {
    const leaf = path.parse(
      "M0 0C10 20 30 20 40 0C50 -20 70 -20 80 0C90 20 110 20 120 0C130 -20 150 -20 160 0",
    );

    const Leaves = (props: { at: Vec; scheme?: "light" | "dark" }) =>
      group({ at: props.at, scheme: props.scheme }, [
        shape({ geometry: leaf, fill: "#000000" }),
        shape({ geometry: leaf, at: [0, 5], anchor: "top-left", fill: "#FF0000" }),
        shape({ geometry: leaf, at: [0, 10], anchor: "top-left", fill: "#00FF00" }),
      ]);

    const out = emitSvg(
      made(() =>
        group([
          Leaves({ at: [0, 20] }),
          Leaves({ at: [0, 50] }),
          Leaves({ at: [0, 80], scheme: "dark" }),
        ]),
      ),
    );

    expect(out).toContain("<use");
    expect(out).toMatch(/<use[^>]*class="sd"/);
  });

  test("a morph keeps a scheme every state agrees on, and refuses one that changes", () => {
    const kept = made(() =>
      morph(
        shape({ key: "a", geometry: rect(10, 10), fill: "#FF0000", scheme: "dark" }),
        shape({ key: "a", geometry: rect(20, 10), fill: "#FF0000", scheme: "dark" }),
        span(0, 1),
      ),
    );

    expect(emitSvg(kept)).toMatch(/class="sd\b/);

    expect(() =>
      made(() =>
        morph(
          shape({ key: "a", geometry: rect(10, 10), fill: "#FF0000", scheme: "dark" }),
          shape({ key: "a", geometry: rect(20, 10), fill: "#FF0000", scheme: "light" }),
          span(0, 1),
        ),
      ),
    ).toThrow("its scheme differs between states");
  });

  test("a scheme other than light or dark throws", () => {
    expect(() =>
      made(() =>
        // SAFETY: a wrong value on purpose, as plain JavaScript could pass one.
        // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- Exercise the runtime rejection of deliberately invalid untyped input.
        shape({ geometry: rect(10, 10), fill: "#FF0000", scheme: "dusk" as "dark" }),
      ),
    ).toThrow('a scheme is "light" or "dark"');
  });

  test("restyle() leaves the rules be, and pinning the query pins them", () => {
    const theme = tokens({ light: { ink: "#000000" }, dark: { ink: "#FFFFFF" } });

    const out = emitSvg(
      scene({ size: [20, 20], duration: 1, title: "Scheme", theme }, () =>
        shape({ geometry: rect(10, 10), fill: theme.ink, scheme: "light" }),
      ),
    );

    expect(restyle(out, { theme })).toContain(HIDE_IN_DARK);

    const pinned = out.replaceAll(
      /\(\s*prefers-color-scheme\s*:\s*(light|dark)\s*\)/g,
      (_, query) => (query === "light" ? "(min-width: 0)" : "(max-width: -1px)"),
    );

    expect(pinned).toContain("@media (max-width: -1px){.sl{display:none!important}}");
  });
});

const LineCheckAndScheme = ({ words, scheme }: { words: string; scheme?: "light" | "dark" }) =>
  text({ font: mono, size: 14, fill: "#000000", at: [20, 40], anchor: "top-left", scheme }, words);

const overlapsLightAndDarkAlternativesInOnePlaceDonT = (
  a?: "light" | "dark",
  b?: "light" | "dark",
) =>
  only(
    made(() =>
      group([
        LineCheckAndScheme({ words: "the sun", scheme: a }),
        LineCheckAndScheme({ words: "the moon", scheme: b }),
      ]),
    ),
    "overlap",
  );

const coveredACoverInOneSchemeDoesnTHideWhat = (scheme?: "light" | "dark") =>
  only(
    made(() =>
      group([
        shape({
          key: "under",
          geometry: rect(10, 10),
          at: [20, 20],
          anchor: "top-left",
          fill: "#FF0000",
        }),
        shape({ key: "cover", geometry: rect(50, 50), fill: "#000000", scheme }),
      ]),
    ),
    "never-visible",
  );

const contrastContrastIsJudgedAgainstWhatIsBehindInEach = (scheme?: "light" | "dark") =>
  only(
    made(() =>
      group([
        shape({ geometry: rect(200, 100), fill: "#FFFFFF", scheme: "light" }),
        shape({ geometry: rect(200, 100), fill: "#111111", scheme: "dark" }),
        text(
          { font: mono, size: 14, fill: "#222222", at: [20, 40], anchor: "top-left", scheme },
          "hello",
        ),
      ]),
    ),
    "low-contrast",
  );

describe("check and scheme", () => {
  test("light and dark alternatives in one place don't overlap", () => {
    expect(overlapsLightAndDarkAlternativesInOnePlaceDonT("light", "dark")).toHaveLength(0);
    expect(overlapsLightAndDarkAlternativesInOnePlaceDonT("dark", undefined)).toHaveLength(1);
  });

  test("a node is never visible when its scheme fights the group around it", () => {
    const [found] = only(
      made(() =>
        group({ scheme: "dark" }, [
          shape({ key: "a", geometry: rect(10, 10), fill: "#FF0000", scheme: "light" }),
        ]),
      ),
      "never-visible",
    );

    expect(found?.message).toContain("shows only in the light scheme");
  });

  test("a node that shows in one scheme is judged on that scheme's paint", () => {
    const theme = tokens({ light: { star: "#00000000" }, dark: { star: "#FFFFFF" } });

    const stars = (scheme?: "light" | "dark") =>
      only(
        scene({ size: [200, 100], duration: 4, title: "Scheme", theme }, () =>
          shape({ key: "a", geometry: rect(10, 10), fill: theme.star, scheme }),
        ),
        "never-visible",
      );

    expect(stars("dark")).toHaveLength(0);
    expect(stars("light")).toHaveLength(1);
  });

  test("a cover in one scheme doesn't hide what shows in both", () => {
    expect(coveredACoverInOneSchemeDoesnTHideWhat()).toHaveLength(1);
    expect(coveredACoverInOneSchemeDoesnTHideWhat("dark")).toHaveLength(0);
  });

  test("contrast is judged against what is behind in each scheme the text shows in", () => {
    expect(contrastContrastIsJudgedAgainstWhatIsBehindInEach("light")).toHaveLength(0);
    const [dark] = contrastContrastIsJudgedAgainstWhatIsBehindInEach("dark");

    expect(dark?.message).toContain("in the dark scheme,");
    expect(dark?.message).not.toContain(":1 in light");
    expect(contrastContrastIsJudgedAgainstWhatIsBehindInEach()).toHaveLength(1);
  });
});

const poppedLoopSeamOnLayersTogether = (layers: ShapeProps["motion"]) =>
  only(
    made(() => shape({ key: "a", geometry: rect(10, 10), fill: "#FF0000", motion: layers })),
    "loop-seam",
  );

describe("loop-seam on layers together", () => {
  test("an enter() and an exit() on the same value end where they start", () => {
    expect(
      poppedLoopSeamOnLayersTogether([
        enter(span(0.5, 0.5), { from: { offset: [0, 40] } }),
        exit(span(3, 0.5), { to: { offset: [0, 40] } }),
      ]),
    ).toHaveLength(0);

    expect(
      poppedLoopSeamOnLayersTogether([
        enter(span(0.5, 0.5), { from: { scale: 0.5, rotate: 20 } }),
        exit(span(3, 0.5), { to: { scale: 0.5, rotate: 20 } }),
      ]),
    ).toHaveLength(0);
  });

  test("layers that don't come back together still jump", () => {
    const [jump] = poppedLoopSeamOnLayersTogether([
      enter(span(0.5, 0.5), { from: { offset: [0, 40], opacity: 1 } }),
      exit(span(3, 0.5), { to: { offset: [0, 10], opacity: 1 } }),
    ]);

    expect(jump?.message).toContain("its offset moves it 30");

    expect(
      poppedLoopSeamOnLayersTogether({ offset: track<Vec>([0, 0]).to([60, 0], span(0, 1)) })[0]
        ?.message,
    ).toContain("moves it 60");
  });
});

const browser = await renderFrames(
  emitSvg(made(() => shape({ geometry: rect(4, 4), fill: "#000000" }))),
  { times: [0] },
).then(
  () => true,
  (error: unknown) => {
    if (process.env.CI) {
      throw error;
    }
    console.warn(
      `skipping scheme frame tests: ${(Error.isError(error) ? error.message : String(error)).split("\n")[0]}`,
    );

    return false;
  },
);

const sameSchemeInABrowser = (a: Uint8Array, b: Uint8Array) =>
  Buffer.from(a).equals(Buffer.from(b));

const frameSchemeInABrowser = async (build: () => SceneElement, scheme: "light" | "dark") =>
  (
    await renderFrames(emitSvg(scene({ size: [20, 20], duration: 1, title: "Scheme" }, build)), {
      times: [0],
      scheme,
    })
  ).frames[0]!.png;

const bothEachSchemeShowsOnlyItsOwnNode = () =>
  group([
    shape({ geometry: rect(20, 20), fill: "#FF0000", scheme: "light" }),
    shape({ geometry: rect(20, 20), fill: "#0000FF", scheme: "dark" }),
  ]);

const redEachSchemeShowsOnlyItsOwnNode = () => shape({ geometry: rect(20, 20), fill: "#FF0000" });

const blueEachSchemeShowsOnlyItsOwnNode = () => shape({ geometry: rect(20, 20), fill: "#0000FF" });

describe.if(browser)("scheme in a browser", () => {
  test("each scheme shows only its own node", async () => {
    expect(
      sameSchemeInABrowser(
        await frameSchemeInABrowser(bothEachSchemeShowsOnlyItsOwnNode, "light"),
        await frameSchemeInABrowser(redEachSchemeShowsOnlyItsOwnNode, "light"),
      ),
    ).toBe(true);
    expect(
      sameSchemeInABrowser(
        await frameSchemeInABrowser(bothEachSchemeShowsOnlyItsOwnNode, "dark"),
        await frameSchemeInABrowser(blueEachSchemeShowsOnlyItsOwnNode, "dark"),
      ),
    ).toBe(true);
  });
});
