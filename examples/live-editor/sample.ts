import type { Files } from "@svjeez/live";

/** The module a scene imports its font from. The page provides it, since a browser cannot load a font by name. */
export const FONT_MODULE = "example-fonts";

const NOTE_CARD = `import { component, ease, enter, group, moved, rect, shape, span, text, track } from "svjeez";
import { sans } from "${FONT_MODULE}";

// A props schema is any Standard Schema; this one also writes itself as JSON Schema,
// and its "x-ui" hints tell an editor which control to draw for each prop.
const isReveal = (value) => value === "fade" || value === "wipe";

export const noteCard = component({
  name: "NoteCard",
  props: {
    "~standard": {
      version: 1,
      vendor: "example",
      validate: (value) => {
        const { width = 240, reveal = "fade", accent = "#7c3aed", note = "Bring a friend." } = value;

        return typeof width === "number" && isReveal(reveal)
          ? { value: { width, reveal, accent, note } }
          : { issues: [{ message: "width is a number; reveal is fade or wipe" }] };
      },
      jsonSchema: {
        input: () => ({
          type: "object",
          properties: {
            width: {
              type: "number",
              minimum: 180,
              maximum: 320,
              "x-ui": { control: "slider", step: 4 },
            },
            reveal: {
              type: "string",
              enum: ["fade", "wipe"],
              "x-ui": { control: "segmented" },
            },
            accent: { type: "string", format: "color" },
            note: { type: "string", title: "Note" },
          },
        }),
        output: () => ({}),
      },
    },
  },
  render: ({ width, reveal, accent, note }) =>
    group(
      {
        motion: [reveal === "fade" && enter(span(1.7, 0.7), { from: { opacity: 0, scale: 0.96 } })],
        clip:
          reveal === "wipe"
            ? track(moved(rect(0, 116), [-3, -3])).to(
                moved(rect(width + 6, 116), [-3, -3]),
                span(1.7, 0.7),
                ease.inOut,
              )
            : undefined,
      },
      [
        shape({
          id: "frame",
          geometry: rect(width, 110, { radius: 14 }),
          fill: "#1e293b",
          stroke: { paint: accent, width: 2 },
        }),
        shape({
          geometry: rect(4, 46, { radius: 2 }),
          at: [20, 55],
          anchor: "left",
          fill: accent,
        }),
        text(
          { id: "note", font: sans, size: 15, fill: "#e2e8f0", at: [38, 55], anchor: "left" },
          note,
        ),
      ],
    ),
});
`;

const DESIGN = `import {
  arrow,
  circle,
  ease,
  enter,
  group,
  radial,
  rect,
  ref,
  scene,
  shape,
  span,
  text,
  track,
} from "svjeez";
import { param } from "svjeez/params";
import { sans } from "${FONT_MODULE}";
import { noteCard } from "./components/note-card.ts";

export const params = {
  guest: param.text("Ada", { label: "Guest", maxLength: 24 }),
};

export default ({ guest }) =>
  scene({ size: [420, 520], duration: 4, loop: false, title: "Invitation" }, () =>
    group({ id: "invitation" }, [
      shape({ id: "paper", geometry: rect(420, 520), fill: "#0f172a" }),
      shape({
        geometry: rect(420, 520),
        fill: radial({ center: "top", stops: ["#6366f126", "#6366f100"] }),
      }),
      shape({
        geometry: rect(388, 488, { radius: 12 }),
        at: [16, 16],
        fill: "#00000000",
        stroke: { paint: "#1e293b", width: 1 },
      }),
      text(
        {
          font: sans,
          size: 12,
          fill: "#f59e0b",
          at: [210, 76],
          anchor: "baseline",
          motion: [enter(span(0.1, 0.5), { from: { opacity: 0, offset: [0, 8] } })],
        },
        "AN INVITATION",
      ),
      text(
        {
          id: "title",
          font: sans,
          size: 34,
          fill: "#f8fafc",
          at: [210, 122],
          anchor: "baseline",
          motion: [enter(span(0.2, 0.6), { from: { opacity: 0, offset: [0, 12] } })],
        },
        "You are invited",
      ),
      text(
        {
          font: sans,
          size: 16,
          fill: "#94a3b8",
          at: [210, 154],
          anchor: "baseline",
          motion: [enter(span(0.35, 0.6), { from: { opacity: 0, offset: [0, 12] } })],
        },
        "Dear " + guest + ", join us.",
      ),
      shape({
        id: "seal",
        geometry: circle(26),
        at: [210, 228],
        anchor: "center",
        origin: "center",
        fill: "#f59e0b",
        stroke: { paint: "#fcd34d", width: 2 },
        scale: track(0).to(1, span(0.8, 0.6), { curve: ease.pop }),
      }),
      arrow({
        id: "pointer",
        from: ref("seal").bottom,
        to: ref("note").top,
        inset: 8,
        stroke: { paint: "#f59e0b", width: 2 },
        draw: track(0).to(1, span(1.4, 0.45), { curve: ease.out }),
      }),
      group({ id: "slot", at: [210, 312], anchor: "top" }, [
        noteCard({ id: "note", width: 240, reveal: "fade", accent: "#7c3aed", note: "Bring a friend." }),
      ]),
      text(
        {
          font: sans,
          size: 12,
          fill: "#64748b",
          at: [210, 472],
          anchor: "baseline",
          motion: [enter(span(2.3, 0.6))],
        },
        "Saturday at seven · RSVP by Friday",
      ),
    ]),
  );
`;

export const INITIAL_FILES: Files = {
  "design.ts": DESIGN,
  "components/note-card.ts": NOTE_CARD,
};

/** The scene renders from this file. */
export const ENTRY = "design.ts";
