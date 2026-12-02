import { describe, expect, test } from "bun:test";
import { ease, font, run, scene, span, text, track, typed } from "svjeez";
import type { SceneElement, Split, TextContent } from "svjeez";

import { renderFrames } from "svjeez/frames";
import { check, emitSvg, isLane, valueAt } from "svjeez/render";
import type { Model } from "svjeez/render";
import { editOf, typing } from "../src/author/typed";
import { blendNumber } from "../src/model/sample";
import { mixVec } from "../src/model/steps";
import { fontFixture } from "../../../fixtures/fonts";
import { inkOf } from "./png";

const mono = await font.load(fontFixture("JetBrainsMono"));

const CHAR = 6;
const chars = typed("", { by: "chars" }).by;
const words = typed("", { by: "words" }).by;

const made = (build: () => SceneElement, duration = 4): Model.Scene =>
  scene({ size: [300, 40], duration, title: "Typed" }, build);

const typedText = (content: TextContent, duration = 4) =>
  made(() => text({ key: "t", font: mono, size: 10, fill: "#000000" }, content), duration);

const groupOf = (model: Model.Scene) => {
  const node = model.root.kind === "group" ? model.root.children[0] : undefined;

  if (node?.kind !== "group" || !node.authored?.count) {
    throw new Error("expected typed text");
  }

  return node;
};

const ticksOf = (model: Model.Scene) => groupOf(model).authored!.count!.ticks;

const textsOf = (model: Model.Scene) => ticksOf(model).map((tick) => tick.text);

const partsOf = (model: Model.Scene) => {
  const [inner] = groupOf(model).children;

  if (inner?.kind !== "group") {
    throw new Error("expected the typed group");
  }
  const shown = inner.children.filter((child) => child.kind === "text");
  const caret = inner.children.find((child) => child.kind === "shape");

  return { words: shown, caret };
};

const held = <T>(a: T): T => a;

const systemTyped = () =>
  made(
    () =>
      text(
        { key: "t", font: "mono", size: 14, fill: "#000000" },
        typed("ship deploy --prod", span(0, 2)),
      ),
    3,
  );

const browser = await (async () => {
  try {
    const { chromium } = await import("playwright-core");
    await (await chromium.launch()).close();

    return true;
  } catch {
    return false;
  }
})();

const alphabet = "the quick brown fox jumps over a lazy dog ";

/** `length` characters of words, so the line is wide and has spaces. */
const line = (length: number) =>
  alphabet.repeat(Math.ceil(length / alphabet.length)).slice(0, length);

const ink = async (model: Model.Scene, time: number) =>
  inkOf(
    Buffer.from(
      (await renderFrames(emitSvg(model), { times: [time], scheme: "light" })).frames[0]!.png,
    ),
  );

const typedSystem = (words: string, size: [number, number] = [300, 40]) =>
  scene({ size, duration: 3, title: "Typed" }, () =>
    text(
      { key: "t", font: "mono", size: 14, fill: "#000000", at: [4, 4], anchor: "top-left" },
      typed(words, span(0, 2)),
    ),
  );

const markup = (length: number) => emitSvg(typedSystem(line(length), [3000, 40])).length;

