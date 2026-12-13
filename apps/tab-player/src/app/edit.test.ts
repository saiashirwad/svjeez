import { describe, expect, test } from "bun:test";
import { TOOLS } from "@svjeez/tab";
import { Result } from "effect";
import { applyAll } from "../../model/ops.ts";
import type { Take } from "../../model/passage.ts";
import { TakeId } from "../../model/passage.ts";
import { spanOfMeasures } from "../../model/piece.ts";
import { ok } from "../../model/testing.ts";
import { formatText, pieceFromText, readText } from "../../model/text.ts";
import { auditionOf, textGesture, toolGesture } from "./edit.ts";

const piece = ok(
  pieceFromText("q @C 0/5 2/5 3/5 5/5 |\nq @G7 7/6 8/6 10/6 12/6 |\nq @C 0/5 r r r |"),
);
const second = spanOfMeasures(piece, 1, 1);

describe("edits through the text lens", () => {
  test("text for the passage replaces its measures only", () => {
    const gesture = ok(textGesture(piece, second ?? null, "q 3/6 r r r |", "Edited m. 2"));
    const after = ok(applyAll(piece, gesture.ops));

    expect(gesture.label).toBe("Edited m. 2");
    expect(formatText(after)?.split("\n")[1]).toBe("q 3/6 r r r |");
    expect(after.measures.map((m) => m.id)).toEqual(piece.measures.map((m) => m.id));
  });

  test("text that doesn't read says why", () => {
    const failed = textGesture(piece, second ?? null, "3/6 r r r |", "x");

    expect(Result.isFailure(failed) && failed.failure.message).toContain("note value");
  });

  test("a tool runs on the passage's beats and comes back as ops", () => {
    const tool = TOOLS.find((each) => each.id === "transpose+1");
    const gesture = tool && second ? ok(toolGesture(piece, second, tool)) : undefined;
    const after = gesture && ok(applyAll(piece, gesture.ops));

    expect(gesture?.label).toBe(`${tool?.title}, m. 2`);
    expect(after?.measures[1]?.beats[0]?.notes[0]?.pitch).toBe(48);
    expect(after?.measures[0]).toEqual(piece.measures[0]);
  });

  test("a take auditioned is the piece with it in place, and where it sits", () => {
    const take: Take = {
      id: TakeId.make("t"),
      span: second ?? {
        from: { measure: piece.measures[0]!.id, at: "end" },
        to: { measure: piece.measures[0]!.id, at: "end" },
      },
      measures: ok(readText("q @G7 5/4 r r r |\nq 7/4 r r r |", piece.tuning)),
      label: "Two bars",
      author: "agent",
      created: 0,
    };
    const { piece: shown, span } = ok(auditionOf(piece, take));

    expect(shown.measures).toHaveLength(4);
    expect(span.from.measure).toBe(piece.measures[1]!.id);
    expect(span.to.measure).toBe(shown.measures[2]!.id);
  });
});
