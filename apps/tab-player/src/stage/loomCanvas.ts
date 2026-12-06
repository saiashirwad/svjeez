import type { BeatRange } from "@svjeez/tab";
import {
  beatAtQuarter,
  measureAtQuarter,
  visibleBeatSlice,
  visibleMeasureSlice,
} from "../doc/loom.ts";
import type {
  HarmonicRole,
  InkMode,
  LoomBeat,
  LoomMeasure,
  LoomNote,
  LoomScore,
} from "../doc/loom.ts";
import { BASE_BPM } from "../doc/score.ts";

export interface LoomMetrics {
  readonly width: number;
  readonly height: number;
  readonly seismoLeft: number;
  readonly reedX: number;
  readonly rightEdge: number;
  readonly runwayW: number;
  readonly topY: number;
  readonly strGap: number;
  readonly strY: ReadonlyArray<number>;
  readonly strGauge: ReadonlyArray<number>;
  readonly bottomY: number;
  readonly tlX: number;
  readonly tlW: number;
  readonly tlY: number;
  readonly railHitY: number;
}

const SIX_GAUGES = [0.85, 1.05, 1.3, 1.65, 2.05, 2.5] as const;

const gaugesFor = (count: number): ReadonlyArray<number> => {
  if (count === 6) {
    return SIX_GAUGES;
  }
  if (count <= 1) {
    return [1.4];
  }

  return Array.from({ length: count }, (_, i) => {
    const t = i / (count - 1);

    return Number((0.85 + t * t * 1.65).toFixed(2));
  });
};

export const computeLoomMetrics = (
  viewportWidth: number,
  viewportHeight: number,
  stringCount: number,
): LoomMetrics => {
  const strings = Math.max(1, stringCount);
  const width = Math.max(640, Math.round(viewportWidth));
  const height = Math.max(416, Math.round(viewportHeight));
  const seismoLeft = 16;
  const reedX = Math.round(width * 0.155);
  const rightEdge = width - 30;
  const runwayW = Math.max(320, rightEdge - reedX);
  const tlY = height - 44;
  const railHitY = tlY - 26;
  const headerBottom = 78;
  const staffBudget = Math.max(200, railHitY - 46 - headerBottom);
  const idealGap = strings > 1 ? Math.floor(staffBudget / (strings - 1)) : 42;
  const strGap = Math.max(36, Math.min(78, idealGap));
  const staffHeight = (strings - 1) * strGap;
  const topY = Math.max(
    headerBottom + 10,
    Math.round(headerBottom + (staffBudget - staffHeight) / 2),
  );
  const strY = Array.from({ length: strings }, (_, i) => topY + i * strGap);
  const bottomY = strY.at(-1) ?? topY;

  return {
    width,
    height,
    seismoLeft,
    reedX,
    rightEdge,
    runwayW,
    topY,
    strGap,
    strY,
    strGauge: gaugesFor(strings),
    bottomY,
    tlX: 20,
    tlW: width - 40,
    tlY,
    railHitY,
  };
};

/**
 * Elastic horizontal beat spacing inversely proportional to BPM (`PX_BEAT ∝ 1 / bpm`). Shows ~2 full 4/4 measures
 * on compact viewports and rewards wide displays with ~2.5–3+ measures of forward lookahead.
 */
export const pxPerQuarterOf = (metrics: LoomMetrics, rate: number): number => {
  const clampedRate = Math.max(0.4, Math.min(2.2, rate));
  const basePxBeat = Math.max(76, Math.min(116, metrics.runwayW / 8.0));

  return basePxBeat / clampedRate;
};

const escapeXml = (text: string): string =>
  text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

const roleColorVar = (role: HarmonicRole): string => {
  if (role === "root") {
    return "var(--s-root)";
  }
  if (role === "third") {
    return "var(--s-third)";
  }
  if (role === "ext") {
    return "var(--s-ext)";
  }

  return "var(--s-neut)";
};

const bendLabelOf = (bend: number): string => {
  if (bend === 0.25) {
    return "¼";
  }
  if (bend === 0.5) {
    return "½";
  }
  if (bend === 1) {
    return "full";
  }
  if (bend === 1.5) {
    return "1½";
  }

  return `${bend}`;
};

interface NoteVisual {
  readonly color: string;
  readonly plumeFill: string;
  readonly harmFill: string;
  readonly colored: boolean;
  readonly deg: string | undefined;
  readonly role: HarmonicRole;
}

const resolveNoteVisual = (ln: LoomNote, mode: InkMode, isNow: boolean): NoteVisual => {
  // User/agent highlight layers (`doc.layers`) override plume tint when present.
  if (ln.layerTint) {
    if (ln.layerTint.kind === "role") {
      const { role } = ln.layerTint;

      return {
        color: roleColorVar(role),
        plumeFill: `url(#plume-${role})`,
        harmFill: `url(#harm-${role})`,
        colored: role !== "neut",
        deg: mode === "scale" ? ln.scaleDegree : ln.chordDegree,
        role,
      };
    }

    return {
      color: ln.layerTint.color,
      plumeFill: `url(#plume-${ln.layerTint.key})`,
      harmFill: `url(#harm-${ln.layerTint.key})`,
      colored: true,
      deg: mode === "scale" ? ln.scaleDegree : ln.chordDegree,
      role: "root",
    };
  }

  if (mode === "clean") {
    const role: HarmonicRole = isNow ? "root" : "neut";

    return {
      color: roleColorVar(role),
      plumeFill: `url(#plume-${role})`,
      harmFill: `url(#harm-${role})`,
      colored: isNow,
      deg: undefined,
      role,
    };
  }

  if (mode === "scale") {
    const role = ln.scaleRole;

    return {
      color: roleColorVar(role),
      plumeFill: `url(#plume-${role})`,
      harmFill: `url(#harm-${role})`,
      colored: role !== "neut",
      deg: ln.scaleDegree,
      role,
    };
  }

  const role = ln.chordRole;

  return {
    color: roleColorVar(role),
    plumeFill: `url(#plume-${role})`,
    harmFill: `url(#harm-${role})`,
    colored: role !== "neut",
    deg: ln.chordDegree,
    role,
  };
};

