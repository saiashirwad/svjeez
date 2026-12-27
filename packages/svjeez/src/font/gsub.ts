import { i16, table, u16, u32 } from "./sfnt";
import type { Sfnt } from "./sfnt";
import { Writer } from "./writer";

type Glyphs = ReadonlySet<number>;

interface Rule {
  /** Nearest glyph first, as the font stores it. */
  readonly backtrack: ReadonlyArray<Glyphs>;
  readonly input: ReadonlyArray<Glyphs>;
  readonly lookahead: ReadonlyArray<Glyphs>;
  readonly records: ReadonlyArray<readonly [position: number, lookup: number]>;
}

interface Ligature {
  readonly components: ReadonlyArray<number>;
  readonly glyph: number;
}

type Body =
  | { readonly kind: "single"; readonly map: Map<number, number> }
  | { readonly kind: "multiple"; readonly map: Map<number, ReadonlyArray<number>> }
  | { readonly kind: "alternate"; readonly map: Map<number, ReadonlyArray<number>> }
  | { readonly kind: "ligature"; readonly rules: ReadonlyArray<Ligature> }
  | { readonly kind: "context"; readonly rules: ReadonlyArray<Rule> }
  | { readonly kind: "chain"; readonly rules: ReadonlyArray<Rule> };

interface Lookup {
  readonly flag: number;
  readonly markSet: number | undefined;
  readonly body: Body;
}

const TYPES = [
  undefined,
  "single",
  "multiple",
  "alternate",
  "ligature",
  "context",
  "chain",
] as const;
const EXTENSION = 7;
const MARK_SET = 0x00_10;
const IGNORES = 0x00_0e;
const MAX_NESTING = 8;

const list = (f: Sfnt, at: number, count: number): Array<number> =>
  Array.from({ length: count }, (_, i) => u16(f, at + 2 * i));

const coverageGlyphs = (f: Sfnt, at: number): Array<number> => {
  if (u16(f, at) === 1) {
    return list(f, at + 4, u16(f, at + 2));
  }

  return Array.from({ length: u16(f, at + 2) }, (_, i) => {
    const r = at + 4 + 6 * i;

    return Array.from({ length: u16(f, r + 2) - u16(f, r) + 1 }, (_, k) => u16(f, r) + k);
  }).flat();
};

/** The class of each glyph a ClassDef names; every other glyph is class 0. */
const classesOf = (f: Sfnt, at: number): Map<number, number> => {
  const found = new Map<number, number>();

  if (at === 0) {
    return found;
  }

  if (u16(f, at) === 1) {
    list(f, at + 6, u16(f, at + 4)).forEach((cls, i) => found.set(u16(f, at + 2) + i, cls));

    return found;
  }

  for (let i = 0; i < u16(f, at + 2); i++) {
    const r = at + 4 + 6 * i;

    for (let g = u16(f, r); g <= u16(f, r + 2); g++) {
      found.set(g, u16(f, r + 4));
    }
  }

  return found;
};

