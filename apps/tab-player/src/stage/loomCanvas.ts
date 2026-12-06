import type { BeatRange } from "@svjeez/tab";
import {
  beatAtQuarter,
  measureAtQuarter,
  visibleBeatSlice,
  visibleMeasureSlice,
  visibleShapeSlice,
} from "../doc/loom.ts";
import type {
  HarmonicRole,
  InkMode,
  LoomBeat,
  LoomMeasure,
  LoomNote,
  LoomScore,
  LoomShape,
} from "../doc/loom.ts";
import { BASE_BPM } from "../doc/score.ts";

export interface LoomMetrics {
  readonly width: number;
  readonly height: number;
  /** Optical reading scale applied to the SVG viewBox so large displays stay legible from playing distance. */
  readonly scale: number;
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
const SINGLE_INLAY_FRETS = new Set([3, 5, 7, 9, 15, 17, 19, 21]);

const buildFretWires = (baseFret: number, span: number, targetW: number): ReadonlyArray<number> => {
  const d0 = 1 - 2 ** (-(baseFret - 1) / 12);
  const raw: Array<number> = [];

  for (let i = 0; i <= span; i += 1) {
    raw.push(1 - 2 ** (-(baseFret - 1 + i) / 12) - d0);
  }
  const rawTotal = raw.at(-1) ?? 1;
  const scale = rawTotal > 0 ? targetW / rawTotal : 1;

  return raw.map((w) => w * scale);
};

const fretDotX = (gridX0: number, wires: ReadonlyArray<number>, idx: number): number => {
  const clamped = Math.max(0, Math.min(wires.length - 2, idx));
  const left = wires[clamped] ?? 0;
  const right = wires[clamped + 1] ?? left;

  return gridX0 + left + (right - left) * 0.54;
};

interface PlacedShapeNode {
  readonly x: number;
  readonly y: number;
  readonly string: number;
  readonly fret: number;
  readonly color: string;
  readonly extReach: boolean;
}

const appendFretInlays = (
  parts: Array<string>,
  gridX0: number,
  wires: ReadonlyArray<number>,
  baseFret: number,
  span: number,
  strY: ReadonlyArray<number>,
  yMin: number,
  yMax: number,
  tint: string,
  opacity: number,
): void => {
  const count = strY.length;

  if (count < 2) {
    return;
  }
  const midLo = Math.floor((count - 1) / 2);
  const midHi = Math.ceil((count - 1) / 2);
  const midY = ((strY[midLo] ?? 0) + (strY[midHi] ?? 0)) / 2;
  const hiY = count >= 5 ? ((strY[1] ?? 0) + (strY[2] ?? 0)) / 2 : midY;
  const loY = count >= 5 ? ((strY[count - 3] ?? 0) + (strY[count - 2] ?? 0)) / 2 : midY;
  const fillOp = (0.16 * opacity).toFixed(2);

  for (let i = 0; i < span; i += 1) {
    const fret = baseFret + i;
    const left = wires[i] ?? 0;
    const right = wires[i + 1] ?? left;
    const cx = (gridX0 + (left + right) / 2).toFixed(1);

    if ((fret === 12 || fret === 24) && count >= 5) {
      if (hiY > yMin + 5 && hiY < yMax - 5) {
        parts.push(
          `<circle cx="${cx}" cy="${hiY.toFixed(1)}" r="3.1" fill="${tint}" fill-opacity="${fillOp}"/>`,
        );
      }
      if (loY > yMin + 5 && loY < yMax - 5) {
        parts.push(
          `<circle cx="${cx}" cy="${loY.toFixed(1)}" r="3.1" fill="${tint}" fill-opacity="${fillOp}"/>`,
        );
      }
    } else if (SINGLE_INLAY_FRETS.has(fret) && midY > yMin + 5 && midY < yMax - 5) {
      parts.push(
        `<circle cx="${cx}" cy="${midY.toFixed(1)}" r="3.3" fill="${tint}" fill-opacity="${fillOp}"/>`,
      );
    }
  }
};

const appendFretFooterNums = (
  parts: Array<string>,
  gridX0: number,
  wires: ReadonlyArray<number>,
  baseFret: number,
  span: number,
  yMax: number,
  tint: string,
  opacity: number,
): void => {
  const numY = (yMax + 9.5).toFixed(1);
  const numOp = (0.55 * opacity).toFixed(2);

  for (let i = 0; i < span; i += 1) {
    const left = wires[i] ?? 0;
    const right = wires[i + 1] ?? left;

    if (right - left >= 13) {
      const cx = (gridX0 + (left + right) / 2).toFixed(1);
      parts.push(
        `<text x="${cx}" y="${numY}" text-anchor="middle" font-size="7" font-family="var(--mono)" fill="${tint}" opacity="${numOp}">${baseFret + i}</text>`,
      );
    }
  }
};

const appendChordLinks = (
  parts: Array<string>,
  nodes: ReadonlyArray<PlacedShapeNode>,
  accentColor: string,
): void => {
  if (nodes.length < 2) {
    return;
  }
  const sorted = [...nodes].sort((a, b) => a.string - b.string);

  for (let i = 0; i < sorted.length - 1; i += 1) {
    const a = sorted[i];
    const b = sorted[i + 1];

    if (!a || !b) {
      continue;
    }
    if (b.string - a.string > 1) {
      parts.push(
        `<line x1="${a.x.toFixed(1)}" y1="${a.y}" x2="${b.x.toFixed(1)}" y2="${b.y}" stroke="var(--s-ink-2)" stroke-opacity="0.42" stroke-width="1.2" stroke-dasharray="2.5 3"/>`,
      );
    } else {
      parts.push(
        `<line x1="${a.x.toFixed(1)}" y1="${a.y}" x2="${b.x.toFixed(1)}" y2="${b.y}" stroke="var(--s-ink)" stroke-opacity="0.14" stroke-width="8" stroke-linecap="round"/>`,
        `<line x1="${a.x.toFixed(1)}" y1="${a.y}" x2="${b.x.toFixed(1)}" y2="${b.y}" stroke="${accentColor}" stroke-opacity="0.42" stroke-width="1.35" stroke-linecap="round"/>`,
      );
    }
  }
};

const renderShapeBoxes = (
  parts: Array<string>,
  shapes: ReadonlyArray<LoomShape>,
  beats: ReadonlyArray<LoomBeat>,
  strY: ReadonlyArray<number>,
  mode: InkMode,
  leftEdge: number,
  reedX: number,
  rightEdge: number,
  nowQ: number,
  pxQ: number,
  pastQ: number,
  runwayQ: number,
  renderedChordBeats: Set<number>,
  sweepBeatGroups: Map<number, number>,
): void => {
  const [sStart, sEnd] = visibleShapeSlice(shapes, nowQ - pastQ - 2, nowQ + runwayQ + 2);
  const firstIdx = Math.max(0, sStart - 1);
  let prevChordNodes: ReadonlyArray<PlacedShapeNode> | undefined;

  for (let si = firstIdx; si < sEnd; si += 1) {
    const shape = shapes[si];

    if (!shape) {
      continue;
    }
    const nextShape = shapes[si + 1];
    const ys: Array<number> = [];

    for (const p of shape.points) {
      const py = strY[p.string - 1];

      if (py !== undefined) {
        ys.push(py);
      }
    }
    if (ys.length === 0) {
      continue;
    }
    const yMin = Math.min(...ys) - 13;
    const yMax = Math.max(...ys) + 10;

    if (shape.kind === "sweep") {
      for (let bi = shape.firstBeat; bi <= shape.lastBeat; bi += 1) {
        sweepBeatGroups.set(bi, si);
      }
      const xFirst = reedX + (shape.startQ - nowQ) * pxQ;
      const xLast = reedX + (shape.endQ - nowQ) * pxQ;
      const boxLeft = xFirst - 4;
      const rawRight = xLast + 18;
      const afterBeat = beats[shape.lastBeat + 1];
      const nextOccupiedQ =
        afterBeat && afterBeat.notes.length > 0 ? afterBeat.startQ : nextShape?.startQ;
      const maxRight =
        nextOccupiedQ !== undefined ? reedX + (nextOccupiedQ - nowQ) * pxQ - 6 : rawRight;
      const boxRight = Math.max(boxLeft + 52, Math.min(rawRight, maxRight));
      const boxW = boxRight - boxLeft;

      if (boxRight < leftEdge - 20 || boxLeft > rightEdge + 20) {
        continue;
      }
      const dim = boxRight < reedX ? 0.45 : 1;
      const isDown = shape.dir === "down";
      const dirSym = isDown ? "↘" : "↗";
      const tint = mode === "clean" ? "var(--s-ink-2)" : isDown ? "var(--s-ext)" : "var(--s-third)";
      const padX = 5;
      const innerW = Math.max(40, boxW - padX * 2);
      const gridX0 = boxLeft + padX;
      const wires = buildFretWires(shape.baseFret, shape.span, innerW);

      parts.push(
        `<g opacity="${(0.78 * dim).toFixed(2)}">`,
        `<rect x="${boxLeft.toFixed(1)}" y="${yMin}" width="${boxW.toFixed(1)}" height="${yMax - yMin}" rx="5.5" fill="${tint}" fill-opacity="0.052" stroke="${tint}" stroke-opacity="0.22" stroke-width="0.9"/>`,
        `<line x1="${(boxLeft + 5).toFixed(1)}" y1="${yMin}" x2="${(boxLeft + boxW - 5).toFixed(1)}" y2="${yMin}" stroke="${tint}" stroke-opacity="0.45" stroke-width="1.35" stroke-linecap="round"/>`,
      );
      appendFretInlays(parts, gridX0, wires, shape.baseFret, shape.span, strY, yMin, yMax, tint, 1);

      for (let i = 0; i <= shape.span; i += 1) {
        const fx = (gridX0 + (wires[i] ?? 0)).toFixed(1);
        const isEdge = i === 0 || i === shape.span;
        parts.push(
          `<line x1="${fx}" y1="${yMin + 1}" x2="${fx}" y2="${yMax - 1}" stroke="${tint}" stroke-opacity="${i === 0 ? 0.34 : isEdge ? 0.22 : 0.16}" stroke-width="${i === 0 ? 1.1 : 0.8}"/>`,
        );
      }
      parts.push(
        `<text x="${(boxLeft + 3).toFixed(1)}" y="${yMin - 4}" font-size="7.8" font-family="var(--mono)" font-weight="650" fill="${tint}" opacity="0.94">${dirSym} ${shape.baseFret}fr</text>`,
      );
      appendFretFooterNums(parts, gridX0, wires, shape.baseFret, shape.span, yMax, tint, 1);

      const placed: Array<PlacedShapeNode> = [];

      for (const p of shape.points) {
        const py = strY[p.string - 1];

        if (py === undefined || typeof p.fret !== "number") {
          continue;
        }
        const px = p.fret === 0 ? gridX0 : fretDotX(gridX0, wires, p.fret - shape.baseFret);
        const col = mode === "clean" || p.role === "neut" ? "var(--s-ink-2)" : roleColorVar(p.role);
        placed.push({
          x: px,
          y: py,
          string: p.string,
          fret: p.fret,
          color: col,
          extReach: p.extReach,
        });
      }

      // Dotted horizontal reach lines connecting same-string pull-offs / extensions
      for (const reach of placed) {
        if (!reach.extReach) {
          continue;
        }
        const anchor = placed.find((p) => p.string === reach.string && !p.extReach);

        if (anchor) {
          const xA = Math.min(anchor.x, reach.x) + 4.5;
          const xB = Math.max(anchor.x, reach.x) - 4.5;

          if (xB > xA) {
            parts.push(
              `<line x1="${xA.toFixed(1)}" y1="${reach.y}" x2="${xB.toFixed(1)}" y2="${reach.y}" stroke="${tint}" stroke-opacity="0.46" stroke-width="1.35" stroke-dasharray="3 2.5"/>`,
            );
          }
        }
      }

      // Ordered sweep traversal spine + centered directional chevron
      const byString = placed
        .filter((p) => !p.extReach)
        .sort((a, b) => (isDown ? a.string - b.string : b.string - a.string));

      if (byString.length >= 2) {
        const dPath = byString
          .map((p, idx) => `${idx === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y}`)
          .join(" ");
        parts.push(
          `<path d="${dPath}" fill="none" stroke="${tint}" stroke-opacity="0.28" stroke-width="7.4" stroke-linecap="round" stroke-linejoin="round"/>`,
          `<path d="${dPath}" fill="none" stroke="${tint}" stroke-opacity="0.48" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round"/>`,
        );
        const pFrom = byString.at(-2);
        const pTo = byString.at(-1);

        if (pFrom && pTo) {
          const ang = Math.atan2(pTo.y - pFrom.y, pTo.x - pFrom.x);
          const mx = pFrom.x + (pTo.x - pFrom.x) * 0.55;
          const my = pFrom.y + (pTo.y - pFrom.y) * 0.55;
          const sz = 4.5;
          const ax1 = mx - sz * Math.cos(ang - 0.55);
          const ay1 = my - sz * Math.sin(ang - 0.55);
          const ax2 = mx - sz * Math.cos(ang + 0.55);
          const ay2 = my - sz * Math.sin(ang + 0.55);
          parts.push(
            `<path d="M ${ax1.toFixed(1)} ${ay1.toFixed(1)} L ${mx.toFixed(1)} ${my.toFixed(1)} L ${ax2.toFixed(1)} ${ay2.toFixed(1)}" fill="none" stroke="${tint}" stroke-opacity="0.92" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>`,
          );
        }
      }

      for (const p of placed) {
        parts.push(
          `<circle cx="${p.x.toFixed(1)}" cy="${p.y}" r="${p.extReach ? 3.6 : 4.3}" fill="${p.extReach ? "none" : "var(--s-bg)"}" fill-opacity="0.72" stroke="${p.color}" stroke-width="${p.extReach ? 1.3 : 1.65}"${p.extReach ? ' stroke-dasharray="2.2 1.4"' : ""}/>`,
        );
      }
      parts.push(`</g>`);
      continue;
    }

    // Simultaneous chord box (encompasses full chord beat duration with 12-TET fretboard filling the box)
    const beat = beats[shape.firstBeat];

    if (!beat) {
      continue;
    }
    const bx = reedX + (shape.startQ - nowQ) * pxQ;
    const bw = Math.max(0.25, shape.endQ - shape.startQ) * pxQ;
    const nextBeat = beats[shape.firstBeat + 1];
    const nextBeatX = nextBeat ? reedX + (nextBeat.startQ - nowQ) * pxQ : Infinity;
    const boxLeft = bx - 5;
    const desiredRight = bx + Math.max(66, bw - 8);
    const boxRight = Math.min(desiredRight, nextBeatX - 8);
    const boxW = boxRight - boxLeft;
    const neckAreaLeft = bx + 18;
    const neckAreaW = boxRight - 5 - neckAreaLeft;

    if (neckAreaW < 28) {
      prevChordNodes = undefined;
      continue;
    }
    const wires = buildFretWires(shape.baseFret, shape.span, neckAreaW);
    const frettedNodes: Array<PlacedShapeNode> = [];

    for (const p of shape.points) {
      const py = strY[p.string - 1];

      if (py !== undefined && typeof p.fret === "number" && p.fret > 0) {
        const col = mode === "clean" || p.role === "neut" ? "var(--s-ink)" : roleColorVar(p.role);
        frettedNodes.push({
          x: fretDotX(neckAreaLeft, wires, p.fret - shape.baseFret),
          y: py,
          string: p.string,
          fret: p.fret,
          color: col,
          extReach: false,
        });
      }
    }

    if (boxRight < leftEdge - 20 || boxLeft > rightEdge + 20) {
      prevChordNodes = frettedNodes;
      continue;
    }
    renderedChordBeats.add(beat.index);
    const dim = bx < reedX - 2 ? 0.5 : 1;
    const accentColor = mode === "clean" ? "var(--s-ink-2)" : "var(--s-root)";

    parts.push(
      `<g opacity="${(0.92 * dim).toFixed(2)}">`,
      `<rect x="${boxLeft.toFixed(1)}" y="${yMin}" width="${boxW.toFixed(1)}" height="${yMax - yMin}" rx="5" fill="var(--s-ink)" fill-opacity="0.028" stroke="var(--s-ink)" stroke-opacity="0.14" stroke-width="0.85"/>`,
    );
    appendFretInlays(
      parts,
      neckAreaLeft,
      wires,
      shape.baseFret,
      shape.span,
      strY,
      yMin,
      yMax,
      "var(--s-ink)",
      0.9,
    );
    parts.push(
      `<line x1="${neckAreaLeft.toFixed(1)}" y1="${yMin + 1}" x2="${neckAreaLeft.toFixed(1)}" y2="${yMax - 1}" stroke="var(--s-ink)" stroke-opacity="${shape.isOpen ? 0.44 : 0.22}" stroke-width="${shape.isOpen ? 2.1 : 1}"/>`,
    );

    for (let i = 1; i <= shape.span; i += 1) {
      const fx = (neckAreaLeft + (wires[i] ?? 0)).toFixed(1);
      parts.push(
        `<line x1="${fx}" y1="${yMin + 1}" x2="${fx}" y2="${yMax - 1}" stroke="var(--s-ink-3)" stroke-opacity="0.45" stroke-width="0.8"/>`,
      );
    }
    if (!shape.isOpen) {
      parts.push(
        `<text x="${(neckAreaLeft + 2).toFixed(1)}" y="${yMin - 3.5}" font-size="7.8" font-family="var(--mono)" font-weight="600" fill="var(--s-ink-2)" opacity="0.88">${shape.baseFret}fr</text>`,
      );
    }
    appendFretFooterNums(
      parts,
      neckAreaLeft,
      wires,
      shape.baseFret,
      shape.span,
      yMax,
      "var(--s-ink-2)",
      0.85,
    );

    if (shape.barre) {
      const barY0 = strY[shape.barre.fromString - 1];
      const barY1 = strY[shape.barre.toString - 1];

      if (barY0 !== undefined && barY1 !== undefined) {
        const barX = fretDotX(neckAreaLeft, wires, shape.barre.fret - shape.baseFret).toFixed(1);
        parts.push(
          `<line x1="${barX}" y1="${barY0}" x2="${barX}" y2="${barY1}" stroke="var(--s-ink)" stroke-opacity="0.22" stroke-width="9.5" stroke-linecap="round"/>`,
          `<line x1="${barX}" y1="${barY0}" x2="${barX}" y2="${barY1}" stroke="${accentColor}" stroke-opacity="0.45" stroke-width="1.4" stroke-linecap="round"/>`,
        );
      }
    }

    for (const p of shape.points) {
      const py = strY[p.string - 1];

      if (py !== undefined && p.fret === 0) {
        const col = mode === "clean" || p.role === "neut" ? "var(--s-ink)" : roleColorVar(p.role);
        parts.push(
          `<circle cx="${neckAreaLeft.toFixed(1)}" cy="${py}" r="3.2" fill="var(--s-bg)" stroke="${col}" stroke-width="1.35"/>`,
        );
      }
    }

    appendChordLinks(parts, frettedNodes, accentColor);

    // Voice-leading pivot ("hold") and 1-semitone ("+1" / "−1") bridges from previous chord
    if (prevChordNodes && mode !== "clean") {
      const endX = boxLeft - 2;

      for (const node of frettedNodes) {
        const same = prevChordNodes.find((q) => q.string === node.string && q.fret === node.fret);
        const semi = same
          ? undefined
          : prevChordNodes.find(
              (q) => q.string === node.string && Math.abs(q.fret - node.fret) === 1,
            );

        if (same && endX - (same.x + 5) > 12 && endX - same.x < 280) {
          const x1 = same.x + 5;
          parts.push(
            `<line x1="${x1.toFixed(1)}" y1="${node.y}" x2="${endX.toFixed(1)}" y2="${node.y}" stroke="var(--s-third)" stroke-opacity="0.56" stroke-width="1.3" stroke-dasharray="3 2.5"/>`,
          );
          if (endX - x1 >= 24) {
            parts.push(
              `<text x="${((x1 + endX) / 2).toFixed(1)}" y="${node.y - 5}" text-anchor="middle" font-size="6.8" font-family="var(--mono)" fill="var(--s-third)" opacity="0.88">hold</text>`,
            );
          }
        } else if (semi && endX - (semi.x + 5) > 12 && endX - semi.x < 220) {
          const x1 = semi.x + 5;
          const delta = node.fret - semi.fret > 0 ? "+1" : "−1";
          parts.push(
            `<line x1="${x1.toFixed(1)}" y1="${node.y}" x2="${endX.toFixed(1)}" y2="${node.y}" stroke="var(--s-ext)" stroke-opacity="0.52" stroke-width="1.2" stroke-dasharray="1.8 2"/>`,
          );
          if (endX - x1 >= 16) {
            parts.push(
              `<text x="${((x1 + endX) / 2).toFixed(1)}" y="${node.y - 5}" text-anchor="middle" font-size="6.8" font-family="var(--mono)" fill="var(--s-ext)" opacity="0.9">${delta}</text>`,
            );
          }
        }
      }
    }
    prevChordNodes = frettedNodes;

    for (const node of frettedNodes) {
      parts.push(
        `<circle cx="${node.x.toFixed(1)}" cy="${node.y}" r="4.1" fill="${node.color}" fill-opacity="0.93"/>`,
      );
    }
    parts.push(`</g>`);
  }
};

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
  const scale = Math.max(1, Math.min(1.85, Math.min(viewportWidth / 960, viewportHeight / 540)));
  const width = Math.max(640, Math.round(viewportWidth / scale));
  const height = Math.max(416, Math.round(viewportHeight / scale));
  const seismoLeft = 16;
  const reedX = Math.round(width * 0.155);
  const rightEdge = width - 30;
  const runwayW = Math.max(320, rightEdge - reedX);
  const tlY = height - 42;
  const railHitY = tlY - 24;
  const headerBottom = 74;
  const staffBudget = Math.max(200, railHitY - 40 - headerBottom);
  const idealGap = strings > 1 ? Math.floor(staffBudget / (strings - 1)) : 42;
  // Keep all 6 strings inside a compact foveal reading band so the eye doesn't jump across tall gaps
  // and 12-TET fretboard overlays stay closer to real guitar neck proportions.
  const strGap = Math.max(34, Math.min(46, idealGap));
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
    scale,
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
 * Elastic horizontal beat spacing inversely proportional to BPM (`PX_BEAT ∝ 1 / bpm`). Shows ~1.8–2.4 full 4/4
 * measures in logical viewBox units while keeping 16th/32nd-note passages roomy and readable.
 */
export const pxPerQuarterOf = (metrics: LoomMetrics, rate: number): number => {
  const clampedRate = Math.max(0.4, Math.min(2.2, rate));
  const basePxBeat = Math.max(88, Math.min(132, metrics.runwayW / 6.8));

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
}

/**
 * Renders the complete Harmonic Ink Reed Loom SVG markup for one animation frame.
 * Virtualized over visible beats & measures so 800-measure scores stay strictly O(visible beats).
 */
export const renderLoomSvg = (params: LoomRenderParams): string => {
  const { score, metrics, time, playing, rate, loop, selection, mode, amp, ampRole } = params;
  const {
    width,
    seismoLeft: leftEdge,
    reedX,
    rightEdge,
    runwayW,
    strY,
    strGauge,
    bottomY,
    tlX,
    tlW,
    tlY,
  } = metrics;
  const strings = strY.length;
  const pxQ = pxPerQuarterOf(metrics, rate);
  const nowQ = time * (BASE_BPM / 60);
  const pastQ = (reedX - leftEdge) / pxQ;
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

  const stringMaskSlot = parts.length;
  parts.push(
    "",
    `<clipPath id="loomClip">
      <rect x="${leftEdge}" y="${clipTop}" width="${rightEdge - leftEdge}" height="${clipBottom - clipTop}"/>
    </clipPath>
  </defs>`,
    `<g clip-path="url(#loomClip)" style="cursor:ew-resize">`,
    `<rect x="${leftEdge}" y="${jawTop}" width="${Math.max(0, reedX - leftEdge)}" height="${jawHeight}" fill="var(--s-bg-2)" fill-opacity="0.32" pointer-events="none"/>`,
  );

  // Selection span wash (when Shift+dragged or selected via agent)
  if (selection) {
    const first = score.beats[selection.from];
    const last = score.beats[selection.to];

    if (first && last) {
      const sL = reedX + (first.startQ - nowQ) * pxQ;
      const sR = reedX + (last.endQ - nowQ) * pxQ;
      const cl0 = Math.max(leftEdge, sL);
      const cl1 = Math.min(rightEdge, sR);

      if (cl1 > cl0) {
        parts.push(
          `<rect x="${cl0.toFixed(1)}" y="${jawTop}" width="${(cl1 - cl0).toFixed(1)}" height="${jawHeight}" fill="var(--s-third)" fill-opacity="0.075"/>`,
        );
      }
      if (sL >= leftEdge && sL <= rightEdge) {
        parts.push(
          `<line x1="${sL.toFixed(1)}" y1="${jawTop}" x2="${sL.toFixed(1)}" y2="${jawBottom}" stroke="var(--s-third)" stroke-width="1.2" stroke-opacity="0.65" stroke-dasharray="3 2.5"/>`,
        );
      }
      if (sR >= leftEdge && sR <= rightEdge) {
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
    const cl0 = Math.max(leftEdge, xL);
    const cl1 = Math.min(rightEdge, xR);

    if (cl1 > cl0) {
      parts.push(
        `<rect x="${cl0.toFixed(1)}" y="${jawTop}" width="${(cl1 - cl0).toFixed(1)}" height="${jawHeight}" fill="var(--s-root)" fill-opacity="0.04"/>`,
      );
    }
    if (xL >= leftEdge && xL <= rightEdge) {
      parts.push(
        `<path d="M ${(xL + 6).toFixed(1)} ${jawTop} H ${xL.toFixed(1)} V ${jawBottom} H ${(xL + 6).toFixed(1)}" fill="none" stroke="var(--s-root)" stroke-width="1.3" stroke-opacity="0.72"/>`,
      );
    }
    if (xR >= leftEdge && xR <= rightEdge) {
      parts.push(
        `<path d="M ${(xR - 6).toFixed(1)} ${jawTop} H ${xR.toFixed(1)} V ${jawBottom} H ${(xR - 6).toFixed(1)}" fill="none" stroke="var(--s-root)" stroke-width="1.3" stroke-opacity="0.72"/>`,
      );
    }
  }

  // 1. Virtualized measure barlines, bare measure numerals (7, 8, 12 — NEVER m.7), and beat hairlines
  const [mStart, mEnd] = visibleMeasureSlice(score.measures, nowQ - pastQ - 1, nowQ + runwayQ + 1);
  const gridBottom = bottomY + 18;
  const beatNumY = bottomY + 32;

  for (let mi = mStart; mi < mEnd; mi += 1) {
    const m = score.measures[mi];

    if (!m) {
      continue;
    }
    const bx = reedX + (m.startQ - nowQ) * pxQ;
    const pastBar = bx < reedX - 1;

    if (bx >= leftEdge && bx <= rightEdge) {
      parts.push(
        `<line x1="${bx.toFixed(1)}" y1="${barTop}" x2="${bx.toFixed(1)}" y2="${gridBottom}" stroke="var(--s-ink-3)" stroke-opacity="${pastBar ? 0.55 : 1}" stroke-width="1.05"/>`,
        `<text x="${(bx + 5).toFixed(1)}" y="${mNumY}" font-size="9.5" font-family="var(--mono)" font-weight="500" fill="var(--s-ink-2)" opacity="${pastBar ? 0.42 : 0.76}">${m.index + 1}</text>`,
      );
    }

    // Internal beat ticks (2, 3, 4, ...)
    const wholeBeats = Math.ceil(m.beatsQ - 1e-4);

    for (let k = 1; k < wholeBeats; k += 1) {
      const gx = reedX + (m.startQ + k - nowQ) * pxQ;

      if (gx < leftEdge || gx > rightEdge) {
        continue;
      }
      const pastTick = gx < reedX - 1;
      parts.push(
        `<line x1="${gx.toFixed(1)}" y1="${beatTop}" x2="${gx.toFixed(1)}" y2="${gridBottom}" stroke="var(--s-grid)" stroke-opacity="${pastTick ? 0.6 : 1}" stroke-width="0.8"/>`,
      );
      if (pxQ > 50) {
        parts.push(
          `<text x="${gx.toFixed(1)}" y="${beatNumY}" text-anchor="middle" font-size="8.5" font-family="var(--mono)" fill="var(--s-ink-2)" opacity="${pastTick ? 0.28 : 0.45}">${k + 1}</text>`,
        );
      }
    }
  }

  // Final closing barline
  const finalX = reedX + (score.totalQ - nowQ) * pxQ;

  if (finalX >= leftEdge && finalX <= rightEdge) {
    parts.push(
      `<line x1="${finalX.toFixed(1)}" y1="${barTop}" x2="${finalX.toFixed(1)}" y2="${gridBottom}" stroke="var(--s-ink-3)" stroke-width="1.35"/>`,
    );
  }

  // 2. Virtualized visible beats: chord names above changes, strings, plumes, and carved fret digits
  const [bStart, bEnd] = visibleBeatSlice(score.beats, nowQ - pastQ - 1, nowQ + runwayQ + 1);

  // Chord changes floating directly above the staff (upcoming runway; active chord sits left of Reed Cap)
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

  // 3. Six gauge-calibrated monochrome strings running edge-to-edge through the Pick-Reed,
  // masked cleanly around fret numerals so numeral backgrounds stay 100% see-through.
  parts.push(`<g mask="url(#stringMask)">`);
  for (let s = 0; s < strings; s += 1) {
    const y = strY[s] ?? 86;
    const gauge = strGauge[s] ?? 1.2;
    const energy = amp[s] ?? 0;
    const live = energy > 0.1;
    const activeCol = mode === "clean" ? "var(--s-root)" : roleColorVar(ampRole[s] ?? "neut");
    const baseOpacity = 0.15 + (s / Math.max(1, strings - 1)) * 0.125;
    const strokeOpacity = live ? (0.34 + energy * 0.52).toFixed(2) : baseOpacity.toFixed(2);

    parts.push(
      `<line x1="${leftEdge}" y1="${y}" x2="${reedX}" y2="${y}" stroke="${live ? activeCol : "var(--s-ink)"}" stroke-opacity="${(Number(strokeOpacity) * 0.62).toFixed(2)}" stroke-width="${gauge.toFixed(2)}"/>`,
      `<line x1="${reedX}" y1="${y}" x2="${rightEdge}" y2="${y}" stroke="${live ? activeCol : "var(--s-ink)"}" stroke-opacity="${strokeOpacity}" stroke-width="${gauge.toFixed(2)}"/>`,
    );
  }
  parts.push(`</g>`);

  // 3b. Full-encompassing 12-TET fretboard shape boxes (chords + forward/backward sweeps)
  const renderedChordBeats = new Set<number>();
  const sweepBeatGroups = new Map<number, number>();
  renderShapeBoxes(
    parts,
    score.shapes,
    score.beats,
    strY,
    mode,
    leftEdge,
    reedX,
    rightEdge,
    nowQ,
    pxQ,
    pastQ,
    runwayQ,
    renderedChordBeats,
    sweepBeatGroups,
  );

  // 4. Borderless Translucent Harmonic Ink Plumes + Carved Fret Numerals (two-pass cutouts then labels)
  // Precompute per-(beat, string) nearest same-string horizontal spacing so dense 32nd-note trills never collide.
  const sameStrDxByKey = new Map<number, number>();
  const lastBeatIdxByStr = new Map<number, number>();
  const lastXByStr = new Map<number, number>();

  for (let bi = bStart; bi < bEnd; bi += 1) {
    const b = score.beats[bi];

    if (!b) {
      continue;
    }
    const bx = reedX + (b.startQ - nowQ) * pxQ;

    for (const ln of b.notes) {
      if (ln.note.fret === "x" || ln.note.tied) {
        continue;
      }
      const s = ln.note.string;
      const key = bi * 16 + s;
      const prevBi = lastBeatIdxByStr.get(s);
      const prevX = lastXByStr.get(s);

      if (prevBi !== undefined && prevX !== undefined) {
        const dx = Math.abs(bx - prevX);
        const prevKey = prevBi * 16 + s;
        const prevMin = sameStrDxByKey.get(prevKey);

        sameStrDxByKey.set(prevKey, prevMin === undefined ? dx : Math.min(prevMin, dx));
        sameStrDxByKey.set(key, dx);
      }
      lastBeatIdxByStr.set(s, bi);
      lastXByStr.set(s, bx);
    }
  }

  const cutoutParts: Array<string> = [];
  const labelParts: Array<string> = [];

  for (let bi = bStart; bi < bEnd; bi += 1) {
    const b = score.beats[bi];

    if (!b) {
      continue;
    }
    const nextB = score.beats[bi + 1];
    const bx = reedX + (b.startQ - nowQ) * pxQ;
    const bw = b.durQ * pxQ;

    if (bx + bw < leftEdge - 2 || bx > rightEdge) {
      continue;
    }
    const isNow = b.index === curIndex;
    const isPast = bx < reedX - 2 && !isNow;
    const pastDim = isPast ? 0.5 : 1;
    const hasChordBox = renderedChordBeats.has(b.index);

    // Subtle diagonal glide hairline connecting consecutive single notes inside a detected sweep shape
    const sweepId = sweepBeatGroups.get(b.index);
    if (sweepId !== undefined && nextB && sweepBeatGroups.get(nextB.index) === sweepId) {
      const a = b.notes[0];
      const c = nextB.notes[0];

      if (a && c && a.note.string !== c.note.string) {
        const yA = strY[a.note.string - 1];
        const yC = strY[c.note.string - 1];
        const nx = reedX + (nextB.startQ - nowQ) * pxQ;

        if (yA !== undefined && yC !== undefined && nx > bx + 10) {
          parts.push(
            `<line x1="${(bx + 10).toFixed(1)}" y1="${yA}" x2="${(nx - 2).toFixed(1)}" y2="${yC}" stroke="var(--s-ink-3)" stroke-opacity="${(0.55 * pastDim).toFixed(2)}" stroke-width="1"/>`,
          );
        }
      }
    }

    // Quiet vertical strum-rake hairline tying simultaneous notes (omitted when 2D chord box already connects them)
    if (b.notes.length > 1 && !hasChordBox && bx >= leftEdge && bx <= rightEdge) {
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
          `<line x1="${(bx + 2).toFixed(1)}" y1="${minY}" x2="${(bx + 2).toFixed(1)}" y2="${maxY}" stroke="var(--s-ink-3)" stroke-opacity="${pastDim}" stroke-width="1.2"/>`,
        );
      }
    }

    for (const ln of b.notes) {
      const y = strY[ln.note.string - 1];

      if (y === undefined) {
        continue;
      }
      const sx = Math.max(leftEdge, bx);
      const continuesTied =
        nextB?.notes.some((nn) => nn.note.string === ln.note.string && nn.note.tied) ?? false;
      const ex = Math.min(rightEdge, bx + (continuesTied ? bw + 1 : Math.max(22, bw - 3)));

      if (ex <= leftEdge) {
        continue;
      }
      const w = ex - sx;
      const { note } = ln;
      const vis = resolveNoteVisual(ln, mode, isNow);
      const col = vis.color;
      const effOpacity = (ln.layerOpacity ?? 1) * pastDim * (hasChordBox ? 0.55 : 1);
      const opacityAttr = effOpacity < 0.99 ? ` opacity="${effOpacity.toFixed(2)}"` : "";

      // Plume shapes (strictly borderless translucent washes — ZERO circular note beads or stroked boxes!)
      if (note.bend !== undefined && note.bend > 0) {
        const liftScale = Math.min(1.4, metrics.strGap / 42);
        const lift = Math.round((note.bend >= 1.5 ? 32 : note.bend >= 1 ? 26 : 15) * liftScale);
        const m1 = sx + w * 0.36;
        const m2 = sx + w * 0.54;
        parts.push(
          `<path d="M ${sx.toFixed(1)} ${y} C ${m1.toFixed(1)} ${y}, ${m2.toFixed(1)} ${y - lift}, ${ex.toFixed(1)} ${y - lift} L ${ex.toFixed(1)} ${y} Z" fill="${vis.plumeFill}"${opacityAttr}/>`,
          `<path d="M ${sx.toFixed(1)} ${y} C ${m1.toFixed(1)} ${y}, ${m2.toFixed(1)} ${y - lift}, ${ex.toFixed(1)} ${y - lift}" fill="none" stroke="${col}" stroke-opacity="${(0.78 * pastDim).toFixed(2)}" stroke-width="1.8" stroke-linecap="round"/>`,
        );
        if (w > 28) {
          parts.push(
            `<text x="${(ex - 2).toFixed(1)}" y="${y - lift - 4}" text-anchor="end" font-size="8.5" font-family="var(--mono)" font-weight="600" fill="${col}" opacity="${(0.88 * pastDim).toFixed(2)}">${bendLabelOf(note.bend)}</text>`,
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
          `<path d="${midP}" fill="none" stroke="${col}" stroke-opacity="${(0.45 * pastDim).toFixed(2)}" stroke-width="1.3"/>`,
        );
      } else if (note.fret === "x") {
        parts.push(
          `<path d="M ${(sx + 3).toFixed(1)} ${y - 4.5} L ${(sx + 10).toFixed(1)} ${y + 4.5} M ${(sx + 10).toFixed(1)} ${y - 4.5} L ${(sx + 3).toFixed(1)} ${y + 4.5}" stroke="var(--s-ink-2)" stroke-opacity="${pastDim}" stroke-width="1.5"/>`,
        );
      } else if (note.harmonic) {
        const halfH = isNow ? 9 : 7.8;
        parts.push(
          `<path d="M ${sx.toFixed(1)} ${y} C ${(sx + w * 0.18).toFixed(1)} ${(y - halfH).toFixed(1)}, ${(sx + w * 0.58).toFixed(1)} ${(y - halfH * 0.65).toFixed(1)}, ${ex.toFixed(1)} ${y} C ${(sx + w * 0.58).toFixed(1)} ${(y + halfH * 0.65).toFixed(1)}, ${(sx + w * 0.18).toFixed(1)} ${(y + halfH).toFixed(1)}, ${sx.toFixed(1)} ${y} Z" fill="${vis.harmFill}"${opacityAttr}/>`,
        );
      } else {
        const halfH = note.tied ? 5.2 : isNow ? 8.2 : 7.0;
        const tiedOp = note.tied ? ` opacity="${(0.65 * pastDim).toFixed(2)}"` : opacityAttr;
        const headR = Math.min(halfH, w * 0.35);
        parts.push(
          `<path d="M ${(sx + headR).toFixed(1)} ${(y - halfH).toFixed(1)} C ${(sx + w * 0.28).toFixed(1)} ${(y - halfH).toFixed(1)}, ${(sx + w * 0.64).toFixed(1)} ${(y - halfH * 0.26).toFixed(1)}, ${ex.toFixed(1)} ${y} C ${(sx + w * 0.64).toFixed(1)} ${(y + halfH * 0.26).toFixed(1)}, ${(sx + w * 0.28).toFixed(1)} ${(y + halfH).toFixed(1)}, ${(sx + headR).toFixed(1)} ${(y + halfH).toFixed(1)} C ${sx.toFixed(1)} ${(y + halfH).toFixed(1)}, ${sx.toFixed(1)} ${(y - halfH).toFixed(1)}, ${(sx + headR).toFixed(1)} ${(y - halfH).toFixed(1)} Z" fill="${vis.plumeFill}"${tiedOp}/>`,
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
                `<line x1="${(sx + 13).toFixed(1)}" y1="${y + 4}" x2="${(nx - 2).toFixed(1)}" y2="${y - 4}" stroke="${col}" stroke-opacity="${(0.55 * pastDim).toFixed(2)}" stroke-width="1.2" stroke-dasharray="2.5 2"/>`,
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
                `<path d="M ${(sx + 10).toFixed(1)} ${y - 8} Q ${mx.toFixed(1)} ${y - 17} ${nx.toFixed(1)} ${y - 8}" fill="none" stroke="${col}" stroke-opacity="${(0.5 * pastDim).toFixed(2)}" stroke-width="1.15"/>`,
              );
              if (slurLbl !== "") {
                parts.push(
                  `<text x="${mx.toFixed(1)}" y="${y - 15}" text-anchor="middle" font-size="8" font-family="var(--mono)" fill="${col}" opacity="${(0.72 * pastDim).toFixed(2)}">${slurLbl}</text>`,
                );
              }
            }
          }
        }
      }

      // Inline fret numeral: background is 100% see-through (only the string line is masked behind each digit)
      if (bx >= leftEdge - 2 && bx < rightEdge - 12 && note.fret !== "x" && !note.tied) {
        const rawLabel = ln.layerLabel ?? (note.ghost ? `(${note.fret})` : `${note.fret}`);
        const tightDx = sameStrDxByKey.get(bi * 16 + note.string) ?? Infinity;
        const effectiveLen = tightDx < 18 ? Math.max(2, rawLabel.length) : rawLabel.length;
        const charSpan = Math.max(1, effectiveLen) * 0.62;
        const fontSize =
          tightDx < 23 ? Math.max(7.2, Math.min(11, (tightDx - 2.6) / charSpan)) : 11;
        const idealW = rawLabel.length * fontSize * 0.62 + (fontSize >= 10.5 ? 5.2 : 3.2);
        const wBox = Math.min(
          Math.max(fontSize * 0.9, idealW),
          Number.isFinite(tightDx) ? Math.max(8, tightDx - 1.2) : idealW,
        );
        const hBox = Math.max(10.5, fontSize + 3);
        const cxTxt = bx + 5.5;
        const txtFill = vis.colored ? col : "var(--s-ink)";
        const txtWeight = vis.colored || isNow ? 700 : 550;
        const txtOpacity = (note.ghost ? 0.65 : (ln.layerOpacity ?? 1)) * (isPast ? 0.56 : 1);

        cutoutParts.push(
          `<rect x="${(cxTxt - wBox / 2).toFixed(1)}" y="${(y - hBox / 2).toFixed(1)}" width="${wBox.toFixed(1)}" height="${hBox.toFixed(1)}" rx="3" fill="black"/>`,
        );
        labelParts.push(
          `<text x="${cxTxt.toFixed(1)}" y="${(y + fontSize * 0.35).toFixed(1)}" text-anchor="middle" font-size="${fontSize.toFixed(1)}" font-family="var(--mono)" font-weight="${txtWeight}" fill="${txtFill}" opacity="${txtOpacity.toFixed(2)}">${escapeXml(rawLabel)}</text>`,
        );
        if (note.harmonic) {
          labelParts.push(
            `<polygon points="${(cxTxt + wBox / 2 + 2).toFixed(1)},${y - 2.5} ${(cxTxt + wBox / 2 + 4.5).toFixed(1)},${y} ${(cxTxt + wBox / 2 + 2).toFixed(1)},${y + 2.5} ${(cxTxt + wBox / 2 - 0.5).toFixed(1)},${y}" fill="none" stroke="${col}" stroke-width="1" opacity="${(0.75 * pastDim).toFixed(2)}"/>`,
          );
        }
        if (
          mode !== "clean" &&
          vis.deg &&
          vis.colored &&
          ln.layerLabel === undefined &&
          tightDx >= 15
        ) {
          labelParts.push(
            `<text x="${cxTxt.toFixed(1)}" y="${(y - hBox / 2 - 2.5).toFixed(1)}" text-anchor="middle" font-size="8" font-family="var(--mono)" font-weight="650" fill="${col}" opacity="${(0.92 * pastDim).toFixed(2)}">${escapeXml(vis.deg)}</text>`,
          );
        }
      }
    }
  }

  parts[stringMaskSlot] =
    `<mask id="stringMask" maskUnits="userSpaceOnUse" x="${leftEdge}" y="${clipTop}" width="${rightEdge - leftEdge}" height="${clipBottom - clipTop}">
    <rect x="${leftEdge}" y="${clipTop}" width="${rightEdge - leftEdge}" height="${clipBottom - clipTop}" fill="white"/>
    ${cutoutParts.join("")}
  </mask>`;

  parts.push(
    ...labelParts,
    `<rect x="${leftEdge}" y="${metrics.topY - 40}" width="44" height="${bottomY - metrics.topY + 74}" fill="url(#seismoFade)" pointer-events="none"/>`,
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
  parts.push(
    `</g>`,
    `<line x1="${reedX}" y1="${spineTop}" x2="${reedX}" y2="${bottomY + 22}" stroke="var(--s-root)" stroke-width="1.85"/>`,
  );
  for (let s = 0; s < strings; s += 1) {
    const y = strY[s] ?? 86;
    const energy = amp[s] ?? 0;
    const live = energy > 0.08;
    const dotCol = live
      ? mode === "clean"
        ? "var(--s-root)"
        : roleColorVar(ampRole[s] ?? "neut")
      : "var(--s-ink-2)";
    parts.push(
      `<circle cx="${reedX}" cy="${y}" r="${live ? 3.2 : 1.8}" fill="${dotCol}" opacity="${live ? 1 : 0.45}"/>`,
    );
  }
  parts.push(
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
