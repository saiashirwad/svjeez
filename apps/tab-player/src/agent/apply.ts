import { leadsheet, parse, tuningPitches } from "@svjeez/tab";
import type { BeatRange } from "@svjeez/tab";
import { Match, Result } from "effect";
import type { AgentCommand } from "./protocol.ts";
import { inside, rangeOfMeasures, replaceSelection, runTool } from "../doc/edits.ts";
import { EditRefused, fromTab } from "../doc/errors.ts";
import type { EditError } from "../doc/errors.ts";
import { highlighters, tools } from "../registry.ts";
import { words } from "../doc/score.ts";
import { changed, edited, undone } from "../app/state.ts";
import { propose } from "../app/vary.ts";
import { practiceItem } from "../practice/agent.ts";
import type { TabPlayerModel } from "../app/state.ts";

type Applied = Result.Result<TabPlayerModel, EditError>;

const selectedOr = (model: TabPlayerModel, hint: string): Result.Result<BeatRange, EditRefused> =>
  model.doc.selected
    ? Result.succeed(model.doc.selected)
    : Result.fail(
        new EditRefused({
          message: hint === "" ? "Nothing is selected." : `Nothing is selected. ${hint}`,
        }),
      );

/** Runs a tool on the selected beats. */
export const withTool = (model: TabPlayerModel, id: string): Applied => {
  const tool = tools.find((t) => t.id === id);

  if (!tool) {
    return Result.fail(
      new EditRefused({ message: `No tool "${id}". Tools: ${tools.map((t) => t.id).join(", ")}.` }),
    );
  }

  return selectedOr(model, "").pipe(
    Result.flatMap((range) =>
      runTool(model.doc.score, range, words(model.tuning), tool).pipe(
        Result.map((edit) => edited(model, edit, range)),
      ),
    ),
  );
};

/** A command from an agent, applied through the same paths as the page's own controls. */
export const applyAgentCommand = (model: TabPlayerModel, command: AgentCommand): Applied =>
  Match.value(command).pipe(
    Match.discriminatorsExhaustive("type")({
      select: ({ args }) =>
        fromTab(() => parse(model.doc.score)).pipe(
          Result.flatMap((score) =>
            "measures" in args
              ? rangeOfMeasures(score, args.measures[0], args.measures[1])
              : inside(score, args),
          ),
          Result.map((selected) => ({ ...model, doc: { ...model.doc, selected } })),
        ),
      selection: ({ args }) =>
        selectedOr(model, "Use select or measures first.").pipe(
          Result.flatMap((selected) =>
            replaceSelection(model.doc.score, selected, args.text).pipe(
              Result.map((edit) => edited(model, edit, selected)),
            ),
          ),
        ),
      score: ({ args }) =>
        fromTab(() => parse(args.text)).pipe(
          Result.map(() => changed(model, { score: args.text })),
        ),
      tool: ({ args }) => withTool(model, args.id),
      tuning: ({ args: { notes } }): Applied =>
        notes.length < 1 || notes.length > 12
          ? Result.fail(new EditRefused({ message: "A tuning has 1 to 12 strings." }))
          : fromTab(() => tuningPitches(notes)).pipe(
              Result.map(() => ({ ...model, tuning: notes.join(" ") })),
            ),
      highlight: ({ args }): Applied => {
        if (!highlighters.some((h) => h.id === args.id)) {
          return Result.fail(
            new EditRefused({
              message: `No highlighter "${args.id}". Highlighters: ${highlighters.map((h) => h.id).join(", ")}.`,
            }),
          );
        }
        const { measures } = args;
        const target: Result.Result<BeatRange | "all", EditError> = measures
          ? fromTab(() => parse(model.doc.score)).pipe(
              Result.flatMap((score) => rangeOfMeasures(score, measures[0], measures[1])),
            )
          : args.range === "all"
            ? Result.succeed("all")
            : selectedOr(model, "Pass all, or measures a b.");

        return target.pipe(
          Result.map((range) =>
            changed(model, { layers: [...model.doc.layers, { id: args.id, range }] }),
          ),
        );
      },
      unhighlight: ({ args: { index } }): Applied => {
        const { layers } = model.doc;

        if (index === "all") {
          return Result.succeed(changed(model, { layers: [] }));
        }

        return index < 1 || index > layers.length
          ? Result.fail(
              new EditRefused({ message: `No highlight ${index}. There are ${layers.length}.` }),
            )
          : Result.succeed(changed(model, { layers: layers.filter((_, i) => i !== index - 1) }));
      },
      // Only checked here: the library makes the score (see AnnounceNewScore).
      newscore: ({ args }): Applied =>
        fromTab(() => leadsheet(args.text)).pipe(Result.map(() => model)),
      propose: ({ args }): Applied => propose(model, args.measures, args.variations),
      // Only checked here: the page keeps the item (see ReceivedAgentCommand).
      practice: ({ args }): Applied => practiceItem(model, args).pipe(Result.map(() => model)),
      undo: (): Applied => {
        const before = undone(model);

        return before
          ? Result.succeed(before)
          : Result.fail(new EditRefused({ message: "Nothing to undo." }));
      },
    }),
  );
