import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { Quantity } from "@cooklang/cooklang/pkg/cooklang_wasm.js";
import { required } from "../required.ts";

const cooklang = await import("@cooklang/cooklang/pkg/cooklang_wasm_bg.js");

// The package's own entry imports the .wasm as an ES module, which only bundlers understand.
// Instantiating it here makes the parser load under Bun, tsx and Node alike.
const { instance } = await WebAssembly.instantiate(
  readFileSync(fileURLToPath(import.meta.resolve("@cooklang/cooklang/pkg/cooklang_wasm_bg.wasm"))),
  { "./cooklang_wasm_bg.js": cooklang },
);
cooklang.__wbg_set_wasm(instance.exports);

/**
 * One run of a step's sentence. Cooklang marks ingredients, products of earlier steps, cookware and
 * timers; the enrichment marks verbs, named techniques and doneness cues inside the plain text.
 */
export type Token =
  | { readonly kind: "text"; readonly text: string }
  | { readonly kind: "verb"; readonly text: string }
  | { readonly kind: "technique"; readonly text: string; readonly gloss: string }
  | { readonly kind: "cue"; readonly text: string }
  | { readonly kind: "ingredient"; readonly text: string; readonly amount: string | null }
  | { readonly kind: "product"; readonly text: string; readonly from: number }
  | { readonly kind: "cookware"; readonly text: string }
  | { readonly kind: "time"; readonly text: string; readonly minutes: number };

export type Lane = "rice" | "dal" | "board" | "tadka";

export interface Step {
  /** 0-based position in the recipe. */
  readonly index: number;
  readonly tokens: ReadonlyArray<Token>;
  /** What the step leaves behind, named the way later steps refer to it. */
  readonly makes: string;
  readonly lane: Lane;
  /** Minutes from the start of cooking. */
  readonly start: number;
  /** Minutes of hands-on work, then minutes of waiting with hands free. */
  readonly active: number;
  readonly wait: number;
  /** Steps whose product this step uses. */
  readonly uses: ReadonlyArray<number>;
}

/**
 * What a model would add on top of the Cooklang parse: product names, a schedule that overlaps the
 * waits, and the verbs, techniques and cues inside each sentence. Written by hand for this recipe.
 */
const enrichment: ReadonlyArray<{
  readonly makes: string;
  readonly lane: Lane;
  readonly start: number;
  readonly active: number;
  readonly wait: number;
  readonly verbs: ReadonlyArray<string>;
  readonly techniques?: Readonly<Record<string, string>>;
  readonly cues?: ReadonlyArray<string>;
}> = [
  {
    makes: "soaked rice",
    lane: "rice",
    start: 0,
    active: 2,
    wait: 15,
    verbs: ["Rinse", "soak"],
    cues: ["until the water runs clear"],
  },
  {
    makes: "lentils",
    lane: "dal",
    start: 2,
    active: 3,
    wait: 5,
    verbs: ["Rinse", "bring them to a boil"],
  },
  {
    makes: "dal",
    lane: "dal",
    start: 10,
    active: 1,
    wait: 20,
    verbs: ["Skim"],
    techniques: { simmer: "cook just below a boil, small lazy bubbles" },
    cues: ["until they collapse into dal"],
  },
  { makes: "rice", lane: "rice", start: 17, active: 2, wait: 17, verbs: ["Drain", "cook", "Rest"] },
  {
    makes: "aromatics",
    lane: "board",
    start: 11,
    active: 6,
    wait: 0,
    verbs: ["Finely chop"],
    techniques: { julienne: "cut into thin matchsticks" },
  },
  {
    makes: "cumin ghee",
    lane: "tadka",
    start: 31,
    active: 1,
    wait: 0,
    verbs: ["Heat", "Add"],
    cues: ["until it shimmers", "crackle"],
  },
  {
    makes: "tadka",
    lane: "tadka",
    start: 32,
    active: 4,
    wait: 0,
    verbs: ["Add", "fry"],
    cues: ["until golden"],
  },
  {
    makes: "dal, rice and tadka",
    lane: "dal",
    start: 36,
    active: 2,
    wait: 0,
    verbs: ["pouring", "Serve"],
    techniques: { Temper: "finish a dish with spices bloomed in hot fat" },
  },
];