export interface LoomRenderParams {
  readonly score: LoomScore;
  readonly metrics: LoomMetrics;
  readonly time: number;
  readonly playing: boolean;
  readonly rate: number;
  readonly loop: readonly [number, number] | null;
  readonly selection: BeatRange | null;
  readonly mode: InkMode;
  readonly amp: ReadonlyArray<number>;
  readonly ampRole: ReadonlyArray<HarmonicRole>;
  readonly seismoBuf: ReadonlyArray<Float32Array>;
}

/**
 * Renders the complete Harmonic Ink Seismograph Reed Loom SVG markup for one animation frame.
 * Virtualized over visible beats & measures so 800-measure scores stay strictly O(visible beats).
 */
export const renderLoomSvg = (params: LoomRenderParams): string => {
  const { score, metrics, time, playing, rate, loop, selection, mode, amp, ampRole, seismoBuf } =
    params;
  const { width, seismoLeft, reedX, rightEdge, runwayW, strY, strGauge, bottomY, tlX, tlW, tlY } =
    metrics;
  const strings = strY.length;
  const pxQ = pxPerQuarterOf(metrics, rate);
  const nowQ = time * (BASE_BPM / 60);
  const runwayQ = runwayW / pxQ;
  const curBeat = beatAtQuarter(score.beats, nowQ);
  const curIndex = curBeat?.index ?? -1;
  const activeChord = curBeat?.chord?.name ?? "";

  const clipTop = Math.max(8, metrics.topY - 74);
  const clipBottom = bottomY + 38;
  const jawTop = metrics.topY - 34;
  const jawBottom = bottomY + 20;
  const jawHeight = jawBottom - jawTop;
  const barTop = metrics.topY - 36;
  const mNumY = metrics.topY - 26;
  const beatTop = metrics.topY - 10;
  const chordY = metrics.topY - 48;
  const capY = metrics.topY - 51;
  const spineTop = metrics.topY - 38;

  const parts: Array<string> = [];

  // 0. Definitions: fades, borderless plume gradients, harmonic shimmer gradients, custom layer gradients, runway clip
  parts.push(`<defs>
    <linearGradient id="seismoFade" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="var(--s-bg)" stop-opacity="0.98"/>
      <stop offset="28%" stop-color="var(--s-bg)" stop-opacity="0"/>
      <stop offset="100%" stop-color="var(--s-bg)" stop-opacity="0"/>
    </linearGradient>
    <linearGradient id="rightFade" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="var(--s-bg)" stop-opacity="0"/>
      <stop offset="86%" stop-color="var(--s-bg)" stop-opacity="0"/>
      <stop offset="100%" stop-color="var(--s-bg)" stop-opacity="0.95"/>
    </linearGradient>
    <linearGradient id="plume-root" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="var(--s-root)" stop-opacity="var(--s-op-hi)"/>
      <stop offset="55%" stop-color="var(--s-root)" stop-opacity="0.11"/>
      <stop offset="100%" stop-color="var(--s-root)" stop-opacity="0.01"/>
    </linearGradient>
    <linearGradient id="plume-third" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="var(--s-third)" stop-opacity="var(--s-op-hi)"/>
      <stop offset="55%" stop-color="var(--s-third)" stop-opacity="0.11"/>
      <stop offset="100%" stop-color="var(--s-third)" stop-opacity="0.01"/>
    </linearGradient>
    <linearGradient id="plume-ext" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="var(--s-ext)" stop-opacity="var(--s-op-hi)"/>
      <stop offset="55%" stop-color="var(--s-ext)" stop-opacity="0.10"/>
      <stop offset="100%" stop-color="var(--s-ext)" stop-opacity="0.01"/>
    </linearGradient>
    <linearGradient id="plume-neut" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="var(--s-neut)" stop-opacity="var(--s-op-neut)"/>
      <stop offset="60%" stop-color="var(--s-neut)" stop-opacity="0.05"/>
      <stop offset="100%" stop-color="var(--s-neut)" stop-opacity="0.005"/>
    </linearGradient>
    <linearGradient id="harm-root" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="var(--s-root)" stop-opacity="0.05"/>
      <stop offset="28%" stop-color="var(--s-root)" stop-opacity="var(--s-op-hi)"/>
      <stop offset="100%" stop-color="var(--s-root)" stop-opacity="0.01"/>
    </linearGradient>
    <linearGradient id="harm-third" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="var(--s-third)" stop-opacity="0.05"/>
      <stop offset="28%" stop-color="var(--s-third)" stop-opacity="var(--s-op-hi)"/>
      <stop offset="100%" stop-color="var(--s-third)" stop-opacity="0.01"/>
    </linearGradient>
    <linearGradient id="harm-ext" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="var(--s-ext)" stop-opacity="0.05"/>
      <stop offset="28%" stop-color="var(--s-ext)" stop-opacity="var(--s-op-hi)"/>
      <stop offset="100%" stop-color="var(--s-ext)" stop-opacity="0.01"/>
    </linearGradient>
    <linearGradient id="harm-neut" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="var(--s-neut)" stop-opacity="0.03"/>
      <stop offset="28%" stop-color="var(--s-neut)" stop-opacity="var(--s-op-neut)"/>
      <stop offset="100%" stop-color="var(--s-neut)" stop-opacity="0.005"/>
    </linearGradient>`);

  for (const [key, color] of score.customColors) {
    const safeCol = escapeXml(color);
    parts.push(`<linearGradient id="plume-${key}" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="${safeCol}" stop-opacity="var(--s-op-hi)"/>
      <stop offset="55%" stop-color="${safeCol}" stop-opacity="0.11"/>
      <stop offset="100%" stop-color="${safeCol}" stop-opacity="0.01"/>
    </linearGradient>
    <linearGradient id="harm-${key}" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="${safeCol}" stop-opacity="0.05"/>
      <stop offset="28%" stop-color="${safeCol}" stop-opacity="var(--s-op-hi)"/>
      <stop offset="100%" stop-color="${safeCol}" stop-opacity="0.01"/>
    </linearGradient>`);
  }

  parts.push(
    `<clipPath id="rightClip">
      <rect x="${reedX - 2}" y="${clipTop}" width="${rightEdge - reedX + 2}" height="${clipBottom - clipTop}"/>
    </clipPath>
  </defs>`,
    `<g clip-path="url(#rightClip)" style="cursor:ew-resize">`,
  );

  // Selection span wash (when Shift+dragged or selected via agent)
  if (selection) {
    const first = score.beats[selection.from];
    const last = score.beats[selection.to];

    if (first && last) {
      const sL = reedX + (first.startQ - nowQ) * pxQ;
      const sR = reedX + (last.endQ - nowQ) * pxQ;
      const cl0 = Math.max(reedX, sL);
      const cl1 = Math.min(rightEdge, sR);

      if (cl1 > cl0) {
        parts.push(
          `<rect x="${cl0.toFixed(1)}" y="${jawTop}" width="${(cl1 - cl0).toFixed(1)}" height="${jawHeight}" fill="var(--s-third)" fill-opacity="0.075"/>`,
        );
      }
      if (sL >= reedX && sL <= rightEdge) {
        parts.push(
          `<line x1="${sL.toFixed(1)}" y1="${jawTop}" x2="${sL.toFixed(1)}" y2="${jawBottom}" stroke="var(--s-third)" stroke-width="1.2" stroke-opacity="0.65" stroke-dasharray="3 2.5"/>`,
        );
      }
      if (sR >= reedX && sR <= rightEdge) {
        parts.push(
          `<line x1="${sR.toFixed(1)}" y1="${jawTop}" x2="${sR.toFixed(1)}" y2="${jawBottom}" stroke="var(--s-third)" stroke-width="1.2" stroke-opacity="0.65" stroke-dasharray="3 2.5"/>`,
        );
      }
    }
  }

  // Clamped loop jaws right on the measure barlines
  if (loop) {
    const loopStartQ = loop[0] * (BASE_BPM / 60);
    const loopEndQ = loop[1] * (BASE_BPM / 60);
    const xL = reedX + (loopStartQ - nowQ) * pxQ;
    const xR = reedX + (loopEndQ - nowQ) * pxQ;
    const cl0 = Math.max(reedX, xL);
    const cl1 = Math.min(rightEdge, xR);

    if (cl1 > cl0) {
      parts.push(
        `<rect x="${cl0.toFixed(1)}" y="${jawTop}" width="${(cl1 - cl0).toFixed(1)}" height="${jawHeight}" fill="var(--s-root)" fill-opacity="0.04"/>`,
      );
    }
    if (xL >= reedX && xL <= rightEdge) {
      parts.push(
        `<path d="M ${(xL + 6).toFixed(1)} ${jawTop} H ${xL.toFixed(1)} V ${jawBottom} H ${(xL + 6).toFixed(1)}" fill="none" stroke="var(--s-root)" stroke-width="1.3" stroke-opacity="0.72"/>`,
      );
    }
    if (xR >= reedX && xR <= rightEdge) {
      parts.push(
        `<path d="M ${(xR - 6).toFixed(1)} ${jawTop} H ${xR.toFixed(1)} V ${jawBottom} H ${(xR - 6).toFixed(1)}" fill="none" stroke="var(--s-root)" stroke-width="1.3" stroke-opacity="0.72"/>`,
      );
    }
  }

  // 1. Virtualized measure barlines, bare measure numerals (7, 8, 12 — NEVER m.7), and beat hairlines
  const [mStart, mEnd] = visibleMeasureSlice(score.measures, nowQ - 0.5, nowQ + runwayQ + 1);
  const gridBottom = bottomY + 18;
  const beatNumY = bottomY + 32;

  for (let mi = mStart; mi < mEnd; mi += 1) {
    const m = score.measures[mi];

    if (!m) {
      continue;
    }
    const bx = reedX + (m.startQ - nowQ) * pxQ;

    if (bx >= reedX - 1 && bx <= rightEdge) {
      parts.push(
        `<line x1="${bx.toFixed(1)}" y1="${barTop}" x2="${bx.toFixed(1)}" y2="${gridBottom}" stroke="var(--s-ink-3)" stroke-width="1.05"/>`,
        `<text x="${(bx + 5).toFixed(1)}" y="${mNumY}" font-size="9.5" font-family="var(--mono)" font-weight="500" fill="var(--s-ink-2)" opacity="0.76">${m.index + 1}</text>`,
      );
    }

    // Internal beat ticks (2, 3, 4, ...)
    const wholeBeats = Math.ceil(m.beatsQ - 1e-4);

    for (let k = 1; k < wholeBeats; k += 1) {
      const gx = reedX + (m.startQ + k - nowQ) * pxQ;

      if (gx < reedX - 1 || gx > rightEdge) {
        continue;
      }
      parts.push(
        `<line x1="${gx.toFixed(1)}" y1="${beatTop}" x2="${gx.toFixed(1)}" y2="${gridBottom}" stroke="var(--s-grid)" stroke-width="0.8"/>`,
      );
      if (pxQ > 50) {
        parts.push(
          `<text x="${gx.toFixed(1)}" y="${beatNumY}" text-anchor="middle" font-size="8.5" font-family="var(--mono)" fill="var(--s-ink-2)" opacity="0.45">${k + 1}</text>`,
        );
      }
    }
  }

  // Final closing barline
  const finalX = reedX + (score.totalQ - nowQ) * pxQ;

  if (finalX >= reedX && finalX <= rightEdge) {
    parts.push(
      `<line x1="${finalX.toFixed(1)}" y1="${barTop}" x2="${finalX.toFixed(1)}" y2="${gridBottom}" stroke="var(--s-ink-3)" stroke-width="1.35"/>`,
    );
  }

  // 2. Virtualized visible beats: chord names above changes, strings, plumes, and carved fret digits
  const [bStart, bEnd] = visibleBeatSlice(score.beats, nowQ - 0.5, nowQ + runwayQ + 1);

  // Chord changes floating directly above the staff (y = 38)
  let lastChordX = -Infinity;

  for (let bi = bStart; bi < bEnd; bi += 1) {
    const b = score.beats[bi];

    if (!b?.chordChange) {
      continue;
    }
    const cx = reedX + (b.startQ - nowQ) * pxQ;

    if (cx < reedX + 6 || cx > rightEdge - 14 || cx - lastChordX < 38) {
      continue;
    }
    lastChordX = cx;
    parts.push(
      `<text x="${cx.toFixed(1)}" y="${chordY}" font-size="12" font-weight="600" letter-spacing="-0.015em" fill="var(--s-ink)" opacity="0.86">${escapeXml(b.chordChange)}</text>`,
    );
  }

  // 3. Six gauge-calibrated monochrome strings
  for (let s = 0; s < strings; s += 1) {
    const y = strY[s] ?? 86;
    const gauge = strGauge[s] ?? 1.2;
    const energy = amp[s] ?? 0;
    const live = energy > 0.1;
    const activeCol = mode === "clean" ? "var(--s-root)" : roleColorVar(ampRole[s] ?? "neut");
    const strokeOpacity = live
      ? (0.34 + energy * 0.52).toFixed(2)
      : (0.15 + (s / Math.max(1, strings - 1)) * 0.125).toFixed(2);

    parts.push(
      `<line x1="${reedX}" y1="${y}" x2="${rightEdge}" y2="${y}" stroke="${live ? activeCol : "var(--s-ink)"}" stroke-opacity="${strokeOpacity}" stroke-width="${gauge.toFixed(2)}"/>`,
    );
  }

  // 4. Borderless Translucent Harmonic Ink Plumes + Carved Fret Numerals
  for (let bi = bStart; bi < bEnd; bi += 1) {
    const b = score.beats[bi];

    if (!b) {
      continue;
    }
    const nextB = score.beats[bi + 1];
    const bx = reedX + (b.startQ - nowQ) * pxQ;
    const bw = b.durQ * pxQ;

    if (bx + bw < reedX - 2 || bx > rightEdge) {
      continue;
    }
    const isNow = b.index === curIndex;

    // Quiet vertical strum-rake hairline tying simultaneous notes
    if (b.notes.length > 1 && bx >= reedX - 1) {
      let minY = Infinity;
      let maxY = -Infinity;

      for (const ln of b.notes) {
        const ny = strY[ln.note.string - 1];

        if (ny !== undefined) {
          if (ny < minY) {
            minY = ny;
          }
          if (ny > maxY) {
            maxY = ny;
          }
        }
      }
      if (minY < maxY) {
        parts.push(
          `<line x1="${(bx + 2).toFixed(1)}" y1="${minY}" x2="${(bx + 2).toFixed(1)}" y2="${maxY}" stroke="var(--s-ink-3)" stroke-width="1.2"/>`,
        );
      }
    }

    for (const ln of b.notes) {
      const y = strY[ln.note.string - 1];

      if (y === undefined) {
        continue;
      }
      const sx = Math.max(reedX, bx);
      const continuesTied =
        nextB?.notes.some((nn) => nn.note.string === ln.note.string && nn.note.tied) ?? false;
      const ex = Math.min(rightEdge, bx + (continuesTied ? bw + 1 : Math.max(22, bw - 3)));

      if (ex <= reedX) {
        continue;
      }
      const w = ex - sx;
      const { note } = ln;
      const vis = resolveNoteVisual(ln, mode, isNow);
      const col = vis.color;
      const opacityAttr =
        ln.layerOpacity !== undefined ? ` opacity="${ln.layerOpacity.toFixed(2)}"` : "";

      // Plume shapes (strictly borderless translucent washes — ZERO circular note beads or stroked boxes!)
      if (note.bend !== undefined && note.bend > 0) {
        const liftScale = Math.min(1.4, metrics.strGap / 42);
        const lift = Math.round((note.bend >= 1.5 ? 32 : note.bend >= 1 ? 26 : 15) * liftScale);
        const m1 = sx + w * 0.36;
        const m2 = sx + w * 0.54;
        parts.push(
          `<path d="M ${sx.toFixed(1)} ${y} C ${m1.toFixed(1)} ${y}, ${m2.toFixed(1)} ${y - lift}, ${ex.toFixed(1)} ${y - lift} L ${ex.toFixed(1)} ${y} Z" fill="${vis.plumeFill}"${opacityAttr}/>`,
          `<path d="M ${sx.toFixed(1)} ${y} C ${m1.toFixed(1)} ${y}, ${m2.toFixed(1)} ${y - lift}, ${ex.toFixed(1)} ${y - lift}" fill="none" stroke="${col}" stroke-opacity="0.78" stroke-width="1.8" stroke-linecap="round"/>`,
        );
        if (w > 28) {
          parts.push(
            `<text x="${(ex - 2).toFixed(1)}" y="${y - lift - 4}" text-anchor="end" font-size="8.5" font-family="var(--mono)" font-weight="600" fill="${col}" opacity="0.88">${bendLabelOf(note.bend)}</text>`,
          );
        }
      } else if (note.vibrato) {
        let topP = `M ${sx.toFixed(1)} ${y - 6}`;
        let botP = "";
        let midP = `M ${sx.toFixed(1)} ${y}`;

        for (let px = sx + 7; px <= ex; px += 7) {
          const u = (px - sx) / Math.max(1, w);
          const h = (1 - u * 0.65) * 6.5;
          const wy = y + Math.sin((px - sx) * 0.45) * 3.2;
          topP += ` L ${px.toFixed(1)} ${(wy - h).toFixed(1)}`;
          botP = ` L ${px.toFixed(1)} ${(wy + h).toFixed(1)}` + botP;
          midP += ` L ${px.toFixed(1)} ${wy.toFixed(1)}`;
        }
        parts.push(
          `<path d="${topP} L ${ex.toFixed(1)} ${y}${botP} L ${sx.toFixed(1)} ${y + 6} Z" fill="${vis.plumeFill}"${opacityAttr}/>`,
          `<path d="${midP}" fill="none" stroke="${col}" stroke-opacity="0.45" stroke-width="1.3"/>`,
        );
      } else if (note.fret === "x") {
        parts.push(
          `<path d="M ${(sx + 3).toFixed(1)} ${y - 4.5} L ${(sx + 10).toFixed(1)} ${y + 4.5} M ${(sx + 10).toFixed(1)} ${y - 4.5} L ${(sx + 3).toFixed(1)} ${y + 4.5}" stroke="var(--s-ink-2)" stroke-width="1.5"/>`,
        );
      } else if (note.harmonic) {
        const halfH = isNow ? 9 : 7.8;
        parts.push(
          `<path d="M ${sx.toFixed(1)} ${y} C ${(sx + w * 0.18).toFixed(1)} ${(y - halfH).toFixed(1)}, ${(sx + w * 0.58).toFixed(1)} ${(y - halfH * 0.65).toFixed(1)}, ${ex.toFixed(1)} ${y} C ${(sx + w * 0.58).toFixed(1)} ${(y + halfH * 0.65).toFixed(1)}, ${(sx + w * 0.18).toFixed(1)} ${(y + halfH).toFixed(1)}, ${sx.toFixed(1)} ${y} Z" fill="${vis.harmFill}"${opacityAttr}/>`,
        );
      } else {
        const halfH = note.tied ? 5.2 : isNow ? 8.2 : 7.0;
        parts.push(
          `<path d="M ${sx.toFixed(1)} ${(y - halfH).toFixed(1)} C ${(sx + w * 0.24).toFixed(1)} ${(y - halfH).toFixed(1)}, ${(sx + w * 0.62).toFixed(1)} ${(y - halfH * 0.26).toFixed(1)}, ${ex.toFixed(1)} ${y} C ${(sx + w * 0.62).toFixed(1)} ${(y + halfH * 0.26).toFixed(1)}, ${(sx + w * 0.24).toFixed(1)} ${(y + halfH).toFixed(1)}, ${sx.toFixed(1)} ${(y + halfH).toFixed(1)} Z" fill="${vis.plumeFill}"${note.tied ? ' opacity="0.65"' : opacityAttr}/>`,
        );
      }

      // Legato connector (hammer-on / pull-off slur arc or dashed slide glide)
      if (note.to && nextB) {
        const nxt = nextB.notes.find((nn) => nn.note.string === note.string);

        if (nxt) {
          const nx = reedX + (nextB.startQ - nowQ) * pxQ;

          if (nx > sx + 10 && nx < rightEdge) {
            if (note.to === "slide") {
              parts.push(
                `<line x1="${(sx + 13).toFixed(1)}" y1="${y + 4}" x2="${(nx - 2).toFixed(1)}" y2="${y - 4}" stroke="${col}" stroke-opacity="0.55" stroke-width="1.2" stroke-dasharray="2.5 2"/>`,
              );
            } else {
              const mx = (sx + 10 + nx) / 2;
              const slurLbl =
                typeof note.fret === "number" && typeof nxt.note.fret === "number"
                  ? nxt.note.fret > note.fret
                    ? "h"
                    : "p"
                  : "";
              parts.push(
                `<path d="M ${(sx + 10).toFixed(1)} ${y - 8} Q ${mx.toFixed(1)} ${y - 17} ${nx.toFixed(1)} ${y - 8}" fill="none" stroke="${col}" stroke-opacity="0.5" stroke-width="1.15"/>`,
              );
              if (slurLbl !== "") {
                parts.push(
                  `<text x="${mx.toFixed(1)}" y="${y - 15}" text-anchor="middle" font-size="8" font-family="var(--mono)" fill="${col}" opacity="0.72">${slurLbl}</text>`,
                );
              }
            }
          }
        }
      }

      // Carved inline fret numeral (clean canvas cutout, zero borders!)
      if (bx >= reedX - 2 && bx < rightEdge - 12 && note.fret !== "x" && !note.tied) {
        const rawLabel = ln.layerLabel ?? (note.ghost ? `(${note.fret})` : `${note.fret}`);
        const wBox = rawLabel.length >= 3 ? 22 : rawLabel.length === 2 ? 18 : 13;
        const cxTxt = bx - 1 + wBox / 2;
        const txtFill = vis.colored ? col : "var(--s-ink)";
        const txtWeight = vis.colored || isNow ? 700 : 550;
        const txtOpacity = note.ghost ? 0.65 : (ln.layerOpacity ?? 1);

        parts.push(
          `<rect x="${(bx - 1).toFixed(1)}" y="${y - 7}" width="${wBox}" height="14" rx="3" fill="var(--s-bg)"/>`,
          `<text x="${cxTxt.toFixed(1)}" y="${y + 3.8}" text-anchor="middle" font-size="11" font-family="var(--mono)" font-weight="${txtWeight}" fill="${txtFill}" opacity="${txtOpacity.toFixed(2)}">${escapeXml(rawLabel)}</text>`,
        );
        if (note.harmonic) {
          parts.push(
            `<polygon points="${(cxTxt + wBox / 2 + 2).toFixed(1)},${y - 2.5} ${(cxTxt + wBox / 2 + 4.5).toFixed(1)},${y} ${(cxTxt + wBox / 2 + 2).toFixed(1)},${y + 2.5} ${(cxTxt + wBox / 2 - 0.5).toFixed(1)},${y}" fill="none" stroke="${col}" stroke-width="1" opacity="0.75"/>`,
          );
        }
        if (mode !== "clean" && vis.deg && vis.colored && ln.layerLabel === undefined) {
          parts.push(
            `<text x="${cxTxt.toFixed(1)}" y="${y - 9.5}" text-anchor="middle" font-size="8" font-family="var(--mono)" font-weight="650" fill="${col}" opacity="0.92">${escapeXml(vis.deg)}</text>`,
          );
        }
      }
    }
  }

  parts.push(
    `<rect x="${rightEdge - 54}" y="${metrics.topY - 40}" width="56" height="${bottomY - metrics.topY + 64}" fill="url(#rightFade)" pointer-events="none"/>`,
    `</g>`,
    `<g style="cursor:pointer"><title>Click tuning to change string tuning</title>`,
  );
  for (let s = 0; s < strings; s += 1) {
    const rawName = score.tuning[s] ?? "";
    const label = s === 0 && rawName === "E" ? "e" : rawName;
    parts.push(
      `<text x="${width - 14}" y="${(strY[s] ?? 86) + 3.5}" text-anchor="middle" font-size="10" font-family="var(--mono)" font-weight="500" fill="var(--s-ink-2)">${escapeXml(label)}</text>`,
    );
  }
  parts.push(`</g>`);

  // 5. Left-side Harmonic-Tinted Seismograph Decay Traces (compact ~15% wake -> ~82% forward runway)
  const seismoScale = Math.min(1.45, metrics.strGap / 42);
  for (let s = 0; s < strings; s += 1) {
    const y = strY[s] ?? 86;
    const buf = seismoBuf[s];
    const energy = amp[s] ?? 0;
    const live = energy > 0.08;
    const traceCol = live
      ? mode === "clean"
        ? "var(--s-root)"
        : roleColorVar(ampRole[s] ?? "neut")
      : "var(--s-ink)";

    parts.push(
      `<line x1="${seismoLeft}" y1="${y}" x2="${reedX}" y2="${y}" stroke="var(--s-grid)" stroke-width="1"/>`,
    );

    if (buf && buf.length > 1) {
      let dEnv = `M ${seismoLeft} ${y}`;
      let dLine = `M ${seismoLeft} ${y}`;
      const startIdx = Math.floor(buf.length * 0.42);
      const count = buf.length - startIdx;

      for (let k = startIdx; k < buf.length; k += 1) {
        const u = (k - startIdx) / Math.max(1, count - 1);
        const px = seismoLeft + u * (reedX - seismoLeft);
        const v = buf[k] ?? 0;
        const ampPx = Math.abs(v) * 13 * seismoScale * Math.pow(u, 0.45);
        dEnv += ` L ${px.toFixed(1)} ${(y - ampPx).toFixed(1)}`;
        dLine += ` L ${px.toFixed(1)} ${(y + v * 12.5 * seismoScale * Math.pow(u, 0.45)).toFixed(1)}`;
      }
      for (let k = buf.length - 1; k >= startIdx; k -= 1) {
        const u = (k - startIdx) / Math.max(1, count - 1);
        const px = seismoLeft + u * (reedX - seismoLeft);
        const v = buf[k] ?? 0;
        dEnv += ` L ${px.toFixed(1)} ${(y + Math.abs(v) * 13 * seismoScale * Math.pow(u, 0.45)).toFixed(1)}`;
      }
      dEnv += " Z";
      const tipY = y + (buf.at(-1) ?? 0) * 8.5 * seismoScale;
      parts.push(
        `<path d="${dEnv}" fill="${traceCol}" fill-opacity="${live ? 0.14 : 0.055}"/>`,
        `<path d="${dLine}" fill="none" stroke="${traceCol}" stroke-opacity="${live ? 0.84 : 0.3}" stroke-width="${live ? 1.4 : 1.0}"/>`,
        `<circle cx="${reedX}" cy="${tipY.toFixed(1)}" r="${live ? 3.1 : 1.9}" fill="${traceCol}" opacity="${live ? 1 : 0.42}"/>`,
      );
    }
  }
  parts.push(
    `<rect x="${seismoLeft - 2}" y="${metrics.topY - 28}" width="32" height="${bottomY - metrics.topY + 56}" fill="url(#seismoFade)" pointer-events="none"/>`,
    `<line x1="${reedX}" y1="${spineTop}" x2="${reedX}" y2="${bottomY + 22}" stroke="var(--s-root)" stroke-width="1.85"/>`,
    `<g style="cursor:pointer">
    <title>Click Pick-Reed cap to play / pause (Space)</title>
    <circle cx="${reedX}" cy="${capY}" r="11" fill="var(--s-bg)" stroke="var(--s-root)" stroke-width="${playing ? 1.4 : 1.1}" stroke-opacity="${playing ? 0.9 : 0.55}"/>
    ${
      playing
        ? `<line x1="${reedX - 2.5}" y1="${capY - 3.8}" x2="${reedX - 2.5}" y2="${capY + 3.8}" stroke="var(--s-root)" stroke-width="1.6" stroke-linecap="round"/><line x1="${reedX + 2.5}" y1="${capY - 3.8}" x2="${reedX + 2.5}" y2="${capY + 3.8}" stroke="var(--s-root)" stroke-width="1.6" stroke-linecap="round"/>`
        : `<polygon points="${reedX - 2.6},${capY - 4.2} ${reedX + 4.4},${capY} ${reedX - 2.6},${capY + 4.2}" fill="var(--s-root)"/>`
    }
    <polygon points="${reedX - 3.6},${capY + 11.5} ${reedX + 3.6},${capY + 11.5} ${reedX},${capY + 17}" fill="var(--s-root)"/>
  </g>`,
  );

  // Active chord anchored quietly just left of the Pick-Reed Cap (zero top header bar!)
  if (activeChord !== "") {
    parts.push(
      `<text x="${reedX - 18}" y="${(capY + 4.5).toFixed(1)}" text-anchor="end" font-size="14.5" font-weight="650" letter-spacing="-0.02em" fill="var(--s-ink)">${escapeXml(activeChord)}</text>`,
    );
  }

  // 7. INTEGRATED CHAPTER TIMELINE RAIL
  const totalDur = Math.max(1e-6, score.duration);
  parts.push(`<g style="cursor:ew-resize">`);

  // Pre-aggregated full-song register silhouette above the rail
  if (score.silhouette.length > 0) {
    let sil = `M ${tlX} ${tlY}`;
    const bins = score.silhouette.length;

    for (let i = 0; i < bins; i += 1) {
      const bx = tlX + (i / Math.max(1, bins - 1)) * tlW;
      const h = (score.silhouette[i] ?? 0) * 14;
      sil += ` L ${bx.toFixed(1)} ${(tlY - h).toFixed(1)}`;
    }
    sil += ` L ${tlX + tlW} ${tlY} Z`;
    parts.push(`<path d="${sil}" fill="var(--s-ink)" fill-opacity="0.06"/>`);
  }

  // Main horizontal rail hairline
  parts.push(
    `<line x1="${tlX}" y1="${tlY}" x2="${tlX + tlW}" y2="${tlY}" stroke="var(--s-border)" stroke-width="1.2"/>`,
  );

  // Selection indicator on the chapter rail
  if (selection) {
    const first = score.beats[selection.from];
    const last = score.beats[selection.to];

    if (first && last) {
      const sx0 = tlX + (first.start / totalDur) * tlW;
      const sx1 = Math.max(sx0 + 2, tlX + (last.end / totalDur) * tlW);
      parts.push(
        `<line x1="${sx0.toFixed(1)}" y1="${tlY}" x2="${sx1.toFixed(1)}" y2="${tlY}" stroke="var(--s-third)" stroke-width="3" stroke-opacity="0.65"/>`,
      );
    }
  }

  // Loop clamp brackets right on the chapter rail
  if (loop) {
    const lx0 = tlX + (loop[0] / totalDur) * tlW;
    const lx1 = tlX + (loop[1] / totalDur) * tlW;
    parts.push(
      `<line x1="${lx0.toFixed(1)}" y1="${tlY}" x2="${lx1.toFixed(1)}" y2="${tlY}" stroke="var(--s-root)" stroke-width="2.6" stroke-opacity="0.5"/>`,
      `<line x1="${lx0.toFixed(1)}" y1="${tlY - 5}" x2="${lx0.toFixed(1)}" y2="${tlY + 5}" stroke="var(--s-root)" stroke-width="1.6"/>`,
      `<line x1="${lx1.toFixed(1)}" y1="${tlY - 5}" x2="${lx1.toFixed(1)}" y2="${tlY + 5}" stroke="var(--s-root)" stroke-width="1.6"/>`,
    );
  }

  // Chapter ticks & labels (intelligently thinned so 40-section LONG_SONG never overlaps!)
  const minLabelGap = 86;
  let lastLabelX = -Infinity;

  for (const ch of score.chapters) {
    const cx0 = tlX + (ch.start / totalDur) * tlW;
    const active = time >= ch.start && time < ch.end;
    parts.push(
      `<line x1="${cx0.toFixed(1)}" y1="${tlY - 4}" x2="${cx0.toFixed(1)}" y2="${tlY + 6}" stroke="${active ? "var(--s-root)" : "var(--s-ink-3)"}" stroke-width="${active ? 1.4 : 1}"/>`,
    );
    if (cx0 - lastLabelX >= minLabelGap && cx0 < tlX + tlW - 44) {
      lastLabelX = cx0;
      const labelText = `${ch.measure} ${ch.name}`;
      parts.push(
        `<text x="${(cx0 + 5).toFixed(1)}" y="${tlY + 18}" font-size="8.8" font-family="var(--mono)" letter-spacing="0.06em" font-weight="${active ? 700 : 500}" fill="${active ? "var(--s-root)" : "var(--s-ink-2)"}" opacity="${active ? 1 : 0.72}">${escapeXml(labelText)}</text>`,
      );
    }
  }

  // Vernier playhead needle gliding across the chapter rail
  const px = tlX + Math.min(1, Math.max(0, time / totalDur)) * tlW;
  parts.push(
    `<line x1="${tlX}" y1="${tlY}" x2="${px.toFixed(1)}" y2="${tlY}" stroke="var(--s-root)" stroke-width="1.6" stroke-opacity="0.8"/>`,
    `<line x1="${px.toFixed(1)}" y1="${tlY - 8}" x2="${px.toFixed(1)}" y2="${tlY + 4}" stroke="var(--s-root)" stroke-width="2"/>`,
    `</g>`,
  );

  return parts.join("");
};

