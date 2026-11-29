/** What a look comes to: its thread and skeins, the card it draws, the CSS that paints it, its code and its label. */
import {
  SLOTS,
  GROUNDS,
  GROUND_FADE,
  WAYS,
  WEAVES,
  YARNS,
  aged,
  toneCSS,
  tonesOf,
} from "../work/materials.ts";
import type { Skein, Slot } from "../work/materials.ts";
import { Schema } from "effect";
import { patternOf } from "../work/card.ts";
import { overheadTones } from "../work/lamp.ts";
import type { CardLook } from "../work/card.ts";
import { HexText } from "./state.ts";
import type { Look } from "./state.ts";

/** The thread: the yarn's own, but for whatever was tuned. */
export const threadOf = (look: Look) => {
  const yarn = YARNS[look.yarn];
  return {
    pitch: look.pitch ?? yarn.pitch,
    float: look.float ?? yarn.float,
    sheen: look.sheen ?? yarn.sheen,
    finish: look.finish ?? yarn.finish,
    hand: look.hand ?? 3,
  };
};

/** Whether the thread departs from its yarn. */
export const tuned = (look: Look) =>
  [look.pitch, look.float, look.sheen, look.finish, look.hand].some((v) => v !== undefined);

/** The skein a slot is worked in: the colourway's, another colourway's, or a colour dyed to order. */
export const skeinOf = (look: Look, slot: Slot): Skein => {
  const own = look[slot] ?? look.way;
  return Schema.is(HexText)(own) ? { base: own } : WAYS[own][slot];
};

/** Whether any slot departs from the colourway. */
export const mixed = (look: Look) => SLOTS.some((slot) => look[slot] !== undefined);

/** What the card's drawing depends on: not its colours, sheen or dye, which are CSS. */
export const cardLook = (look: Look): CardLook => {
  const { pitch, float, finish, hand } = threadOf(look);
  return { pattern: look.pattern, pitch, float, finish, seed: hand, weave: look.weave };
};

/** Every CSS variable the drawings are painted with, by name. */
export const paintOf = (look: Look): Record<string, string> =>
  Object.fromEntries([
    ...SLOTS.flatMap((slot) => {
      const tones = tonesOf(skeinOf(look, slot), slot, threadOf(look).sheen, look.age ?? 0);
      return [...tones, ...overheadTones(slot, tones)];
    }),
    ["ground", aged(GROUNDS[look.ground].c, look.age ?? 0, GROUND_FADE)],
  ]);

/** The page's own style: every slot's tones and the dye, faded by the cloth's age, and the thread's ply for the skeins' winding. */
export const rootStyle = (look: Look) => {
  const { pitch, sheen } = threadOf(look);
  const age = look.age ?? 0;
  return `${SLOTS.map((slot) => toneCSS(skeinOf(look, slot), slot, sheen, age)).join("")}--ground:${aged(GROUNDS[look.ground].c, age, GROUND_FADE)};--age:${age};--ply:${pitch}px;`;
};

/** A look as the yarn a Dori scene is worked in. */
export const codeOf = (look: Look) => {
  const thread = threadOf(look);
  const palette = SLOTS.map((slot) => {
    const s = skeinOf(look, slot);
    return "deep" in s
      ? `  ${slot}: { deep: "${s.deep}", base: "${s.base}", light: "${s.light}", glint: "${s.glint}" },`
      : `  ${slot}: silkFrom("${s.base}"),`;
  }).join("\n");
  const named = [
    patternOf(look.pattern).name,
    tuned(look) ? "custom yarn" : YARNS[look.yarn].name,
    mixed(look) ? "mixed threads" : WAYS[look.way].name,
    WEAVES[look.weave].name,
    GROUNDS[look.ground].name,
  ].join(" · ");
  return `// ${named}
export const yarn: Yarn = {
  weave: { pitch: ${thread.pitch}, float: ${thread.float}, seed: ${thread.hand} },
  sheen: ${thread.sheen},
  finish: "${thread.finish}",
  palette: {
${palette}
  },
};
export const ground = "${GROUNDS[look.ground].c}";`;
};

/** A kept look's label. */
export const labelOf = (look: Look) =>
  `${[
    patternOf(look.pattern).name,
    tuned(look) ? "Own thread" : YARNS[look.yarn].name,
    mixed(look) ? "Own colours" : WAYS[look.way].name,
  ].join(" · ")} · ${GROUNDS[look.ground].name} ${WEAVES[look.weave].name.toLowerCase()}`;
