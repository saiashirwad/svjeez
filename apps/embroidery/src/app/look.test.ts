import { describe, expect, test } from "bun:test";
import { Option, Schema } from "effect";
import { mixed, skeinOf, threadOf, tuned } from "./look.ts";
import { LookFromSearch } from "./state.ts";
import { WAYS } from "../work/materials.ts";

const decode = (query: string) => Schema.decodeOption(LookFromSearch)(new URLSearchParams(query));

describe("the address", () => {
  test("an empty query is the first look", () => {
    expect(Option.getOrThrow(decode(""))).toEqual({
      pattern: "peafowl",
      yarn: "silk",
      way: "classic",
      weave: "khaddar",
      ground: "madder",
      pace: "steady",
    });
  });

  test("a look goes into the query and comes back the same", () => {
    const look = Option.getOrThrow(
      decode("pattern=star&yarn=zari&pitch=4.2&hand=9&green=%233366aa"),
    );
    const query = String(Schema.encodeSync(LookFromSearch)(look));
    expect(query).toBe(
      "pattern=star&yarn=zari&way=classic&weave=khaddar&ground=madder&pace=steady&pitch=4.2&hand=9&green=%233366aa",
    );
    expect(Option.getOrThrow(decode(query))).toEqual(look);
  });

  test("whatever the query gets wrong is left at the first look's", () => {
    expect(Option.getOrThrow(decode("pattern=nope&yarn=zari&pitch=thick&gold=%23zzzzzz"))).toEqual(
      Option.getOrThrow(decode("yarn=zari")),
    );
  });
});

describe("what a look comes to", () => {
  const look = Option.getOrThrow(decode("yarn=wool&sheen=0.5&gold=metal&ivory=%23aabbcc"));

  test("the thread is the yarn's, but for what was tuned", () => {
    expect(threadOf(look)).toEqual({ pitch: 3.6, float: 7, sheen: 0.5, finish: "fuzz", hand: 3 });
    expect(tuned(look)).toBe(true);
    expect(tuned(Option.getOrThrow(decode("yarn=wool")))).toBe(false);
  });

  test("each slot is the colourway's skein, but for one picked apart or dyed to order", () => {
    expect(skeinOf(look, "saffron")).toBe(WAYS.classic.saffron);
    expect(skeinOf(look, "gold")).toBe(WAYS.metal.gold);
    expect(skeinOf(look, "ivory")).toEqual({ base: "#aabbcc" });
    expect(mixed(look)).toBe(true);
  });
});
