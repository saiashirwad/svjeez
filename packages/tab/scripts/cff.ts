/**
 * A minimal reader for OpenType fonts with CFF outlines (Bravura is one), which svjeez's font() cannot draw yet.
 * It reads the cmap, hmtx and Type 2 charstrings, and returns each glyph as an SVG path in font units, y up.
 */

type Table = { readonly offset: number; readonly length: number };
type Index = ReadonlyArray<readonly [number, number]>;

export interface Outline {
  /** An SVG path of M, L, C and Z in font units, y up. */
  readonly d: string;
  readonly advance: number;
}

export interface Cff {
  readonly unitsPerEm: number;
  readonly outline: (codepoint: number) => Outline;
}

const r = (n: number) => Math.round(n * 100) / 100;

/** The number added to a subroutine's index, by how many there are. */
const bias = (count: number) => (count < 1240 ? 107 : count < 33_900 ? 1131 : 32_768);

export const cffOf = (bytes: Uint8Array): Cff => {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tables = new Map<string, Table>();

  for (let i = 0; i < view.getUint16(4); i++) {
    const at = 12 + 16 * i;
    const tag = String.fromCharCode(...bytes.subarray(at, at + 4));
    tables.set(tag, { offset: view.getUint32(at + 8), length: view.getUint32(at + 12) });
  }
  const table = (tag: string) => {
    const found = tables.get(tag);

    if (!found) {
      throw new Error(`The font has no ${tag} table.`);
    }

    return found.offset;
  };

  const unitsPerEm = view.getUint16(table("head") + 18);
  const hmtx = table("hmtx");
  const metrics = view.getUint16(table("hhea") + 34);

  /** The glyph a codepoint maps to, from a format 4 or 12 cmap subtable. */
  const glyphOf = (codepoint: number) => {
    const cmap = table("cmap");

    for (let i = 0; i < view.getUint16(cmap + 2); i++) {
      const sub = cmap + view.getUint32(cmap + 4 + 8 * i + 4);
      const format = view.getUint16(sub);

      if (format === 12) {
        for (let g = 0; g < view.getUint32(sub + 12); g++) {
          const at = sub + 16 + 12 * g;
          const first = view.getUint32(at);

          if (codepoint >= first && codepoint <= view.getUint32(at + 4)) {
            return view.getUint32(at + 8) + codepoint - first;
          }
        }
      }

      if (format === 4) {
        const count = view.getUint16(sub + 6) / 2;
        const ends = sub + 14;
        const starts = ends + 2 * count + 2;
        const deltas = starts + 2 * count;
        const ranges = deltas + 2 * count;

        for (let s = 0; s < count; s++) {
          if (
            codepoint > view.getUint16(ends + 2 * s) ||
            codepoint < view.getUint16(starts + 2 * s)
          ) {
            continue;
          }
          const range = view.getUint16(ranges + 2 * s);
          const delta = view.getUint16(deltas + 2 * s);

          if (range === 0) {
            return (codepoint + delta) & 0xff_ff;
          }
          const g = view.getUint16(
            ranges + 2 * s + range + 2 * (codepoint - view.getUint16(starts + 2 * s)),
          );

          return g === 0 ? 0 : (g + delta) & 0xff_ff;
        }
      }
    }

    throw new Error(`The font has no glyph for U+${codepoint.toString(16).toUpperCase()}.`);
  };

  const cff = table("CFF ");
  const indexAt = (at: number) => {
    const count = view.getUint16(at);

    if (count === 0) {
      return { items: [] satisfies Index, end: at + 2 };
    }
    const size = view.getUint8(at + 2);
    const offsets = Array.from({ length: count + 1 }, (_, i) => {
      let n = 0;

      for (let b = 0; b < size; b++) {
        n = n * 256 + view.getUint8(at + 3 + i * size + b);
      }

      return n;
    });
    const base = at + 3 + (count + 1) * size - 1;

    return {
      items: offsets.slice(0, -1).map((o, i) => [base + o, base + (offsets[i + 1] ?? o)] as const),
      end: base + (offsets.at(-1) ?? 1),
    };
  };

  /** A DICT as operator to operands. */
  const dictOf = (from: number, to: number) => {
    const dict = new Map<number, Array<number>>();
    let operands: Array<number> = [];

    for (let at = from; at < to;) {
      const b = view.getUint8(at++);

      if (b <= 21) {
        const op = b === 12 ? 1200 + view.getUint8(at++) : b;
        dict.set(op, operands);
        operands = [];
      } else if (b === 28) {
        operands.push(view.getInt16(at));
        at += 2;
      } else if (b === 29) {
        operands.push(view.getInt32(at));
        at += 4;
      } else if (b === 30) {
        let text = "";

        for (let done = false; !done;) {
          const byte = view.getUint8(at++);

          for (const nibble of [byte >> 4, byte & 15]) {
            if (nibble === 15) {
              done = true;
              break;
            }
            text += nibble < 10 ? nibble : [".", "E", "E-", "", "-"][nibble - 10];
          }
        }
        operands.push(Number(text));
      } else if (b >= 32 && b <= 246) {
        operands.push(b - 139);
      } else if (b >= 247 && b <= 250) {
        operands.push((b - 247) * 256 + view.getUint8(at++) + 108);
      } else if (b >= 251 && b <= 254) {
        operands.push(-(b - 251) * 256 - view.getUint8(at++) - 108);
      }
    }

    return dict;
  };

  const header = view.getUint8(cff + 2);
  const names = indexAt(cff + header);
  const topIndex = indexAt(names.end);
  const strings = indexAt(topIndex.end);
  const globals = indexAt(strings.end);
  const [topFrom, topTo] = topIndex.items[0] ?? [0, 0];
  const top = dictOf(topFrom, topTo);
  const charStrings = indexAt(cff + (top.get(17)?.[0] ?? 0)).items;
  const [privateSize = 0, privateOffset = 0] = top.get(18) ?? [];
  const priv = dictOf(cff + privateOffset, cff + privateOffset + privateSize);
  const locals = priv.has(19) ? indexAt(cff + privateOffset + (priv.get(19)?.[0] ?? 0)).items : [];

  /** Runs a Type 2 charstring and returns its outline in font units, y up. */
  const charstring = (glyph: number) => {
    const [from = 0, to = 0] = charStrings[glyph] ?? [];
    const out: Array<string> = [];
    const stack: Array<number> = [];
    let x = 0;
    let y = 0;
    let stems = 0;
    let open = false;
    let done = false;

    const move = (dx: number, dy: number) => {
      if (open) {
        out.push("Z");
      }
      x += dx;
      y += dy;
      out.push(`M${r(x)} ${r(y)}`);
      open = true;
    };
    const line = (dx: number, dy: number) => {
      x += dx;
      y += dy;
      out.push(`L${r(x)} ${r(y)}`);
    };
    const curve = (...v: ReadonlyArray<number>) => {
      const x1 = x + (v[0] ?? 0);
      const y1 = y + (v[1] ?? 0);
      const x2 = x1 + (v[2] ?? 0);
      const y2 = y1 + (v[3] ?? 0);
      x = x2 + (v[4] ?? 0);
      y = y2 + (v[5] ?? 0);
      out.push(`C${r(x1)} ${r(y1)} ${r(x2)} ${r(y2)} ${r(x)} ${r(y)}`);
    };
    /** Arguments at the bottom of the stack, first; a leading odd one is the width. */
    const take = (wanted: (n: number) => boolean) => {
      if (!wanted(stack.length)) {
        stack.shift();
      }
    };

    const run = (start: number, end: number, depth: number) => {
      for (let at = start; at < end && !done;) {
        const b = view.getUint8(at++);

        if (b >= 32 || b === 28) {
          if (b === 28) {
            stack.push(view.getInt16(at));
            at += 2;
          } else if (b <= 246) {
            stack.push(b - 139);
          } else if (b <= 250) {
            stack.push((b - 247) * 256 + view.getUint8(at++) + 108);
          } else if (b <= 254) {
            stack.push(-(b - 251) * 256 - view.getUint8(at++) - 108);
          } else {
            stack.push(view.getInt32(at) / 65_536);
            at += 4;
          }
          continue;
        }

        if (b === 1 || b === 3 || b === 18 || b === 23) {
          take((n) => n % 2 === 0);
          stems += stack.length / 2;
          stack.length = 0;
        } else if (b === 19 || b === 20) {
          take((n) => n % 2 === 0);
          stems += stack.length / 2;
          stack.length = 0;
          at += Math.ceil(stems / 8);
        } else if (b === 21) {
          take((n) => n === 2);
          move(stack[0] ?? 0, stack[1] ?? 0);
          stack.length = 0;
        } else if (b === 22) {
          take((n) => n === 1);
          move(stack[0] ?? 0, 0);
          stack.length = 0;
        } else if (b === 4) {
          take((n) => n === 1);
          move(0, stack[0] ?? 0);
          stack.length = 0;
        } else if (b === 5) {
          for (let i = 0; i + 1 < stack.length; i += 2) {
            line(stack[i] ?? 0, stack[i + 1] ?? 0);
          }
          stack.length = 0;
        } else if (b === 6 || b === 7) {
          stack.forEach((d, i) => ((i % 2 === 0) === (b === 6) ? line(d, 0) : line(0, d)));
          stack.length = 0;
        } else if (b === 8) {
          for (let i = 0; i + 5 < stack.length; i += 6) {
            curve(...stack.slice(i, i + 6));
          }
          stack.length = 0;
        } else if (b === 24) {
          let i = 0;

          for (; i + 7 < stack.length; i += 6) {
            curve(...stack.slice(i, i + 6));
          }
          line(stack[i] ?? 0, stack[i + 1] ?? 0);
          stack.length = 0;
        } else if (b === 25) {
          let i = 0;

          for (; i + 7 < stack.length; i += 2) {
            line(stack[i] ?? 0, stack[i + 1] ?? 0);
          }
          curve(...stack.slice(i, i + 6));
          stack.length = 0;
        } else if (b === 26) {
          let dx = stack.length % 2 === 1 ? (stack.shift() ?? 0) : 0;

          for (let i = 0; i + 3 < stack.length; i += 4) {
            curve(dx, stack[i] ?? 0, stack[i + 1] ?? 0, stack[i + 2] ?? 0, 0, stack[i + 3] ?? 0);
            dx = 0;
          }
          stack.length = 0;
        } else if (b === 27) {
          let dy = stack.length % 2 === 1 ? (stack.shift() ?? 0) : 0;

          for (let i = 0; i + 3 < stack.length; i += 4) {
            curve(stack[i] ?? 0, dy, stack[i + 1] ?? 0, stack[i + 2] ?? 0, stack[i + 3] ?? 0, 0);
            dy = 0;
          }
          stack.length = 0;
        } else if (b === 30 || b === 31) {
          // Alternating horizontal and vertical starts; the last curve may carry one extra coordinate.
          let horizontal = b === 31;

          for (let i = 0; i + 3 < stack.length; i += 4) {
            const extra = stack.length - i === 5 ? (stack[i + 4] ?? 0) : 0;
            const [a = 0, c = 0, d = 0, e = 0] = stack.slice(i, i + 4);

            if (horizontal) {
              curve(a, 0, c, d, extra, e);
            } else {
              curve(0, a, c, d, e, extra);
            }
            horizontal = !horizontal;
          }
          stack.length = 0;
        } else if (b === 10 || b === 29) {
          const subrs = b === 10 ? locals : globals.items;
          const [from = 0, to = 0] = subrs[(stack.pop() ?? 0) + bias(subrs.length)] ?? [];

          if (depth < 10) {
            run(from, to, depth + 1);
          }
        } else if (b === 11) {
          return;
        } else if (b === 14) {
          done = true;
        } else if (b === 12) {
          const op = view.getUint8(at++);
          const s = stack;

          if (op === 34) {
            curve(s[0] ?? 0, 0, s[1] ?? 0, s[2] ?? 0, s[3] ?? 0, 0);
            curve(s[4] ?? 0, 0, s[5] ?? 0, -(s[2] ?? 0), s[6] ?? 0, 0);
          } else if (op === 35) {
            curve(...s.slice(0, 6));
            curve(...s.slice(6, 12));
          } else if (op === 36) {
            curve(s[0] ?? 0, s[1] ?? 0, s[2] ?? 0, s[3] ?? 0, s[4] ?? 0, 0);
            curve(
              s[5] ?? 0,
              0,
              s[6] ?? 0,
              s[7] ?? 0,
              s[8] ?? 0,
              -((s[1] ?? 0) + (s[3] ?? 0) + (s[7] ?? 0)),
            );
          } else if (op === 37) {
            const dx = [0, 1, 2, 3, 4, 6, 8, 10].reduce((a, i) => a + (s[i] ?? 0), 0);
            const dy = [1, 3, 5, 7, 9].reduce((a, i) => a + (s[i] ?? 0), 0);
            const horizontal = Math.abs(dx) > Math.abs(dy);
            curve(...s.slice(0, 6));
            curve(
              s[6] ?? 0,
              s[7] ?? 0,
              s[8] ?? 0,
              s[9] ?? 0,
              horizontal ? (s[10] ?? 0) : -dx,
              horizontal ? -dy : (s[10] ?? 0),
            );
          }
          stack.length = 0;
        }
      }
    };

    run(from, to, 0);

    return open ? [...out, "Z"].join("") : "";
  };

  return {
    unitsPerEm,
    outline: (codepoint) => {
      const glyph = glyphOf(codepoint);
      const advance = view.getUint16(hmtx + 4 * Math.min(glyph, metrics - 1));

      return { d: charstring(glyph), advance };
    },
  };
};