const parseLookups = (f: Sfnt, gsub: number, glyphCount: number) => {
  const lookupList = gsub + u16(f, gsub + 8);
  const cache = new Map<number, Lookup | undefined>();
  const classSets = new Map<string, Set<number>>();

  /** The glyphs of each class of a ClassDef (offset 0 is none: every glyph is class 0). */
  const classDef = (at: number) => {
    const found = classesOf(f, at);

    return (cls: number): Set<number> => {
      let set = classSets.get(`${at}:${cls}`);

      if (!set) {
        set = new Set(
          cls === 0
            ? Array.from({ length: glyphCount }, (_, g) => g).filter((g) => !found.has(g))
            : [...found].flatMap(([g, c]) => (c === cls ? [g] : [])),
        );
        classSets.set(`${at}:${cls}`, set);
      }

      return set;
    };
  };

  const rules = (subtable: number, chained: boolean): Array<Rule> => {
    const format = u16(f, subtable);

    const records = (at: number, count: number) =>
      Array.from(
        { length: count },
        (_, i) => [u16(f, at + 4 * i), u16(f, at + 4 * i + 2)] as const,
      );

    if (format === 3) {
      let p = subtable + 2;

      const coverages = (count: number): Array<Glyphs> => {
        const offsets = list(f, p, count);
        p += 2 * count;

        return offsets.map((o) => new Set(coverageGlyphs(f, subtable + o)));
      };
      const read = () => {
        p += 2;

        return u16(f, p - 2);
      };
      const backtrack = chained ? coverages(read()) : [];
      const count = read();
      const substitutions = chained ? 0 : read();
      const input = coverages(count);
      const lookahead = chained ? coverages(read()) : [];

      const n = chained ? read() : substitutions;

      return [{ backtrack, input, lookahead, records: records(p, n) }];
    }

    const heads = coverageGlyphs(f, subtable + u16(f, subtable + 2));
    const covered = new Set(heads);
    const defs = [0, 1, 2].map((k) => {
      const offset =
        format === 2 && (chained || k === 1) ? u16(f, subtable + (chained ? 4 + 2 * k : 4)) : 0;

      return classDef(offset === 0 ? 0 : subtable + offset);
    });
    const countAt = subtable + (chained && format === 2 ? 10 : format === 2 ? 6 : 4);
    const found: Array<Rule> = [];

    for (let s = 0, sets = u16(f, countAt); s < sets; s++) {
      const offset = u16(f, countAt + 2 + 2 * s);

      if (offset === 0) {
        continue;
      }
      const set = subtable + offset;
      const head: Glyphs =
        format === 1
          ? new Set([heads[s] ?? 0])
          : new Set([...(defs[1]?.(s) ?? [])].filter((g) => covered.has(g)));

      for (let r = 0; r < u16(f, set); r++) {
        let p = set + u16(f, set + 2 + 2 * r);

        const read = () => {
          p += 2;

          return u16(f, p - 2);
        };

        const group = (part: number, count: number): Array<Glyphs> =>
          Array.from({ length: count }, () => {
            const value = read();

            return format === 1 ? new Set([value]) : (defs[part]?.(value) ?? new Set<number>());
          });
        const backtrack = chained ? group(0, read()) : [];
        const count = read();
        const substitutions = chained ? 0 : read();
        const input = [head, ...group(1, count - 1)];
        const lookahead = chained ? group(2, read()) : [];

        const n = chained ? read() : substitutions;

        found.push({ backtrack, input, lookahead, records: records(p, n) });
      }
    }

    return found;
  };

  const body = (type: number, subtables: ReadonlyArray<number>): Body | undefined => {
    const kind = TYPES[type];

    if (kind === undefined) {
      return undefined;
    }

    if (kind === "single") {
      const map = new Map<number, number>();

      for (const s of subtables) {
        coverageGlyphs(f, s + u16(f, s + 2)).forEach((glyph, i) => {
          const to = u16(f, s) === 1 ? (glyph + i16(f, s + 4)) & 0xff_ff : u16(f, s + 6 + 2 * i);

          if (!map.has(glyph)) {
            map.set(glyph, to);
          }
        });
      }

      return { kind, map };
    }

    if (kind === "multiple" || kind === "alternate") {
      const map = new Map<number, ReadonlyArray<number>>();

      for (const s of subtables) {
        coverageGlyphs(f, s + u16(f, s + 2)).forEach((glyph, i) => {
          const at = s + u16(f, s + 6 + 2 * i);

          if (!map.has(glyph)) {
            map.set(glyph, list(f, at + 2, u16(f, at)));
          }
        });
      }

      return { kind, map };
    }

    if (kind === "ligature") {
      const ligatures: Array<Ligature> = [];

      for (const s of subtables) {
        coverageGlyphs(f, s + u16(f, s + 2)).forEach((first, i) => {
          const set = s + u16(f, s + 6 + 2 * i);

          for (let l = 0; l < u16(f, set); l++) {
            const at = set + u16(f, set + 2 + 2 * l);

            ligatures.push({
              components: [first, ...list(f, at + 4, u16(f, at + 2) - 1)],
              glyph: u16(f, at),
            });
          }
        });
      }

      return { kind, rules: ligatures };
    }

    return { kind, rules: subtables.flatMap((s) => rules(s, kind === "chain")) };
  };

  return (index: number): Lookup | undefined => {
    if (cache.has(index)) {
      return cache.get(index);
    }
    const at = lookupList + u16(f, lookupList + 2 + 2 * index);
    const flag = u16(f, at + 2);
    const count = u16(f, at + 4);
    const plain = list(f, at + 6, count).map((o) => at + o);
    const type = u16(f, at);

    // An extension lookup wraps each subtable of another type behind a 32-bit offset.
    const subtables = type === EXTENSION ? plain.map((s) => s + u32(f, s + 4)) : plain;
    const real = type === EXTENSION && plain[0] !== undefined ? u16(f, plain[0] + 2) : type;
    const wrapped = body(real, subtables);

    const found = wrapped && {
      flag,
      markSet: flag & MARK_SET ? u16(f, at + 6 + 2 * count) : undefined,
      body: wrapped,
    };
    cache.set(index, found);

    return found;
  };
};

