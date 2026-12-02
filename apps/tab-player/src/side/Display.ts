import type { Html } from "@effect/ui/html";
import type { TabPlayerMessage, TabPlayerModel } from "../app/state.ts";
import { LookEditor } from "../bar/LookEditor.ts";
import { Basics } from "../bar/Settings.ts";

/** The sidebar's Display section: score size, tuning, look sliders, highlight layers, and look config. */
export const Display = (
  h: Html.H<TabPlayerMessage>,
  options: { readonly model: TabPlayerModel; readonly tuning: ReadonlyArray<string> },
) =>
  h.div
    .class("side-stack")
    .children(
      h.section
        .class("side-block", "side-display")
        .children(Basics(h, options.model, options.tuning), LookEditor(h, options.model)),
    );
