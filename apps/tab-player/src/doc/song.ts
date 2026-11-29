import { TOOLS, applyTool, format, parse, transpose } from "@svjeez/tab";

/** A 20-measure piece in the tab text form, long enough to wrap onto several lines. Every measure is 4/4. */
export const SONG = `# Intro
@key:Em @E5 q 0/6+2/5+2/4 e 0/6 2/5 @G5 q 3/6+5/5+5/4 e 3/6 5/5 |
@A5 q 5/6+7/5+7/4 e 5/6 7/5 @E5 h 0/6+2/5+2/4 |
e 0/6 0/6 2/5 0/6 3/6 0/6 2/5 0/6 |
q 0/6+2/5+2/4 r h 0/6+2/5+2/4~ |
# Verse
@Em7 e 0/4 2/4 0/3 2/3 q 2/3h e 4/3 2/3 |
e 0/4 2/4 0/3 2/3 q 4/3p e 2/3 0/3 |
@Am7 3{ e 5/2 7/2 5/2 } 3{ e 7/3 5/3 7/3 } q 7/3b q 5/2~ |
@Em7 h 7/3 q -/3 r |
# Lead
@C s 12/1 10/1 8/1 10/1 s 12/1p 10/1 8/1 10/1 q 8/2b e 10/1 8/1 |
@Dm7 q 10/2b.5 q 8/2 e 10/3 8/3 q 10/3~ |
@E7 e 7/3s 9/3 e 7/2 9/2 h 7/2~ |
@D q x/5+x/4 e 5/5 7/4 q x/5+x/4 e 5/5 7/4 |
# Bridge
@E5 s 0/6 0/6 3/6 0/6 s 5/6 0/6 3/6 0/6 q 0/6+2/5+2/4 q (2)/5 |
@Am7 e. 3/6 s 5/6 e 5/6 3/6 q 5/5h e 7/5 5/5 |
@Em q <12>/1+<12>/2+<12>/3 @D5 q <7>/3+<7>/4 @Dsus4 h <5>/4+<5>/5+<5>/6 |
@Am 3{ q 5/1 8/1 5/1 } h 7/2b1.5~ |
# Outro
t 5/1 8/1 5/1 8/1 5/1 8/1 5/1 8/1 q 7/2 h 5/2~ |
@Em7 e 7/3 5/3 7/4 5/4 7/5 5/5 q 7/6 |
@E q 0/6+2/5+2/4+1/3+0/2+0/1 @G q 3/6+2/5+0/4+0/3+0/2+3/1 @Bm7b5 h x/5+3/4+2/3+0/2+1/1 |
@E w 0/6+2/5+2/4+1/3+0/2+0/1~ |
`;

const STANDARD = ["E", "B", "G", "D", "A", "E"];
const KEYS = ["E", "F", "F#", "G", "Ab", "A", "Bb", "B", "C", "C#", "D", "Eb"];
const nameChords = TOOLS.find((tool) => tool.id === "name-chords");
const plain = parse(SONG.replaceAll(/@\S+\s*/g, ""));
const beats = plain.measures.reduce((sum, measure) => sum + measure.beats.length, 0) - 1;

/**
 * SONG forty times around the circle of fifths: 800 measures, about a hundred lines on a wide screen. Long enough to feel what
 * an edit costs when the whole tab redraws.
 */
export const LONG_SONG = Array.from({ length: 40 }, (_, i) => ((i * 7) % 12) - 5)
  .map((shift, i) => {
    const moved = applyTool(plain, { from: 0, to: beats }, STANDARD, transpose(shift)).score;
    const named = nameChords
      ? applyTool(moved, { from: 0, to: beats }, STANDARD, nameChords).score
      : moved;

    return `# Section ${i + 1}\n@key:${KEYS.at(shift % 12)}m ${format(named)}`;
  })
  .join("\n");