const slotsOf = (rule: Rule) => [...rule.backtrack, ...rule.input, ...rule.lookahead];

const ranges = (ids: ReadonlyArray<number>): Array<[first: number, last: number]> => {
  const found: Array<[number, number]> = [];

  for (const id of ids) {
    const last = found.at(-1);

    if (last && id === last[1] + 1) {
      last[1] = id;
    } else {
      found.push([id, id]);
    }
  }

  return found;
};

/** A Coverage table of sorted, distinct glyph ids, in whichever format is smaller. */
const coverage = (ids: ReadonlyArray<number>): Array<number> => {
  const spans = ranges(ids);
  const w = new Writer();

  if (6 * spans.length >= 2 * ids.length) {
    w.u16(1).u16(ids.length);
    ids.forEach((id) => w.u16(id));

    return w.bytes;
  }
  w.u16(2).u16(spans.length);
  let index = 0;

  for (const [first, last] of spans) {
    w.u16(first).u16(last).u16(index);
    index += last - first + 1;
  }

  return w.bytes;
};

const tagValue = (tag: string): number =>
  tag.split("").reduce((value, char) => value * 256 + char.charCodeAt(0), 0);

const tagAt = (f: Sfnt, at: number): string =>
  String.fromCharCode(...[0, 1, 2, 3].map((k) => f.view.getUint8(at + k)));

export interface GsubTables {
  readonly gsub?: Uint8Array;
  readonly gdef?: Uint8Array;
  /** Why the lookups were left out, when the font's would not fit the cut's 16-bit offsets. */
  readonly reason?: string;
}

export interface GsubCut {
  /** Every glyph the text can come to use: the glyphs it starts with and what the lookups turn them into. */
  readonly glyphs: ReadonlySet<number>;
  /** The GSUB (and the GDEF its lookup flags lean on) for these glyphs under their new ids. */
  readonly write: (renumber: (glyph: number) => number) => GsubTables;
}

/**
 * The glyph closure of a font's default-on GSUB features over `seeds`, and a writer for the lookups cut to it.
 * A contextual rule is reached when every glyph slot of its context can hold a glyph of the closure, and then
 * the lookups it calls run on the glyphs of the slots they are called at.
 */
