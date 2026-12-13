import { describe, expect, test } from "bun:test";
import { font, group, scene } from "svjeez";
import { emitSvg } from "svjeez/render";
import { leadsheet, measureTab, parse, tab } from "../src/index.ts";
import type { TabProps } from "../src/index.ts";
import { fontFixture } from "../../../fixtures/fonts.ts";

const face = font(await Bun.file(fontFixture("JetBrainsMono")).bytes());

const svgOf = (text: string) => {
  const props: TabProps = {
    score: text,
    font: face,
    width: 600,
    colors: { line: "#8e8e93", ink: "#1d1d1f", muted: "#6e6e73", accent: "#e8751a" },
  };
  const made = scene(
    { size: [620, measureTab(props).size[1] + 10], duration: 1, loop: false, title: "Tab" },
    () => group([tab(props)]),
  );

  return emitSvg(made);
};

describe("lead sheet rendering", () => {
  test("a bar of chords and no notes draws slashes, not rests", () => {
    const slashes = (text: string) => svgOf(text).split('stroke-width="3.9"').length - 1;

    expect(slashes("@Dm7 w r | @G7 h r h r |")).toBe(slashes("@Dm7 w r |") + 4);
    expect(svgOf("@Dm7 w r |")).not.toBe(svgOf("w r |"));
  });

  test("a rest beside notes stays a rest", () => {
    expect(svgOf("@Dm7 q 5/3 r r r |")).not.toContain('stroke-width="3.9"');
  });
});

describe("leadsheet", () => {
  test("one chord a bar is a whole rest", () => {
    expect(leadsheet("| Dm7 | G7 |").measures).toEqual(["@Dm7 w r |", "@G7 w r |"]);
  });

  test("two, three and four chords split the bar", () => {
    expect(leadsheet("| Dm7 G7 |").measures).toEqual(["@Dm7 h r @G7 h r |"]);
    expect(leadsheet("| C F G |").measures).toEqual(["@C h r @F q r @G q r |"]);
    expect(leadsheet("| C F G A |").measures).toEqual(["@C q r @F q r @G q r @A q r |"]);
  });

  test("% repeats the previous bar", () => {
    const sheet = leadsheet("| Dm7 G7 | % | Cmaj7 | % |");

    expect(sheet.measures).toHaveLength(4);
    expect(sheet.measures[1]).toBe(sheet.measures[0]);
    expect(sheet.bars[3]).toEqual(["Cmaj7"]);
  });

  test("a key line, the time and comments", () => {
    const sheet = leadsheet("key: C\n4/4 # common\n| Dm7 | G7 | # turnaround\n| Cmaj7 |");

    expect(sheet.key).toBe("C");
    expect(sheet.measures).toEqual(["@key:C @Dm7 w r |", "@G7 w r |", "@Cmaj7 w r |"]);
  });

  test("lines without bars at the ends and newlines between bars", () => {
    expect(leadsheet("Dm7 | G7\n| Cmaj7").bars).toEqual([["Dm7"], ["G7"], ["Cmaj7"]]);
  });

  test("the text parses to one measure per bar", () => {
    const sheet = leadsheet("key: Bb\n| Cm7 F7 | Bbmaj7 | % | Ebmaj7 Edim7 Dm7 G7 |");
    const score = parse(sheet.measures.join("\n"));

    expect(score.measures).toHaveLength(4);
    expect(score.measures[0]?.beats.map((b) => b.chord)).toEqual(["Cm7", "F7"]);
  });

  test("bad input says what and where", () => {
    expect(() => leadsheet("")).toThrow("No bars");
    expect(() => leadsheet("| % |")).toThrow("Bar 1: % has no bar");
    expect(() => leadsheet("| Dm7 % |")).toThrow("% stands alone");
    expect(() => leadsheet("| Dm7 | Hm7 |")).toThrow('Bar 2: "Hm7" is not a chord');
    expect(() => leadsheet("| C D E F G |")).toThrow("at most 4");
    expect(() => leadsheet("3/4\n| C |")).toThrow("Only 4/4");
    expect(() => leadsheet("key: H\n| C |")).toThrow("is not a key");
  });
});
