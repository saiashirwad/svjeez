import { Subscription } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { Effect, Option, Stream } from "effect";
import { AsyncResult } from "effect/reactivity";
import { DrawScene } from "../queries/DrawScene.ts";
import { CARD_SIZE, HEIRLOOM, stitchSeconds } from "../work/card.ts";
import { GROUNDS, WEAVES, YARNS } from "../work/materials.ts";
import { Card } from "../controls/Card.ts";
import { Age } from "../controls/Age.ts";
import { Cloths, dyeArgs, patchArgs } from "../controls/Cloths.ts";
import { Patterns, shownPatterns, thumbArgs } from "../controls/Patterns.ts";
import { Pins } from "../controls/Pins.ts";
import { Ranges } from "../controls/Ranges.ts";
import { Ways } from "../controls/Ways.ts";
import { Yarns } from "../controls/Yarns.ts";
import { drawnFor, RootStyle } from "../ui/Svg.ts";
import {
  CopyCode,
  CopyLink,
  ImportImage,
  MakePin,
  SavePins,
  SaveLook,
  ScrollUp,
} from "./commands.ts";
import { cardLook, codeOf, rootStyle, tuned } from "./look.ts";
import { groundIds, initialModel, StudioMessage, StudioModel, weaveIds } from "./state.ts";
import type { Look } from "./state.ts";

/** The card as the model has it: at rest, or worked in at the look's pace, its ids under this run. */
const cardArgs = (model: StudioModel) => {
  const look = {
    ...cardLook(model.look),
    image: model.look.pattern === "image" ? model.image : 0,
  };
  return model.needle === "still"
    ? { spec: { _tag: "Card" as const, look }, prefix: "card-" }
    : {
        spec: {
          _tag: "Stitch" as const,
          look,
          pace: model.look.pace,
          masked: model.needle === "stitching",
        },
        prefix: `run-${model.run}-`,
      };
};

/** The layers of age for the card's pattern, each by the hand that worked it. */
const agedArgs = (model: StudioModel) => {
  const { pattern, seed } = cardLook(model.look);
  return HEIRLOOM.map((layer) => ({
    spec: {
      _tag: "Heirloom" as const,
      layer,
      pattern,
      seed: seed ?? 3,
      image: pattern === "image" ? model.image : 0,
    },
    prefix: `age-${layer}-`,
  }));
};

const StudioDef = Html.component({
  name: "Studio",
  model: StudioModel,
  message: StudioMessage,
  // Each drawing is cached by what it shows. Colours, sheen and dye are CSS variables, so changing them draws nothing.
  queries: {
    card: { query: DrawScene, args: ({ model }) => cardArgs(model) },
    // The cloth is drawn apart from the work, once per weave, so the needle never repaints it.
    // The layers age lays over the card are drawn once per pattern and hand; CSS shows them as the cloth ages.
    aged: { queryMany: DrawScene, args: ({ model }) => agedArgs(model) },
    cloth: {
      query: DrawScene,
      args: ({ model }) => ({
        spec: { _tag: "Swatch" as const, weave: model.look.weave, size: CARD_SIZE, dye: null },
        prefix: "cloth-",
      }),
    },
    thumbs: {
      queryMany: DrawScene,
      args: ({ model }) => shownPatterns(model).map((id) => thumbArgs(model, id)),
    },
    patches: { queryMany: DrawScene, args: () => weaveIds.map((id) => patchArgs(id)) },
    dyes: { queryMany: DrawScene, args: ({ model }) => groundIds.map((id) => dyeArgs(model, id)) },
  },
});