export type LoomHit =
  | { readonly kind: "reedCap" }
  | { readonly kind: "tuning" }
  | { readonly kind: "chapter"; readonly time: number; readonly quarter: number }
  | {
      readonly kind: "strings";
      readonly x: number;
      readonly y: number;
      readonly quarter: number;
      readonly beat: LoomBeat | undefined;
      readonly measure: LoomMeasure | undefined;
      readonly onEmptySpace: boolean;
    };

export const hitTestLoom = (
  svg: SVGSVGElement,
  metrics: LoomMetrics,
  score: LoomScore,
  time: number,
  rate: number,
  clientX: number,
  clientY: number,
): LoomHit => {
  const rect = svg.getBoundingClientRect();
  const x = rect.width > 0 ? ((clientX - rect.left) / rect.width) * metrics.width : 0;
  const y = rect.height > 0 ? ((clientY - rect.top) / rect.height) * metrics.height : 0;

  const capY = metrics.topY - 51;

  if (Math.abs(x - metrics.reedX) < 18 && y >= capY - 20 && y <= capY + 24) {
    return { kind: "reedCap" };
  }
  if (x >= metrics.rightEdge && y >= metrics.topY - 24 && y <= metrics.bottomY + 24) {
    return { kind: "tuning" };
  }
  if (y > metrics.railHitY) {
    const frac = Math.max(0, Math.min(0.9999, (x - metrics.tlX) / Math.max(1, metrics.tlW)));

    return { kind: "chapter", time: frac * score.duration, quarter: frac * score.totalQ };
  }

  const pxQ = pxPerQuarterOf(metrics, rate);
  const nowQ = time * (BASE_BPM / 60);
  const quarter = Math.max(0, Math.min(score.totalQ, nowQ + (x - metrics.reedX) / pxQ));
  const beat = beatAtQuarter(score.beats, quarter);
  const measure = measureAtQuarter(score.measures, quarter);
  const beatX = beat ? metrics.reedX + (beat.startQ - nowQ) * pxQ : -Infinity;
  const onEmptySpace = y < metrics.topY - 14 || Math.abs(x - beatX) > 22;

  return { kind: "strings", x, y, quarter, beat, measure, onEmptySpace };
};

/** Generates the living acoustic audio wave SVG inner markup (flat when muted, live vibrating sine when unmuted). */
export const renderAudioWaveSvg = (muted: boolean, energy: number, nowMs: number): string => {
  if (muted) {
    return `<line x1="1" y1="7" x2="23" y2="7" stroke="currentColor" stroke-width="1.2" stroke-opacity="0.55"/>`;
  }
  const amp = 2.2 + energy * 4.5;
  let d = "M 1 7";

  for (let x = 2; x <= 23; x += 1.5) {
    const env = Math.sin(((x - 1) / 22) * Math.PI);
    const y = 7 + Math.sin(nowMs * 0.025 + x * 0.65) * amp * env;
    d += ` L ${x.toFixed(1)} ${y.toFixed(1)}`;
  }

  return `<path d="${d}" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round"/>`;
};
