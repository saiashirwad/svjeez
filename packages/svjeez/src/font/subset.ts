import { i16, name, required, requiredTable, table, u16, u32 } from "./sfnt";
import type { Sfnt } from "./sfnt";
import type { Typesetter } from "./shape";
import { SceneError } from "../model/scene-error";

class Writer {
  readonly bytes: Array<number> = [];
  u16(v: number) {
    this.bytes.push((v >> 8) & 255, v & 255);

    return this;
  }
  i16(v: number) {
    return this.u16(v & 0xff_ff);
  }
  u32(v: number) {
    this.bytes.push((v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255);

    return this;
  }
  done(): Uint8Array {
    return Uint8Array.from(this.bytes);
  }
}

const search = (count: number, size: number) => {
  const power = 2 ** Math.floor(Math.log2(Math.max(1, count)));

  return { range: power * size, selector: Math.log2(power), shift: count * size - power * size };
};

type Group = [first: number, last: number, glyph: number];

const groups = (pairs: ReadonlyArray<readonly [number, number]>): Array<Group> => {
  const merged: Array<Group> = [];

  for (const [code, glyph] of [...pairs].sort((a, b) => a[0] - b[0])) {
    const last = merged.at(-1);

    if (last && code === last[1] + 1 && glyph === last[2] + code - last[0]) {
      last[1] = code;
    } else {
      merged.push([code, code, glyph]);
    }
  }

  return merged;
};

const charMap = (pairs: ReadonlyArray<readonly [number, number]>): Uint8Array => {
  const all = groups(pairs);

  const segments: Array<Group> = [
    ...groups(pairs.filter(([code]) => code < 0xff_ff)),
    [0xff_ff, 0xff_ff, 0],
  ];

  const count = segments.length;
  const { range, selector, shift } = search(count, 2);

  const bmp = new Writer()
    .u16(4)
    .u16(16 + 8 * count)
    .u16(0)
    .u16(count * 2)
    .u16(range)
    .u16(selector)
    .u16(shift);

  for (const [, last] of segments) {
    bmp.u16(last);
  }
  bmp.u16(0);

  for (const [first] of segments) {
    bmp.u16(first);
  }

  for (const [first, , glyph] of segments) {
    bmp.u16((glyph - first) & 0xff_ff);
  }

  for (let i = 0; i < count; i++) {
    bmp.u16(0);
  }

  if (all.every(([, last]) => last <= 0xff_ff)) {
    return Uint8Array.from([
      ...new Writer().u16(0).u16(1).u16(3).u16(1).u32(12).bytes,
      ...bmp.bytes,
    ]);
  }

  const full = new Writer()
    .u16(12)
    .u16(0)
    .u32(16 + 12 * all.length)
    .u32(0)
    .u32(all.length);

  for (const [first, last, glyph] of all) {
    full.u32(first).u32(last).u32(glyph);
  }
  const at = 4 + 8 * 2 + bmp.bytes.length;

  return Uint8Array.from([
    ...new Writer().u16(0).u16(2).u16(3).u16(1).u32(20).u16(3).u16(10).u32(at).bytes,
    ...bmp.bytes,
    ...full.bytes,
  ]);
};

export const kernTable = (
  pairs: ReadonlyArray<readonly [number, number, number]>,
  perSubtable = 10_000,
): Uint8Array | undefined => {
  if (pairs.length === 0) {
    return undefined;
  }
  const sorted = [...pairs].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const chunks: Array<typeof sorted> = [];

  for (let i = 0; i < sorted.length; i += perSubtable) {
    chunks.push(sorted.slice(i, i + perSubtable));
  }

  const w = new Writer().u16(0).u16(chunks.length);

  for (const chunk of chunks) {
    const { range, selector, shift } = search(chunk.length, 6);

    w.u16(0)
      .u16(14 + 6 * chunk.length)
      .u16(1)
      .u16(chunk.length)
      .u16(range)
      .u16(selector)
      .u16(shift);

    for (const [left, right, value] of chunk) {
      w.u16(left).u16(right).i16(value);
    }
  }

  return w.done();
};

const nameTable = (family: string): Uint8Array => {
  // OpenType name records store UTF-16 code units, including both surrogate halves.
  const text = family.split("").flatMap((char) => {
    const code = char.charCodeAt(0);

    return [code >> 8, code & 255];
  });

  const w = new Writer()
    .u16(0)
    .u16(1)
    .u16(18)
    .u16(3)
    .u16(1)
    .u16(0x4_09)
    .u16(1)
    .u16(text.length)
    .u16(0);

  return Uint8Array.from([...w.bytes, ...text]);
};

const checksum = (bytes: Uint8Array): number => {
  let sum = 0;

  for (let i = 0; i < bytes.length; i += 4) {
    sum =
      (sum +
        (((bytes[i] ?? 0) << 24) |
          ((bytes[i + 1] ?? 0) << 16) |
          ((bytes[i + 2] ?? 0) << 8) |
          (bytes[i + 3] ?? 0))) >>>
      0;
  }

  return sum;
};

const assemble = (tables: Map<string, Uint8Array>): Uint8Array => {
  const entries = [...tables.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const { range, selector, shift } = search(entries.length, 16);
  const header = new Writer()
    .u32(0x00_01_00_00)
    .u16(entries.length)
    .u16(range)
    .u16(selector)
    .u16(shift);
  let offset = 12 + 16 * entries.length;

  const placed = entries.map(([tag, data]) => {
    const at = offset;
    offset += (data.length + 3) & ~3;

    return { tag, data, at };
  });

  for (const { tag, data, at } of placed) {
    header.bytes.push(...tag.split("").map((c) => c.charCodeAt(0)));
    header.u32(checksum(data)).u32(at).u32(data.length);
  }

  const out = new Uint8Array(offset);
  out.set(header.done(), 0);

  for (const { data, at } of placed) {
    out.set(data, at);
  }
  const head = placed.find((t) => t.tag === "head");
  if (!head) {
    throw new SceneError("The font subset is missing its head table.");
  }
  new DataView(out.buffer).setUint32(head.at + 8, (0xb1_b0_af_ba - checksum(out)) >>> 0);

  return out;
};

const ARGS_WORDS = 0x00_01;
const ONE_SCALE = 0x00_08;
const MORE = 0x00_20;
const XY_SCALE = 0x00_40;
const TWO_BY_TWO = 0x00_80;

const componentSize = (flags: number): number =>
  4 +
  (flags & ARGS_WORDS ? 4 : 2) +
  (flags & ONE_SCALE ? 2 : flags & XY_SCALE ? 4 : flags & TWO_BY_TWO ? 8 : 0);

const glyphs = (f: Sfnt, bytes: Uint8Array) => {
  const loca = required(f, "loca");
  const glyf = required(f, "glyf");
  const long = i16(f, required(f, "head") + 50) === 1;
  const at = (g: number) => (long ? u32(f, loca + 4 * g) : 2 * u16(f, loca + 2 * g));

  return (glyph: number): Uint8Array => bytes.subarray(glyf + at(glyph), glyf + at(glyph + 1));
};

const components = (data: Uint8Array): Array<{ glyph: number; at: number }> => {
  if (data.length === 0) {
    return [];
  }
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  if (view.getInt16(0) >= 0) {
    return [];
  }
  const found: Array<{ glyph: number; at: number }> = [];

  for (let p = 10, flags = MORE; flags & MORE;) {
    flags = view.getUint16(p);
    found.push({ glyph: view.getUint16(p + 2), at: p });
    p += componentSize(flags);
  }

  return found;
};

const renumbered = (data: Uint8Array, renumber: (glyph: number) => number): Uint8Array => {
  const out = Uint8Array.from(data);

  for (const { glyph, at } of components(data)) {
    const id = renumber(glyph);
    out[at + 2] = id >> 8;
    out[at + 3] = id & 255;
  }

  return out;
};

const HINTING = ["cvt ", "fpgm", "gasp", "prep"];

interface UsedLigature {
  readonly components: ReadonlyArray<number>;
  readonly glyph: number;
}

const tagValue = (tag: string): number =>
  tag.split("").reduce((value, char) => value * 256 + char.charCodeAt(0), 0);

/** Builds a minimal OpenType GSUB v1.0 table with DFLT + latn -> liga -> LookupType 4 Format 1. */
const gsubLigatures = (ligatures: ReadonlyArray<UsedLigature>): Uint8Array | undefined => {
  if (ligatures.length === 0) {
    return undefined;
  }

  const byFirst = new Map<number, Array<UsedLigature>>();

  for (const lig of ligatures) {
    const first = lig.components[0];
    if (first === undefined) {
      throw new SceneError("A ligature needs at least one component.");
    }
    const list = byFirst.get(first) ?? [];

    list.push(lig);
    byFirst.set(first, list);
  }

  const firstGlyphs = [...byFirst.entries()].sort(([a], [b]) => a - b);

  const covOffset = 6 + 2 * firstGlyphs.length;
  const cov = new Writer().u16(1).u16(firstGlyphs.length);

  for (const [g] of firstGlyphs) {
    cov.u16(g);
  }

  const sets: Array<Uint8Array> = firstGlyphs.map(([, ligatures]) => {
    const entries = [...ligatures].sort((a, b) => b.components.length - a.components.length);

    const set = new Writer().u16(entries.length);
    let ligOffset = 2 + 2 * entries.length;
    const body: Array<number> = [];

    for (const entry of entries) {
      set.u16(ligOffset);

      const ligW = new Writer().u16(entry.glyph).u16(entry.components.length);

      for (const comp of entry.components.slice(1)) {
        ligW.u16(comp);
      }
      body.push(...ligW.bytes);
      ligOffset += ligW.bytes.length;
    }

    return Uint8Array.from([...set.bytes, ...body]);
  });

  const subtable = new Writer().u16(1).u16(covOffset).u16(firstGlyphs.length);
  let setOffset = covOffset + cov.bytes.length;

  for (const set of sets) {
    subtable.u16(setOffset);
    setOffset += set.length;
  }

  subtable.bytes.push(...cov.bytes);

  for (const set of sets) {
    subtable.bytes.push(...set);
  }

  const scriptList = new Writer()
    .u16(2)
    .u32(tagValue("DFLT"))
    .u16(14)
    .u32(tagValue("latn"))
    .u16(14)
    .u16(4)
    .u16(0)
    .u16(0)
    .u16(0xff_ff)
    .u16(1)
    .u16(0);

  const featureList = new Writer().u16(1).u32(tagValue("liga")).u16(8).u16(0).u16(1).u16(0);

  const lookupList = new Writer().u16(1).u16(4).u16(4).u16(0).u16(1).u16(8);

  lookupList.bytes.push(...subtable.bytes);

  const scriptOffset = 10;
  const featureOffset = scriptOffset + scriptList.bytes.length;
  const lookupOffset = featureOffset + featureList.bytes.length;

  const gsub = new Writer().u16(1).u16(0).u16(scriptOffset).u16(featureOffset).u16(lookupOffset);

  gsub.bytes.push(...scriptList.bytes, ...featureList.bytes, ...lookupList.bytes);

  return gsub.done();
};

export interface SubsetOutcome {
  readonly bytes?: Uint8Array;
  readonly reason?: string;
  /** Set when the cut leaves out OpenType lookups (contextual alternates, mark positioning) that the text could meet. */
  readonly dropped?: string;
}

export const subsetWithReason = (
  bytes: Uint8Array,
  f: Sfnt,
  typesetter: Typesetter,
  texts: ReadonlyArray<string>,
  layout = true,
): SubsetOutcome => {
  // cmap and shaping operate on code points rather than grapheme clusters.
  const runs = texts.map((text) => Array.from(text, typesetter.glyph));
  const dropped = layout && typesetter.beyond(runs);

  const shaped = layout ? texts.map((text) => typesetter.layoutGlyphs(text)) : [];
  const usedLigatures = new Map<string, UsedLigature>();

  for (const line of shaped) {
    for (const placed of line) {
      const chars = Array.from(placed.chars);

      if (chars.length <= 1) {
        continue;
      }
      const components = chars.map(typesetter.glyph);

      if (components.some((g) => g === 0) || placed.glyph === 0) {
        continue;
      }
      const key = `${components.join(",")}:${placed.glyph}`;

      if (!usedLigatures.has(key)) {
        usedLigatures.set(key, { components, glyph: placed.glyph });
      }
    }
  }

  const mapped = [...new Set(texts.flatMap((text) => Array.from(text)))]
    .flatMap((char) => {
      const glyph = typesetter.glyph(char);
      const code = char.codePointAt(0);

      return glyph === 0 || code === undefined ? [] : [[code, glyph] as const];
    })
    .sort((a, b) => a[0] - b[0]);

  const outline = glyphs(f, bytes);
  const order = [0];
  const ids = new Map([[0, 0]]);

  const keep = (glyph: number) => {
    if (ids.has(glyph)) {
      return;
    }
    ids.set(glyph, order.length);
    order.push(glyph);
  };

  for (const [, glyph] of mapped) {
    keep(glyph);
  }

  for (const lig of usedLigatures.values()) {
    for (const comp of lig.components) {
      keep(comp);
    }
    keep(lig.glyph);
  }

  // Array iteration also visits components appended by keep().
  for (const parent of order) {
    for (const { glyph } of components(outline(parent))) {
      keep(glyph);
    }
  }

  const renumber = (glyph: number) => {
    const id = ids.get(glyph);
    if (id === undefined) {
      throw new SceneError(`The font subset is missing glyph ${glyph}.`);
    }
    return id;
  };
  const glyf: Array<number> = [];
  const offsets: Array<number> = [];

  for (const glyph of order) {
    offsets.push(glyf.length);
    glyf.push(...renumbered(outline(glyph), renumber));

    if (glyf.length % 2) {
      glyf.push(0);
    }
  }

  offsets.push(glyf.length);
  const short = glyf.length < 0x2_00_00;
  const loca = new Writer();

  for (const offset of offsets) {
    if (short) {
      loca.u16(offset / 2);
    } else {
      loca.u32(offset);
    }
  }

  const hmtx = required(f, "hmtx");
  const metrics = u16(f, required(f, "hhea") + 34);
  const advance = (glyph: number) => u16(f, hmtx + 4 * Math.min(glyph, metrics - 1));

  const bearing = (glyph: number) =>
    glyph < metrics
      ? i16(f, hmtx + 4 * glyph + 2)
      : i16(f, hmtx + 4 * metrics + 2 * (glyph - metrics));

  let long = order.length;

  while (long > 1) {
    const last = order[long - 1];
    const previous = order[long - 2];
    if (last === undefined || previous === undefined || advance(last) !== advance(previous)) {
      break;
    }
    long--;
  }
  const widths = new Writer();

  order.forEach((glyph, i) => {
    if (i < long) {
      widths.u16(advance(glyph));
    }
    widths.i16(bearing(glyph));
  });

  const copy = (tag: string): Uint8Array => {
    const { offset, length } = requiredTable(f, tag);

    return Uint8Array.from(bytes.subarray(offset, offset + length));
  };

  const head = copy("head");
  new DataView(head.buffer).setUint32(8, 0);
  new DataView(head.buffer).setInt16(50, short ? 0 : 1);
  const hhea = copy("hhea");
  new DataView(hhea.buffer).setUint16(34, long);
  const maxp = copy("maxp");
  new DataView(maxp.buffer).setUint16(4, order.length);

  const tables = new Map<string, Uint8Array>([
    ["head", head],
    ["hhea", hhea],
    ["maxp", maxp],
    ["name", nameTable(name(f, 16, 1) ?? "Subset")],
    ["cmap", charMap(mapped.map(([code, glyph]) => [code, renumber(glyph)]))],
    ["glyf", Uint8Array.from(glyf)],
    ["loca", loca.done()],
    ["hmtx", widths.done()],
  ]);

  for (const tag of ["OS/2", ...HINTING]) {
    if (table(f, tag) !== undefined) {
      tables.set(tag, copy(tag));
    }
  }

  if (table(f, "post") !== undefined) {
    const post = copy("post").slice(0, 32);
    new DataView(post.buffer).setUint32(0, 0x00_03_00_00);
    tables.set("post", post);
  }

  const gsub = gsubLigatures(
    [...usedLigatures.values()].map((lig) => ({
      components: lig.components.map(renumber),
      glyph: renumber(lig.glyph),
    })),
  );

  if (gsub) {
    tables.set("GSUB", gsub);
  }

  const pairs = new Map<number, readonly [number, number, number]>();

  const addPairs = (run: ReadonlyArray<number>) => {
    for (let i = 0; i + 1 < run.length; i++) {
      const left = run[i];
      const right = run[i + 1];
      if (left === undefined || right === undefined) {
        continue;
      }

      if (!ids.has(left) || !ids.has(right)) {
        continue;
      }
      const value = typesetter.kern(left, right);

      if (value !== 0) {
        pairs.set(left * 65_536 + right, [renumber(left), renumber(right), value]);
      }
    }
  };

  for (const run of runs) {
    addPairs(run);
  }

  for (const line of shaped) {
    addPairs(line.map((placed) => placed.glyph));
  }

  const kern = kernTable([...pairs.values()]);

  if (kern) {
    tables.set("kern", kern);
  }

  return {
    bytes: assemble(tables),
    ...(dropped && {
      dropped:
        "its contextual alternates and mark positioning are left out, so the text draws as svjeez measured it",
    }),
  };
};