export const Studio = StudioDef.make({
  init: () => initialModel(),
  update: ($, message) => {
    const { model } = $;
    const { look } = model;
    // Any change of look puts the card back at rest.
    const choose = (next: Look, open = model.open) =>
      $.set({ ...model, look: next, needle: "still", open }).run(SaveLook.make({ look: next }));
    const stitch = (next: Look) =>
      $.set({
        ...model,
        look: next,
        needle: "stitching",
        run: model.run + 1,
        seconds: stitchSeconds(cardLook(next), next.pace),
      }).run(SaveLook.make({ look: next }));

    return StudioMessage.match(message, {
      PickedPattern: ({ pattern }) => choose({ ...look, pattern }),
      // A yarn brings its own thread, and a colourway its own skeins: what was tuned or picked apart goes.
      PickedYarn: ({ yarn }) => {
        const { pitch: _p, float: _f, sheen: _s, finish: _x, hand: _h, ...rest } = look;
        return choose({ ...rest, yarn });
      },
      PickedWay: ({ way }) => {
        const { gold: _g, saffron: _s, ivory: _i, magenta: _m, green: _r, ...rest } = look;
        return choose({ ...rest, way }, null);
      },
      PickedSkein: ({ slot, way }) => {
        const { [slot]: _, ...rest } = look;
        return choose(way === look.way ? rest : { ...rest, [slot]: way }, null);
      },
      ToggledSlot: ({ slot }) => $.evolve({ open: model.open === slot ? null : slot }),
      DyedOwn: ({ slot, colour }) => choose({ ...look, [slot]: colour }),
      Tuned: ({ key, value }) => choose({ ...look, [key]: value }),
      // Age only recolours and fades what is laid over the card, so the needle goes on.
      PickedAge: ({ age }) => {
        const { age: _, ...rest } = look;
        const next = age > 0 ? { ...rest, age } : rest;
        return $.set({ ...model, look: next }).run(SaveLook.make({ look: next }));
      },
      ToggledLamp: () => $.evolve({ lamp: !model.lamp }),
      PickedFinish: ({ finish }) => choose({ ...look, finish }),
      PickedWeave: ({ weave }) => choose({ ...look, weave }),
      PickedGround: ({ ground }) => choose({ ...look, ground }),
      ClickedStitch: () => stitch(look),
      PickedPace: ({ pace }) => stitch({ ...look, pace }),
      FinishedStitch: ({ run }) =>
        run === model.run && model.needle === "stitching"
          ? $.evolve({ needle: "stitched" })
          : model,
      ClickedKeep: () => $.run(MakePin.make({ look })),
      Kept: ({ pin }) => {
        const pins = [...model.pins, pin];
        return $.evolve({ pins }).run(SavePins.make({ pins }));
      },
      ClickedPin: ({ index }) => {
        const pin = model.pins[index];
        return pin ? choose(pin.look).run(ScrollUp.make()) : model;
      },
      ClickedForget: ({ index }) => {
        const pins = model.pins.filter((_, at) => at !== index);
        return $.evolve({ pins }).run(SavePins.make({ pins }));
      },
      ClickedCopy: ({ what }) =>
        $.run(what === "link" ? CopyLink.make() : CopyCode.make({ text: codeOf(look) })),
      Copied: ({ what }) => $.evolve({ copied: what, copies: model.copies + 1 }),
      ExpiredCopied: () => $.evolve({ copied: null }),
      ChoseImage: ({ file }) => $.evolve({ note: null }).run(ImportImage.make({ file })),
      // A new image is a new drawing, and the first thing to see it on.
      Imported: () => {
        const next = { ...look, pattern: "image" as const };
        return $.set({
          ...model,
          look: next,
          needle: "still",
          image: model.image + 1,
          note: null,
        }).run(SaveLook.make({ look: next }));
      },
      FailedImport: ({ note }) => $.evolve({ note }),
    });
  },
  subscriptions: ({ model }) => [
    // Once the last row is in, the needle is done and the card is at rest, texture and all.
    model.needle === "stitching" &&
      Subscription.make("needle", model.run, () =>
        Stream.fromEffect(
          Effect.as(
            Effect.sleep(`${Math.round(model.seconds * 1000)} millis`),
            StudioMessage.FinishedStitch({ run: model.run }),
          ),
        ),
      ),
    // "Copied" shows a moment; copying again within it starts the moment over.
    model.copied !== null &&
      Subscription.make("copied", model.copies, () =>
        Stream.fromEffect(Effect.as(Effect.sleep("1200 millis"), StudioMessage.ExpiredCopied())),
      ),
  ],
  view: (h, model) =>
    h.div
      .class("app")
      .onMount(RootStyle({ style: rootStyle(model.look) }))
      .children(
        h.aside.children(
          h.h2.children("Pattern"),
          Patterns(h, model, h.queries.thumbs),
          h.h2.children("Colours"),
          Ways(h, model),
        ),
        h.main.children(
          Card(h, model, {
            cloth: Option.getOrUndefined(AsyncResult.value(h.queries.cloth))?.svg ?? "",
            svg: Option.getOrUndefined(AsyncResult.value(h.queries.card))?.svg ?? "",
            aged: agedArgs(model).map((args) => drawnFor(h.queries.aged, args)),
            settled:
              AsyncResult.isSuccess(h.queries.card) && !AsyncResult.isWaiting(h.queries.card),
          }),
          Pins(h, model),
        ),
        h.aside
          .class("right")
          .children(
            h.h2.children(
              "Cloth",
              h.span
                .class("readout")
                .children(
                  `· ${GROUNDS[model.look.ground].name} ${WEAVES[model.look.weave].name.toLowerCase()}`,
                ),
            ),
            Cloths(h, model, h.queries.patches, h.queries.dyes),
            Age(h, model),
            h.h2.children(
              "Thread",
              h.span
                .class("readout")
                .children(`· ${tuned(model.look) ? "own thread" : YARNS[model.look.yarn].name}`),
            ),
            Yarns(h, model),
            Ranges(h, model),
          ),
      ),
});
