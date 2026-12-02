/**
 * Edits made through the text lens: a tool run on the passage's tab text, or text typed for it, read back as measures
 * and turned into ops on the piece. Also a take auditioned in place.
 */
import { applyTool, format, parse } from "@svjeez/tab";
import type { TabTool } from "@svjeez/tab";
import { Result } from "effect";
import { tuningNames } from "../../model/fret.ts";
import { applyAll, replacing } from "../../model/ops.ts";
import { keepTake } from "../../model/passage.ts";
import type { Take } from "../../model/passage.ts";
import { measuresOfSpan, resolveSpan, spanOfMeasures } from "../../model/piece.ts";
import type { Piece, Span } from "../../model/piece.ts";
import { formatText, readText } from "../../model/text.ts";
import type { Gesture } from "../connection/Connection.ts";
import { EditRefused, fromTab } from "../doc/errors.ts";
import { drawnOf, spanLabel } from "../doc/spans.ts";

/**
 * The ops that make the measures `span` touches (all of them for none) read as `text`, with a label; `label`
 * names the edit. Text that doesn't read fails with why.
 */
export const textGesture = (
  piece: Piece,
  span: Span | null,
  text: string,
  label: string,
): Result.Result<Gesture, EditRefused> => {
  const ids = span ? measuresOfSpan(piece, span) : piece.measures.map((m) => m.id);

  if (!ids || ids.length === 0) {
    return Result.fail(new EditRefused({ message: "Those measures were deleted." }));
  }
  return readText(text, piece.tuning).pipe(
    Result.flatMap((contents) => replacing(piece, ids, contents)),
    Result.map((ops) => ({ label, ops })),
    Result.mapError(({ message }) => new EditRefused({ message })),
  );
};

/**
 * A tool run on the passage: its measures as tab text, the tool on the beats it covers, and the text read back. Notes
 * keep the strings the tool put them on.
 */
export const toolGesture = (
  piece: Piece,
  span: Span,
  tool: TabTool,
): Result.Result<Gesture, EditRefused> => {
  const { line } = drawnOf(piece);
  const resolved = resolveSpan(line, span);
  const text = formatText(piece, span);
  const first = resolved === "orphaned" ? undefined : line.measures[resolved.measures.from];

  if (resolved === "orphaned" || text === undefined || !first) {
    return Result.fail(new EditRefused({ message: "The passage's measures were deleted." }));
  }
  const offset = first.beats[0]?.index ?? 0;
  const range = { from: resolved.beats.from - offset, to: resolved.beats.to - offset };

  return fromTab(() =>
    format(applyTool(parse(text), range, tuningNames(piece.tuning), tool).score),
  ).pipe(
    Result.mapError(({ message }) => new EditRefused({ message })),
    Result.flatMap((edited) =>
      textGesture(piece, span, edited, `${tool.title}, ${spanLabel(piece, span)}`),
    ),
  );
};

/** The piece with a take in place of its span, and the span its measures take up there: what auditioning plays. */
export const auditionOf = (
  piece: Piece,
  take: Take,
): Result.Result<{ readonly piece: Piece; readonly span: Span }, EditRefused> =>
  keepTake(piece, take).pipe(
    Result.flatMap(({ ops }) => applyAll(piece, ops)),
    Result.flatMap((after) => {
      const first = measuresOfSpan(piece, take.span)?.[0];
      const from = after.measures.findIndex((m) => m.id === first);
      const span = spanOfMeasures(after, from, from + take.measures.length - 1);

      return from === -1 || !span
        ? Result.fail(new EditRefused({ message: `Take '${take.label}' no longer fits.` }))
        : Result.succeed({ piece: after, span });
    }),
    Result.mapError(({ message }) => new EditRefused({ message })),
  );