describe("typed text in the system fonts", () => {
  test("is never clipped, since its widths are estimates: one text, a tspan per keystroke, hidden until it", () => {
    const { words } = partsOf(systemTyped());
    const [only] = words;
    const runs = only!.lines[0]!.runs;

    expect(words).toHaveLength(1);
    expect(only!.clip).toBeUndefined();
    expect(runs.map((run) => run.text).join("")).toBe("ship deploy --prod");
    expect(runs).toHaveLength(18);
    // Only the first run has an x of its own: the viewer lays out the rest.
    expect(runs.map((run) => run.flow === true)).toEqual(runs.map((_, i) => i > 0));

    const svg = emitSvg(systemTyped());

    expect(svg).not.toContain("clip-path");
    expect(svg.match(/<tspan/g)).toHaveLength(18);
    expect(svg).not.toMatch(/<tspan[^>]* x=/);
    expect(svg).toContain("visibility:hidden");
    expect(svg).not.toContain("opacity:0");
  });

  test("shows each character from its keystroke on, in order", () => {
    const model = systemTyped();
    const [only] = partsOf(model).words;
    const runs = only!.lines[0]!.runs;

    const shownAt = (t: number) =>
      runs
        .filter((run) => run.shown === undefined || valueAt(run.shown, t, blendNumber) === 1)
        .map((run) => run.text)
        .join("");

    for (const { t, text: typedSoFar } of ticksOf(model)) {
      expect(shownAt(t + 1e-3)).toBe(typedSoFar);
    }
    expect(shownAt(0)).toBe("");
    expect(shownAt(2.5)).toBe("ship deploy --prod");
  });

  test("grows linearly with the text, not with its square", () => {
    const [small, big] = [markup(100), markup(300)] as const;

    // Three times the characters is about three times the markup; a prefix per keystroke would be nine.
    expect(big / small).toBeGreaterThan(2.5);
    expect(big / small).toBeLessThan(3.5);
  });

  test("an edit that erases and retypes switches texts without drawing either twice", () => {
    const model = made(() =>
      text(
        { key: "t", font: "mono", size: 14, fill: "#000000" },
        typed(track("").to("Save drafts", span(0, 1)).to("Save offline", span(2, 1))),
      ),
    );
    const { words } = partsOf(model);

    expect(words).toHaveLength(2);
    expect(words.map((node) => node.lines[0]!.runs.map((run) => run.text).join(""))).toEqual([
      "Save drafts",
      "Save offline",
    ]);
  });

  test.if(browser)(
    "draws the line whole in a browser: the same ink as plain text, nothing clipped",
    async () => {
      const words = line(300);
      const size: [number, number] = [3000, 40];

      const plain = await ink(
        scene({ size, duration: 3, title: "Plain" }, () =>
          text(
            { key: "t", font: "mono", size: 14, fill: "#000000", at: [4, 4], anchor: "top-left" },
            words,
          ),
        ),
        2.5,
      );
      const finished = await ink(typedSystem(words, size), 2.5);
      const halfway = await ink(typedSystem(words, size), 1);

      // Nothing is cut: the right edge is not short of plain text's. A tspan per character breaks shaping, so Linux Chromium drifts a few px over 300 characters; 0.2% allows for it.
      expect([finished.left, finished.top, finished.bottom]).toEqual([
        plain.left,
        plain.top,
        plain.bottom,
      ]);
      expect(finished.right).toBeGreaterThanOrEqual(plain.right);
      expect(finished.right - plain.right).toBeLessThanOrEqual((plain.right - plain.left) * 0.002);
      expect(Math.abs(finished.total - plain.total) / plain.total).toBeLessThan(0.02);
      // Halfway, the typed part sits where it will end up.
      expect(halfway.left).toBe(plain.left);
      expect(halfway.right).toBeLessThan(plain.right * 0.7);
      expect(halfway.total).toBeLessThan(plain.total * 0.7);
    },
  );
});

/** What the clipped texts draw at `t`: each text up to where its clip ends. */
const drawnAt = (model: Model.Scene, t: number): string =>
  partsOf(model)
    .words.map((node) => {
      const clip = valueAt(node.clip!, t, held);

      if (clip.kind !== "points") {
        throw new Error("expected a clip");
      }
      const right = clip.points[1]![0];
      const [lineRun] = node.lines[0]!.runs;
      let x = lineRun!.at[0];

      return Array.from(lineRun!.text)
        .filter((_, i) => {
          x += lineRun!.advances[i]!;

          return x <= right + 1e-6;
        })
        .join("");
    })
    .join("");

