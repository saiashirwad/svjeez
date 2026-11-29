/**
 * The pattern made from the person's own image. It is too big for the address or a query's arguments, so it is kept
 * here, where `patternOf` finds it as "image", and in localStorage, so a reload restores it.
 */
import { Schema } from "effect";
import { silk } from "./embroidery.ts";
import { SLOTS } from "./materials.ts";
import type { Pattern } from "./patterns.ts";
import type { Patch } from "./phulkari.ts";

export const imported = { pattern: undefined as Pattern | undefined };

/** Where the pattern is kept. */
export const IMAGE = "embroidery-image";

/** A patch as it is kept: its silk named by its slot. */
const KeptPatch = Schema.Struct({
  rings: Schema.Array(Schema.Array(Schema.Tuple([Schema.Finite, Schema.Finite]))),
  angle: Schema.Finite,
  slot: Schema.Literals(SLOTS),
});
const KeptPattern = Schema.fromJsonString(
  Schema.Struct({
    hero: Schema.Array(KeptPatch),
    fine: Schema.Array(KeptPatch),
    lines: Schema.Array(
      Schema.Struct({ d: Schema.String, slot: Schema.Literals(SLOTS), width: Schema.Finite }),
    ),
  }),
);

/** A patch with its silk named by its slot. */
const kept = (patch: Patch) => ({
  rings: patch.rings,
  angle: patch.angle,
  slot: SLOTS.find((slot) => silk[slot] === patch.silk) ?? "gold",
});

/** Keeps a pattern as the imported one, here and for the next visit. */
export const keepImported = (pattern: Pattern) => {
  imported.pattern = pattern;
  localStorage.setItem(
    IMAGE,
    Schema.encodeSync(KeptPattern)({
      hero: pattern.hero.map(kept),
      fine: pattern.fine.map(kept),
      lines:
        pattern.lines?.map((line) => ({
          d: line.d,
          slot: SLOTS.find((slot) => silk[slot] === line.silk) ?? "gold",
          width: line.width ?? 2.4,
        })) ?? [],
    }),
  );
};

/** Brings back the pattern kept by an earlier visit, if there is one. */
export const restoreImported = () => {
  const kept = Schema.decodeOption(KeptPattern)(localStorage.getItem(IMAGE) ?? "");
  if (kept._tag === "Some") {
    const patch = ({ slot, ...rest }: (typeof KeptPatch)["Type"]): Patch => ({
      ...rest,
      silk: silk[slot],
    });
    imported.pattern = {
      name: "Your image",
      hero: kept.value.hero.map(patch),
      fine: kept.value.fine.map(patch),
      lines: kept.value.lines.map(({ d, slot, width }) => ({
        d,
        at: [0, 0],
        scale: 1,
        silk: silk[slot],
        width,
      })),
    };
  }
};
