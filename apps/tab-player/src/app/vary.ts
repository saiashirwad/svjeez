import { parse } from "@svjeez/tab";
import { Result } from "effect";
import { measuresOfRange, rangeOfMeasures } from "../doc/edits.ts";
import { EditRefused, fromTab } from "../doc/errors.ts";
import type { EditError } from "../doc/errors.ts";
import {
  added,
  changedVariation,
  cycled,
  removed,
  setAt,
  textOfMeasures,
  withMeasures,
} from "../product/variations.ts";
import type { Proposed, VariationAction } from "../product/variations.ts";
import { edited } from "./state.ts";
import type { TabPlayerModel } from "./state.ts";

/** What the variations panel did, or why it could not. */
type Varied = Result.Result<TabPlayerModel, EditError>;

const newId = () => crypto.randomUUID().slice(0, 8);

const refused = (message: string) => Result.fail(new EditRefused({ message }));

/** The score with the audition in place of its measures: what the page shows and plays. Nothing when none is on. */
export const auditioned = ({ doc, variations: { open, audition, sets } }: TabPlayerModel) => {
  const text = open
    ? setAt(sets, open)?.variations.find((each) => each.id === audition)?.text
    : undefined;

  return open && text !== undefined
    ? Result.getOrUndefined(withMeasures(doc.score, open, text))?.score
    : undefined;
};

/** The model showing variation `audition` (or the score as it is) with those measures selected, to loop. */
const showing = (model: TabPlayerModel, audition: string | null): Varied => {
  const { open, sets } = model.variations;
  const set = open ? setAt(sets, open) : undefined;
  const text = set?.variations.find((each) => each.id === audition)?.text;

  if (!open || !set) {
    return refused("The variations are not open.");
  }
  if (audition !== null && text === undefined) {
    return refused("That variation is gone.");
  }
  const variations = { ...model.variations, audition, renaming: null };
  const shown =
    text === undefined
      ? fromTab(() => parse(model.doc.score)).pipe(
          Result.flatMap((score) => rangeOfMeasures(score, open[0], open[1])),
        )
      : withMeasures(model.doc.score, open, text).pipe(Result.map((edit) => edit.range));

  return Result.map(shown, (selected) => ({
    ...model,
    doc: { ...model.doc, selected },
    variations,
  }));
};

/** The panel's actions on the page. Auditioning changes only what is shown; a variation used is an edit like any other. */
export const vary = (model: TabPlayerModel, action: VariationAction): Varied => {
  const { variations } = model;
  const { open } = variations;
  const set = open && setAt(variations.sets, open);

  switch (action._tag) {
    case "Open": {
      const parsed = fromTab(() => parse(model.doc.score));

      if (!model.doc.selected || Result.isFailure(parsed)) {
        return refused("Select measures first.");
      }
      const measures = measuresOfRange(parsed.success, model.doc.selected);

      return Result.succeed({
        ...model,
        variations: { ...variations, open: measures, audition: null, renaming: null },
      });
    }
    case "Close":
      return open
        ? showing(model, null).pipe(
            Result.map((shown) => ({
              ...shown,
              variations: { ...shown.variations, open: null },
            })),
          )
        : Result.succeed(model);
    case "Keep": {
      if (!open) {
        return refused("Open the variations first.");
      }

      return textOfMeasures(model.doc.score, open).pipe(
        Result.flatMap((text) => {
          const same = set?.variations.find((each) => each.text === text);

          return same
            ? refused(`That is already kept as ${same.label}.`)
            : Result.succeed({
                ...model,
                variations: {
                  ...variations,
                  sets: added(variations.sets, open, [{ text }], "you", Date.now(), newId),
                },
              });
        }),
      );
    }
    case "Audition":
      return showing(model, action.id);
    case "Cycle":
      return set
        ? showing(model, cycled(set, variations.audition, action.by))
        : Result.succeed(model);
    case "Use": {
      const variation = set?.variations.find((each) => each.id === action.id);

      if (!open || !variation) {
        return refused("That variation is gone.");
      }
      const parsed = fromTab(() => parse(model.doc.score));
      const old = Result.flatMap(parsed, (score) => rangeOfMeasures(score, open[0], open[1]));

      return Result.flatMap(old, (range) =>
        withMeasures(model.doc.score, open, variation.text).pipe(
          Result.flatMap((edit) =>
            fromTab(() => {
              const next = edited(model, edit, range);

              return {
                ...next,
                variations: { ...next.variations, audition: null, renaming: null },
              };
            }),
          ),
        ),
      );
    }
    case "Delete": {
      const next = { ...variations, sets: removed(variations.sets, action.id), renaming: null };

      return variations.audition === action.id
        ? showing({ ...model, variations: next }, null).pipe(
            Result.orElse(() =>
              Result.succeed({ ...model, variations: { ...next, audition: null } }),
            ),
          )
        : Result.succeed({ ...model, variations: next });
    }
    case "StartRename": {
      const label = set?.variations.find((each) => each.id === action.id)?.label;

      return label === undefined
        ? Result.succeed(model)
        : Result.succeed({
            ...model,
            variations: { ...variations, renaming: { id: action.id, text: label } },
          });
    }
    case "TypeRename":
      return Result.succeed({
        ...model,
        variations: variations.renaming
          ? { ...variations, renaming: { ...variations.renaming, text: action.text } }
          : variations,
      });
    case "CommitRename": {
      const { renaming } = variations;

      return Result.succeed({
        ...model,
        variations: {
          ...variations,
          renaming: null,
          sets:
            renaming && renaming.text.trim() !== ""
              ? changedVariation(variations.sets, renaming.id, { label: renaming.text.trim() })
              : variations.sets,
        },
      });
    }
    case "CancelRename":
      return Result.succeed({ ...model, variations: { ...variations, renaming: null } });
  }
};

/**
 * An agent's options for measures `a` to `b`, added to their set without touching the score. The panel opens on them,
 * with those measures selected, so they can be auditioned. Each text must replace the measures as it is.
 */
export const propose = (
  model: TabPlayerModel,
  measures: readonly [number, number],
  items: ReadonlyArray<Proposed>,
): Varied => {
  if (items.length === 0) {
    return refused("Give at least one variation.");
  }
  const range = [Math.min(...measures), Math.max(...measures)] as const;

  for (const [i, item] of items.entries()) {
    const fits = withMeasures(model.doc.score, range, item.text);

    if (Result.isFailure(fits)) {
      return refused(
        `Variation ${i + 1}${item.label ? ` (${item.label})` : ""}: ${fits.failure.message}`,
      );
    }
  }

  return fromTab(() => parse(model.doc.score)).pipe(
    Result.flatMap((score) => rangeOfMeasures(score, range[0], range[1])),
    Result.map((selected) => ({
      ...model,
      doc: { ...model.doc, selected },
      variations: {
        ...model.variations,
        open: range,
        audition: null,
        renaming: null,
        sets: added(model.variations.sets, range, items, "agent", Date.now(), newId),
      },
    })),
  );
};
