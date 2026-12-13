import { required } from "../../required";
import { clamp } from "../util";
import { curve, DURATION, end, segmentPath, segmentTangent } from "./flight";
import type { Flight } from "./flight";

const LEG_COLORS = ["#FF6B5B", "#F5A524", "#17B890", "#7C6CF2", "#E255A1", "#2E9BF0"];
export const legColor = (i: number) => required(LEG_COLORS[i % LEG_COLORS.length]);

const GHOST_STEP = 1 / 12;
const SPEED_STEPS = 24;

export const round = (n: number, step: number) => Math.round(n / step) * step;
export const fmt = (t: number) => `${t.toFixed(2)}s`;
export const pct = (t: number) => `${(t / DURATION) * 100}%`;
export const bytes = (n: number) => (n < 1024 ? `${n} B` : `${(n / 1024).toFixed(2)} KB`);

export const feelWords = (f: number) =>
  Math.abs(f) < 0.08
    ? "steady"
    : f > 0
      ? f > 0.6
        ? "darts off, floats in"
        : "leaves fast, lands slow"
      : f < -0.6
        ? "creeps, then dives"
        : "leaves slow, lands fast";

export const ghostTimes = (flight: Flight) => {
  const out: Array<number> = [];

  for (let t = flight.launch; t <= end(flight) + 1e-6; t += GHOST_STEP) {
    out.push(t);
  }

  return out;
};

export const trailPath = (flight: Flight, leg: number) => segmentPath(flight, leg);

const speedProfile = (flight: Flight, i: number) => {
  const leg = required(flight.legs[i]);

  return Array.from({ length: SPEED_STEPS + 1 }, (_, k) => {
    const s = clamp(k / SPEED_STEPS, 0.001, 0.999);

    const du =
      (curve(Math.min(1, s + 0.001), leg.feel) - curve(Math.max(0, s - 0.001), leg.feel)) / 0.002;
    const [dx, dy] = segmentTangent(flight, i, curve(s, leg.feel));

    return (Math.hypot(dx, dy) * du) / leg.over;
  });
};

export const speedHills = (flight: Flight) => {
  const profiles = flight.legs.map((_, i) => speedProfile(flight, i));
  const top = Math.max(...profiles.flat(), 1);

  return profiles.map((profile) => {
    const area = profile
      .map((v, k) => `${((k / SPEED_STEPS) * 100).toFixed(1)} ${(40 - (v / top) * 32).toFixed(1)}`)
      .join(" L");

    return `M0 40 L${area} L100 40Z`;
  });
};

export type PieceKind =
  | "literal"
  | "plain"
  | "comment"
  | "string"
  | "keyword"
  | "number"
  | "fn"
  | "tag"
  | "punct";

export interface Piece {
  readonly kind: PieceKind;
  readonly text: string;
}

export interface CodeLine {
  readonly pieces: ReadonlyArray<Piece>;
  readonly leg: number | undefined;
}

const KEYWORDS = new Set([
  "as",
  "const",
  "default",
  "export",
  "from",
  "function",
  "import",
  "interface",
  "let",
  "new",
  "of",
  "readonly",
  "return",
  "type",
  "var",
]);

const TOKEN =
  /(\/\/.*)|("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`)|(-?\d+(?:\.\d+)?)|([A-Za-z_$][\w$]*)|(\s+)|(.)/g;

/** The lines whose numbers the bench edits: the launch, the start point and each leg. */
const editable = /^\s*(?:const launch\b|const from\b|\{ to:)/;

export const codeLines = (source: string): Array<CodeLine> => {
  let legCount = 0;

  return source.split("\n").map((line) => {
    const isLegLine = /^\s*\{ to:/.test(line);
    const leg = isLegLine ? legCount++ : undefined;
    const literals = editable.test(line);
    const pieces: Array<Piece> = [];

    for (const m of line.matchAll(TOKEN)) {
      const [, comment, string, number, word, space, punct] = m;
      const text = m[0];

      if (comment !== undefined) {
        pieces.push({ kind: "comment", text });
      } else if (string !== undefined) {
        pieces.push({ kind: "string", text });
      } else if (number !== undefined) {
        pieces.push({ kind: literals ? "literal" : "number", text });
      } else if (word !== undefined) {
        pieces.push({
          kind: KEYWORDS.has(word)
            ? "keyword"
            : line.slice((m.index ?? 0) + text.length).startsWith("(")
              ? "fn"
              : "plain",
          text,
        });
      } else if (space !== undefined) {
        pieces.push({ kind: "plain", text });
      } else if (punct !== undefined) {
        pieces.push({ kind: "punct", text });
      }
    }

    return { pieces, leg };
  });
};