const parsed = new cooklang.Parser().parse(
  readFileSync(new URL("dal.cook", import.meta.url), "utf8"),
).recipe;

/** Splits plain text around the enrichment's phrases, first match wins. */
const marked = (text: string, plan: (typeof enrichment)[number]): Array<Token> => {
  const phrases = [
    ...Object.entries(plan.techniques ?? {}).map(([phrase, gloss]) => ({
      phrase,
      token: { kind: "technique", text: phrase, gloss } as const,
    })),
    ...(plan.cues ?? []).map((phrase) => ({
      phrase,
      token: { kind: "cue", text: phrase } as const,
    })),
    ...plan.verbs.map((phrase) => ({ phrase, token: { kind: "verb", text: phrase } as const })),
  ];
  const hits = phrases
    .flatMap((p) => {
      const at = text.indexOf(p.phrase);
      return at >= 0 ? [{ ...p, at }] : [];
    })
    .sort((a, b) => a.at - b.at);
  const out: Array<Token> = [];
  let cursor = 0;
  for (const hit of hits) {
    if (hit.at < cursor) {
      continue;
    }
    if (hit.at > cursor) {
      out.push({ kind: "text", text: text.slice(cursor, hit.at) });
    }
    out.push(hit.token);
    cursor = hit.at + hit.phrase.length;
  }
  if (cursor < text.length) {
    out.push({ kind: "text", text: text.slice(cursor) });
  }
  return out;
};

const amountOf = (q: Quantity | null | undefined): string | null =>
  q ? cooklang.quantity_display(q) : null;

const steps0 = required(parsed.sections[0]).content.flatMap((content) =>
  content.type === "step" ? [content.value] : [],
);

const title: unknown = parsed.raw_metadata.map["title"];

export const recipe = {
  title: String(title ?? "Dal, rice and tadka"),
  steps: steps0.map((step, index): Step => {
    const plan = required(enrichment[index]);
    const tokens = step.items.flatMap((item): Array<Token> => {
      switch (item.type) {
        case "text":
          return marked(item.value, plan);
        case "ingredient": {
          const ing = required(parsed.ingredients[item.index]);
          const rel = ing.relation.relation;
          return rel.type === "reference" && ing.relation.reference_target === "step"
            ? [{ kind: "product", text: ing.name, from: rel.references_to }]
            : [{ kind: "ingredient", text: ing.name, amount: amountOf(ing.quantity) }];
        }
        case "cookware":
          return [{ kind: "cookware", text: required(parsed.cookware[item.index]).name }];
        case "timer": {
          const timer = required(parsed.timers[item.index]);
          const amount = amountOf(timer.quantity) ?? "";
          const value = Number(cooklang.quantity_display(required(timer.quantity)).split(" ")[0]);
          return [
            {
              kind: "time",
              text: amount,
              minutes: timer.quantity?.unit?.startsWith("sec") ? value / 60 : value,
            },
          ];
        }
        default:
          return [
            {
              kind: "text",
              text: cooklang.quantity_display(required(parsed.inline_quantities[item.index])),
            },
          ];
      }
    });
    const uses = tokens.flatMap((t) => (t.kind === "product" ? [t.from] : []));
    return {
      index,
      tokens,
      makes: plan.makes,
      lane: plan.lane,
      start: plan.start,
      active: plan.active,
      wait: plan.wait,
      uses,
    };
  }),
};

/** Minutes from the first step to the plate. */
export const totalMinutes = Math.max(...recipe.steps.map((s) => s.start + s.active + s.wait));
export const activeMinutes = recipe.steps.reduce((sum, s) => sum + s.active, 0);