export const cutGsub = (
  f: Sfnt,
  seeds: Iterable<number>,
  wanted: (feature: string) => boolean,
): GsubCut => {
  const glyphs = new Set(seeds);
  const gsub = table(f, "GSUB");
  const maxp = table(f, "maxp");

  if (gsub === undefined || maxp === undefined) {
    return { glyphs, write: () => ({}) };
  }
  const lookupAt = parseLookups(f, gsub, u16(f, maxp + 4));
  const scriptList = gsub + u16(f, gsub + 4);
  const featureList = gsub + u16(f, gsub + 6);

  const featureOf = (index: number) => {
    const at = featureList + u16(f, featureList + 2 + 6 * index + 4);

    return { tag: tagAt(f, featureList + 2 + 6 * index), lookups: list(f, at + 4, u16(f, at + 2)) };
  };

  const scripts = Array.from({ length: u16(f, scriptList) }, (_, i) => {
    const at = scriptList + u16(f, scriptList + 2 + 6 * i + 4);
    const tag = tagAt(f, scriptList + 2 + 6 * i);
    const offset = u16(f, at);

    // A script may have no default language system, and so no features of its own.
    if (offset === 0) {
      return { tag, required: undefined, features: [] };
    }
    const required = u16(f, at + offset + 2);

    return {
      tag,
      required: required === 0xff_ff ? undefined : required,
      features: list(f, at + offset + 6, u16(f, at + offset + 4)),
    };
  })
    .filter((script) => script.features.length > 0 || script.required !== undefined)
    .map((script) => ({
      ...script,
      features: script.features.filter((i) => wanted(featureOf(i).tag)),
    }));

  const base = [
    ...new Set(
      scripts.flatMap((s) =>
        [...s.features, ...(s.required === undefined ? [] : [s.required])].flatMap(
          (i) => featureOf(i).lookups,
        ),
      ),
    ),
  ].sort((a, b) => a - b);
  const called = new Set<number>();

  const holds = (slot: Glyphs) => [...glyphs].some((g) => slot.has(g));

  const close = (index: number, only: Glyphs | undefined, depth: number): void => {
    const body = lookupAt(index)?.body;
    const takes = (glyph: number) => glyphs.has(glyph) && (only?.has(glyph) ?? true);

    if (!body) {
      return;
    }

    if (body.kind === "single") {
      for (const [from, to] of body.map) {
        if (takes(from)) {
          glyphs.add(to);
        }
      }
    } else if (body.kind === "multiple" || body.kind === "alternate") {
      for (const [from, to] of body.map) {
        if (takes(from)) {
          to.forEach((g) => glyphs.add(g));
        }
      }
    } else if (body.kind === "ligature") {
      for (const { components, glyph } of body.rules) {
        if (components.every((g) => glyphs.has(g)) && takes(components[0] ?? 0)) {
          glyphs.add(glyph);
        }
      }
    } else {
      for (const rule of body.rules) {
        if (!slotsOf(rule).every(holds)) {
          continue;
        }

        for (const [position, nested] of rule.records) {
          called.add(nested);
          const slot = rule.input[position];

          if (slot && depth < MAX_NESTING) {
            close(nested, new Set([...glyphs].filter((g) => slot.has(g) && takes(g))), depth + 1);
          }
        }
      }
    }
  };

  for (let before = -1; before !== glyphs.size + called.size;) {
    before = glyphs.size + called.size;

    for (const index of base) {
      close(index, undefined, 0);
    }
  }

  const within = (slot: Glyphs): Set<number> => new Set([...glyphs].filter((g) => slot.has(g)));

  const cut = new Map<number, Body>();

  for (const index of new Set([...base, ...called])) {
    const body = lookupAt(index)?.body;

    if (!body) {
      continue;
    }

    if (body.kind === "single") {
      const map = new Map([...body.map].filter(([from, to]) => glyphs.has(from) && glyphs.has(to)));

      if (map.size > 0) {
        cut.set(index, { kind: "single", map });
      }
    } else if (body.kind === "multiple" || body.kind === "alternate") {
      const map = new Map(
        [...body.map].filter(([from, to]) => glyphs.has(from) && to.every((g) => glyphs.has(g))),
      );

      if (map.size > 0) {
        cut.set(index, { kind: body.kind, map });
      }
    } else if (body.kind === "ligature") {
      const rules = body.rules.filter(
        ({ components, glyph }) => glyphs.has(glyph) && components.every((g) => glyphs.has(g)),
      );

      if (rules.length > 0) {
        cut.set(index, { kind: "ligature", rules });
      }
    } else {
      const rules = body.rules
        .filter((rule) => slotsOf(rule).every(holds))
        .map((rule) => ({
          ...rule,
          backtrack: rule.backtrack.map(within),
          input: rule.input.map(within),
          lookahead: rule.lookahead.map(within),
        }));

      if (rules.length > 0) {
        cut.set(index, { kind: body.kind, rules });
      }
    }
  }

  const kept = [...cut.keys()].sort((a, b) => a - b);
  const placed = new Map(kept.map((index, i) => [index, i]));

  const mapped = (feature: number): Array<number> =>
    [...new Set(featureOf(feature).lookups.flatMap((l) => placed.get(l) ?? []))].sort(
      (a, b) => a - b,
    );

  return {
    glyphs,
    write: (renumber) => {
      const ids = (slot: Glyphs) => [...slot].map(renumber).sort((a, b) => a - b);

      const subtables = (body: Body): Array<Array<number>> => {
        if (body.kind === "single") {
          const pairs = [...body.map]
            .map(([from, to]) => [renumber(from), renumber(to)] as const)
            .sort((a, b) => a[0] - b[0]);

          const w = new Writer()
            .u16(2)
            .u16(6 + 2 * pairs.length)
            .u16(pairs.length);
          pairs.forEach(([, to]) => w.u16(to));

          return [[...w.bytes, ...coverage(pairs.map(([from]) => from))]];
        }

        if (body.kind === "multiple" || body.kind === "alternate") {
          const entries = [...body.map]
            .map(([from, to]) => [renumber(from), to.map(renumber)] as const)
            .sort((a, b) => a[0] - b[0]);

          const w = new Writer().u16(1);
          let at = 6 + 2 * entries.length;
          w.u16(at + entries.reduce((sum, [, to]) => sum + 2 + 2 * to.length, 0)).u16(
            entries.length,
          );

          for (const [, to] of entries) {
            w.u16(at);
            at += 2 + 2 * to.length;
          }

          for (const [, to] of entries) {
            w.u16(to.length);
            to.forEach((g) => w.u16(g));
          }

          return [[...w.bytes, ...coverage(entries.map(([from]) => from))]];
        }

        if (body.kind === "ligature") {
          const byFirst = new Map<number, Array<Ligature>>();

          for (const rule of body.rules) {
            const first = renumber(rule.components[0] ?? 0);
            byFirst.set(first, [...(byFirst.get(first) ?? []), rule]);
          }
          const firsts = [...byFirst].sort((a, b) => a[0] - b[0]);

          const sets = firsts.map(([, ligatures]) => {
            const w = new Writer().u16(ligatures.length);
            let at = 2 + 2 * ligatures.length;

            const parts = ligatures.map((lig) => {
              const part = new Writer().u16(renumber(lig.glyph)).u16(lig.components.length);
              lig.components.slice(1).forEach((c) => part.u16(renumber(c)));

              return part.bytes;
            });

            for (const part of parts) {
              w.u16(at);
              at += part.length;
            }

            return [...w.bytes, ...parts.flat()];
          });

          const w = new Writer().u16(1);
          let at = 6 + 2 * sets.length;
          w.u16(at + sets.reduce((sum, set) => sum + set.length, 0)).u16(sets.length);

          for (const set of sets) {
            w.u16(at);
            at += set.length;
          }

          return [[...w.bytes, ...sets.flat(), ...coverage(firsts.map(([first]) => first))]];
        }

        return body.rules.map((rule) => {
          const slots =
            body.kind === "chain" ? [rule.backtrack, rule.input, rule.lookahead] : [rule.input];

          const records = rule.records
            .filter(([, nested]) => placed.has(nested))
            .map(([position, nested]) => [position, placed.get(nested) ?? 0] as const);

          const covers = slots.flat();
          let at = 2 + (body.kind === "chain" ? 8 : 4) + 2 * covers.length + 4 * records.length;
          const shared = new Map<string, number>();
          const tables: Array<number> = [];

          const offsets = covers.map((slot) => {
            const key = ids(slot).join(",");
            let offset = shared.get(key);

            if (offset === undefined) {
              offset = at;
              shared.set(key, at);
              const bytes = coverage(ids(slot));
              tables.push(...bytes);
              at += bytes.length;
            }

            return offset;
          });

          const w = new Writer().u16(3);
          let next = 0;

          for (const slot of slots) {
            if (body.kind === "chain") {
              w.u16(slot.length);
            } else {
              w.u16(slot.length).u16(records.length);
            }
            slot.forEach(() => w.u16(offsets[next++] ?? 0));
          }

          if (body.kind === "chain") {
            w.u16(records.length);
          }
          records.forEach(([position, nested]) => w.u16(position).u16(nested));

          return [...w.bytes, ...tables];
        });
      };

      const markSets: Array<number> = [];

      const lookupTables = kept.flatMap((index) => {
        const lookup = lookupAt(index);
        const body = cut.get(index);

        if (!lookup || !body) {
          return [];
        }
        const parts = subtables(body);
        const hasSet = lookup.markSet !== undefined;

        if (hasSet && !markSets.includes(lookup.markSet ?? 0)) {
          markSets.push(lookup.markSet ?? 0);
        }
        // The mark-attachment type in the high byte would need GDEF's attachment classes, which the cut leaves out.
        const flag = lookup.flag & 0x00_ff;
        let at = 6 + 2 * parts.length + (hasSet ? 2 : 0);

        const w = new Writer().u16(TYPES.indexOf(body.kind)).u16(flag).u16(parts.length);

        for (const part of parts) {
          w.u16(at);
          at += part.length;
        }

        if (hasSet) {
          w.u16(markSets.indexOf(lookup.markSet ?? 0));
        }

        return [{ bytes: [...w.bytes, ...parts.flat()], flag, wide: at > 0xff_ff }];
      });

      if (lookupTables.length === 0) {
        return {};
      }

      const features = new Map<string, { tag: string; lookups: Array<number> }>();

      for (const script of scripts) {
        for (const feature of [
          ...script.features,
          ...(script.required === undefined ? [] : [script.required]),
        ]) {
          const lookups = mapped(feature);
          const tag = featureOf(feature).tag;

          if (lookups.length > 0) {
            features.set(`${tag}:${lookups.join(",")}`, { tag, lookups });
          }
        }
      }
      const sortedFeatures = [...features.keys()].sort();

      const scriptTables = scripts
        .map((script) => {
          const own = [
            ...script.features,
            ...(script.required === undefined ? [] : [script.required]),
          ];

          const listed = own.flatMap((feature) => {
            const lookups = mapped(feature);
            const key = `${featureOf(feature).tag}:${lookups.join(",")}`;

            return lookups.length > 0 ? [sortedFeatures.indexOf(key)] : [];
          });
          const required =
            script.required === undefined || mapped(script.required).length === 0
              ? 0xff_ff
              : sortedFeatures.indexOf(
                  `${featureOf(script.required).tag}:${mapped(script.required).join(",")}`,
                );
          const indices = [...new Set(listed)].filter((i) => i !== required).sort((a, b) => a - b);

          return { tag: script.tag, indices, required };
        })
        .filter((script) => script.indices.length > 0 || script.required !== 0xff_ff)
        .sort((a, b) => (a.tag < b.tag ? -1 : 1));

      const scriptBytes = new Writer().u16(scriptTables.length);
      const scriptBodies: Array<number> = [];
      let scriptAt = 2 + 6 * scriptTables.length;

      for (const script of scriptTables) {
        const body = new Writer()
          .u16(4)
          .u16(0)
          .u16(0)
          .u16(script.required)
          .u16(script.indices.length);
        script.indices.forEach((i) => body.u16(i));
        scriptBytes.u32(tagValue(script.tag)).u16(scriptAt);
        scriptBodies.push(...body.bytes);
        scriptAt += body.bytes.length;
      }

      const featureBytes = new Writer().u16(sortedFeatures.length);
      const featureBodies: Array<number> = [];
      let featureAt = 2 + 6 * sortedFeatures.length;

      for (const key of sortedFeatures) {
        const feature = features.get(key);
        const body = new Writer().u16(0).u16(feature?.lookups.length ?? 0);
        feature?.lookups.forEach((l) => body.u16(l));
        featureBytes.u32(tagValue(feature?.tag ?? "    ")).u16(featureAt);
        featureBodies.push(...body.bytes);
        featureAt += body.bytes.length;
      }

      const lookupBytes = new Writer().u16(lookupTables.length);
      let lookupAtOffset = 2 + 2 * lookupTables.length;

      for (const lookup of lookupTables) {
        lookupBytes.u16(lookupAtOffset);
        lookupAtOffset += lookup.bytes.length;
      }

      if (
        lookupTables.some((l) => l.wide) ||
        lookupAtOffset > 0xff_ff ||
        scriptAt > 0xff_ff ||
        featureAt > 0xff_ff
      ) {
        return { reason: "its substitution lookups are too large for the cut to carry" };
      }

      const scriptListBytes = [...scriptBytes.bytes, ...scriptBodies];
      const featureListBytes = [...featureBytes.bytes, ...featureBodies];
      const lookupListBytes = [...lookupBytes.bytes, ...lookupTables.flatMap((l) => l.bytes)];

      const out = new Writer()
        .u16(1)
        .u16(0)
        .u16(10)
        .u16(10 + scriptListBytes.length)
        .u16(10 + scriptListBytes.length + featureListBytes.length);

      const gsubBytes = Uint8Array.from([
        ...out.bytes,
        ...scriptListBytes,
        ...featureListBytes,
        ...lookupListBytes,
      ]);

      const gdef = table(f, "GDEF");
      const needsClasses = lookupTables.some((l) => l.flag & (IGNORES | MARK_SET));

      if (gdef === undefined || !needsClasses || u16(f, gdef + 4) === 0) {
        return { gsub: gsubBytes };
      }
      const classes = classesOf(f, gdef + u16(f, gdef + 4));

      const classed = [...glyphs]
        .flatMap((g) => {
          const cls = classes.get(g);

          return cls === undefined ? [] : [[renumber(g), cls] as const];
        })
        .sort((a, b) => a[0] - b[0]);

      const defs: Array<[number, number, number]> = [];

      for (const [id, cls] of classed) {
        const last = defs.at(-1);

        if (last && last[2] === cls && last[1] + 1 === id) {
          last[1] = id;
        } else {
          defs.push([id, id, cls]);
        }
      }
      const classDef = new Writer().u16(2).u16(defs.length);
      defs.forEach(([first, last, cls]) => classDef.u16(first).u16(last).u16(cls));

      const setsAt = gdef + u16(f, gdef + 12);

      const sets = markSets.map((set) =>
        coverage(
          coverageGlyphs(f, setsAt + u32(f, setsAt + 4 + 4 * set))
            .filter((g) => glyphs.has(g))
            .map(renumber)
            .sort((a, b) => a - b),
        ),
      );

      const headerSize = sets.length > 0 ? 14 : 12;
      const marks = new Writer().u16(1).u16(sets.length);
      let offset = 4 + 4 * sets.length;

      for (const set of sets) {
        marks.u32(offset);
        offset += set.length;
      }

      const header = new Writer()
        .u16(1)
        .u16(sets.length > 0 ? 2 : 0)
        .u16(headerSize)
        .u16(0)
        .u16(0)
        .u16(0);

      if (sets.length > 0) {
        header.u16(headerSize + classDef.bytes.length);
      }

      return {
        gsub: gsubBytes,
        gdef: Uint8Array.from([
          ...header.bytes,
          ...classDef.bytes,
          ...(sets.length > 0 ? [...marks.bytes, ...sets.flat()] : []),
        ]),
      };
    },
  };
};