describe("edits", () => {
  test("a char is a grapheme, and a word keeps the spaces after it", () => {
    expect(chars("née 👍🏽!")).toEqual(["n", "é", "e", " ", "👍🏽", "!"]);
    expect(words("  Save drafts  now")).toEqual(["  ", "Save ", "drafts  ", "now"]);
  });

  test("erases back to what the two share, then types the rest", () => {
    expect(editOf("Save drafts", "Save on", chars)).toEqual([
      "Save draft",
      "Save draf",
      "Save dra",
      "Save dr",
      "Save d",
      "Save ",
      "Save o",
      "Save on",
    ]);
    expect(editOf("abc", "", chars)).toEqual(["ab", "a", ""]);
    expect(editOf("", "ab", chars)).toEqual(["a", "ab"]);
  });

  test("by word, a word types whole, and an edit inside a word erases it to the shared part", () => {
    expect(editOf("new", "new iss", words)).toEqual(["new ", "new iss"]);
    expect(editOf("Save drafts", "Save offline", words)).toEqual(["Save ", "Save offline"]);
    expect(editOf("one two", "one twelve", words)).toEqual(["one tw", "one twelve"]);
  });

  test("partway through, it shows as many keystrokes as the amount has passed", () => {
    const mix = typing(chars);

    expect(mix("ab", "ax", 0, "x")).toBe("ab");
    expect(mix("ab", "ax", 0.4, "x")).toBe("ab");
    expect(mix("ab", "ax", 0.5, "x")).toBe("a");
    expect(mix("ab", "ax", 0.99, "x")).toBe("a");
    expect(mix("ab", "ax", 1, "x")).toBe("ax");
    expect(mix("ab", "ax", 1.2, "x")).toBe("ax");
  });
});

const pairsASplitOfItsOwnTypesInItsOwn: Split = (str) => str.match(/[^]{1,2}/gu) ?? [];

const lossyWhatItCanTDoItSays: Split = (str) => str.split(" ");

