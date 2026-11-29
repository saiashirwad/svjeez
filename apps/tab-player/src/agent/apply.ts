import { parse } from "@svjeez/tab";
import type { BeatRange } from "@svjeez/tab";
import { Match } from "effect";
import type { AgentCommand } from "./protocol.ts";
import { checkRange, rangeOfMeasures, replaceSelection, runTool } from "../doc/edits.ts";
import { highlighterOf, highlighters, toolOf, tools } from "../registry.ts";
import { words } from "../doc/score.ts";
import { changed, edited, undone } from "../app/state.ts";
import type { TabPlayerModel } from "../app/state.ts";

/** Runs a tool on the selected beats. Throws a readable error when nothing is selected or the edit fails. */
export const withTool = (model: TabPlayerModel, id: string): TabPlayerModel => {
  const tool = toolOf(id);
  const range = model.doc.selected;

  if (!tool) {
    throw new Error(`No tool "${id}". Tools: ${tools.map((t) => t.id).join(", ")}.`);
  }
  if (!range) {
    throw new Error("Nothing is selected.");
  }

  return edited(model, runTool(model.doc.score, range, words(model.tuning), tool), range);
};

/** Adds a highlight layer over `target`. */
export const withLayer = (
  model: TabPlayerModel,
  id: string,
  target: BeatRange | "all",
): TabPlayerModel => changed(model, { layers: [...model.doc.layers, { id, range: target }] });

/** The beats of measures `a` to `b` of the score, counted from 1. */
const measuresOf = (model: TabPlayerModel, [a, b]: readonly [number, number]) =>
  rangeOfMeasures(parse(model.doc.score), a, b);

const undoneOrFail = (model: TabPlayerModel) => {
  const before = undone(model);

  if (!before) {
    throw new Error("Nothing to undo.");
  }

  return before;
};

const selectedOrFail = (model: TabPlayerModel, hint: string) => {
  if (!model.doc.selected) {
    throw new Error(`Nothing is selected. ${hint}`);
  }

  return model.doc.selected;
};

/**
 * A command from an agent, applied through the same paths as the page's own controls. Throws a readable error the
 * agent gets back in its acknowledgement.
 */
export const applyAgentCommand = (model: TabPlayerModel, command: AgentCommand): TabPlayerModel =>
  Match.value(command).pipe(
    Match.discriminatorsExhaustive("type")({
      select: ({ args }) => {
        const range = "measures" in args ? measuresOf(model, args.measures) : args;
        checkRange(parse(model.doc.score), range);

        return { ...model, doc: { ...model.doc, selected: range } };
      },
      selection: ({ args }) => {
        const selected = selectedOrFail(model, "Use select or measures first.");

        return edited(model, replaceSelection(model.doc.score, selected, args.text), selected);
      },
      score: ({ args }) => {
        parse(args.text);

        return changed(model, { score: args.text });
      },
      tool: ({ args }) => withTool(model, args.id),
      highlight: ({ args }) => {
        if (!highlighterOf(args.id)) {
          throw new Error(
            `No highlighter "${args.id}". Highlighters: ${highlighters.map((h) => h.id).join(", ")}.`,
          );
        }
        const target = args.measures
          ? measuresOf(model, args.measures)
          : args.range === "all"
            ? "all"
            : selectedOrFail(model, "Pass all, or measures a b.");

        return withLayer(model, args.id, target);
      },
      unhighlight: ({ args: { index } }) => {
        const { layers } = model.doc;

        if (index === "all") {
          return changed(model, { layers: [] });
        }
        if (!Number.isInteger(index) || index < 1 || index > layers.length) {
          throw new Error(`No highlight ${index}. There are ${layers.length}.`);
        }

        return changed(model, { layers: layers.filter((_, i) => i !== index - 1) });
      },
      undo: () => undoneOrFail(model),
    }),
  );