describe("typed()", () => {
  test("types one character at a time, evenly by default, done at the end of its span", () => {
    const model = typedText(typed(track("").to("abcd", span(1, 2))));
    const ticks = ticksOf(model);

    expect(ticks.map((tick) => tick.text)).toEqual(["", "a", "ab", "abc", "abcd"]);
    expect(ticks.map((tick) => tick.t)).toEqual([0, 1.5, 2, 2.5, 3]);
    expect(drawnAt(model, 0.5)).toBe("");
    expect(drawnAt(model, 2.2)).toBe("ab");
    expect(drawnAt(model, 3.5)).toBe("abcd");
  });

  test("backspaces to the shared start, which stays put, then types on", () => {
    const title = track("").to("Save it", span(0, 1)).to("Save on", span(1.5, 1));
    const model = typedText(typed(title));

    expect(textsOf(model)).toEqual([
      "",
      "S",
      "Sa",
      "Sav",
      "Save",
      "Save ",
      "Save i",
      "Save it",
      "Save i",
      "Save ",
      "Save o",
      "Save on",
    ]);
    expect(drawnAt(model, 2.0)).toBe("Save ");
    expect(drawnAt(model, 3)).toBe("Save on");

    const { words: shown } = partsOf(model);

    expect(shown.map((node) => node.lines[0]!.runs[0]!.text)).toEqual(["Save it", "Save on"]);
    expect(shown.map((node) => node.lines[0]!.runs[0]!.at[0])).toEqual([0, 0]);
  });

  test("by word, whole words appear", () => {
    const model = typedText(typed(track("").to("one two three", span(0, 1.5)), { by: "words" }));

    expect(textsOf(model)).toEqual(["", "one ", "one two ", "one two three"]);
    expect(drawnAt(model, 0.6)).toBe("one ");
  });

  test("a split of its own types in its own units", () => {
    const model = typedText(
      typed(track("").to("abcde", span(0, 1.5)), { by: pairsASplitOfItsOwnTypesInItsOwn }),
    );

    expect(textsOf(model)).toEqual(["", "ab", "abcd", "abcde"]);
  });

  test("the span's curve paces the keystrokes", () => {
    const even = ticksOf(typedText(typed(track("").to("abcd", span(0, 2)))));
    const slow = ticksOf(typedText(typed(track("").to("abcd", span(0, 2), { curve: ease.in }))));

    expect(slow[1]!.t).toBeGreaterThan(even[1]!.t);
    expect(slow.at(-1)!.t).toBe(2);
  });

  test("set() swaps the text at once, and a loop types it again", () => {
    expect(textsOf(typedText(typed(track("ab").set("xyz", span(1)))))).toEqual(["ab", "xyz"]);

    const looped = typedText(typed(track("").to("ab", span(0, 0.5)).loop(1)), 3);

    expect(textsOf(looped)).toEqual(["", "a", "ab", "", "a", "ab", "", "a", "ab"]);
  });

  test("words before it stay where they are", () => {
    const model = typedText(["$ ", typed(track("").to("ls", span(0, 1)))]);

    expect(textsOf(model)).toEqual(["$ ", "$ l", "$ ls"]);
    expect(drawnAt(model, 0)).toBe("$ ");
    expect(drawnAt(model, 0.7)).toBe("$ l");
  });

  test("a caret sits after the text, and blinks while nothing is typed", () => {
    const model = typedText(typed(track("").to("abc", span(1, 1.5)), { caret: true }));
    const { caret } = partsOf(model);

    if (caret?.kind !== "shape") {
      throw new Error("expected a caret");
    }
    expect(valueAt(caret.at, 0.5, mixVec)[0]).toBe(0);
    expect(valueAt(caret.at, 3, mixVec)[0]).toBe(3 * CHAR);

    const blink = caret.layers[0]!.opacity;

    expect(isLane(blink)).toBe(true);
    expect(valueAt(blink, 2.2, blendNumber)).toBe(1);
    expect(valueAt(blink, 2.7, blendNumber)).toBe(1);
    expect(valueAt(blink, 3.2, blendNumber)).toBe(0);
    expect(valueAt(blink, 3.7, blendNumber)).toBe(1);

    const steady = typedText(typed(track("").to("abc", span(1, 1.5)), { caret: { blink: false } }));

    expect(partsOf(steady).caret!.layers).toEqual([]);
    expect(partsOf(typedText(typed(track("").to("abc", span(1, 1.5))))).caret).toBeUndefined();
  });

  test("the caret takes an opacity of its own", () => {
    const shown = track(1).set(0, span(2));
    const model = typedText(typed("abc", { caret: { blink: false, opacity: shown } }));
    const { caret } = partsOf(model);

    expect(valueAt(caret!.layers[0]!.opacity, 1, blendNumber)).toBe(1);
    expect(valueAt(caret!.layers[0]!.opacity, 3, blendNumber)).toBe(0);
  });

  test("the box is as wide as the longest text it types", () => {
    const model = typedText(typed(track("").to("abcdef", span(0, 1)).to("ab", span(2, 1))));

    expect(groupOf(model).box.width).toBe(6 * CHAR);
  });

  test("it emits and checks clean", () => {
    const model = typedText(
      typed(track("").to("abc", span(0, 1)).to("", span(3, 0.5)), { caret: true }),
    );

    expect(emitSvg(model)).toContain('calcMode="discrete"');
    expect(check(model).problems.filter((finding) => finding.severity !== "info")).toEqual([]);
  });

  test("what it can't do, it says", () => {
    const t = typed(track("").to("ab", span(0, 1)));

    expect(() => typedText(typed("ab"), 4)).not.toThrow();
    expect(() => typedText(typed([run("a"), "b"]))).toThrow("types words that have no span");
    expect(() => typedText(typed(t, span(0, 1)))).toThrow("types something other than plain words");
    expect(() => typedText(typed(track("").to("ab", span(0, 1)), span(0, 1)))).toThrow(
      "gives typed() a string track and a timing",
    );
    expect(() =>
      made(() => text({ font: mono, size: 10, fill: "#000000", width: 100 }, t)),
    ).toThrow("live text is one line, so it takes no width");
    expect(() => typedText(typed(track("").to("a\nb", span(0, 1))))).toThrow(
      "typed text is one line",
    );
    // SAFETY: a caller without types can pass anything.
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- Exercise the runtime rejection of deliberately invalid untyped input.
    expect(() => typed("a", { by: "word" as never })).toThrow(
      'typed() takes "chars", "words", or a split for by',
    );

    expect(() =>
      typedText(typed(track("").to("a b", span(0, 1)), { by: lossyWhatItCanTDoItSays })),
    ).toThrow("which isn't the text in pieces");
  });
});
