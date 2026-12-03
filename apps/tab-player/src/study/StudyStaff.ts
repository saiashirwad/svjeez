import { Mount } from "@effect/ui";
import type { Html } from "@effect/ui/html";
import { pointIn, rowPlayer } from "@svjeez/tab/page";
import type { TabPlayer } from "@svjeez/tab/page";
import { Effect, Schema, Stream } from "effect";
import { Queue } from "effect";
import type { TabPlayerMessage } from "../app/state.ts";
import { Drawing } from "../queries/DrawTab.ts";
import { drawMarks, noteNear, NoteMark } from "../stage/notes.ts";
import { Playback } from "../stage/playback.ts";
import { stackIn } from "../stage/Stage.ts";

type H = Html.H<TabPlayerMessage>;

const SVG = "http://www.w3.org/2000/svg";

const StaffArgs = {
  drawing: Drawing,
  /** Seconds on the player's clock where the drawing's first beat plays. */
  offset: Schema.Finite,
  /** How many strings the staff has. */
  strings: Schema.Int,
  marks: Schema.Array(NoteMark),
};

/** A note of the staff clicked: the beat's number in the drawing and its string. */
export interface StaffClick {
  readonly beat: number;
  readonly string: number;
}

/**
 * The measures drawn by the same rows the score is, only larger, with the playback cursor following the page's player
 * and marks over the notes. A click on a note reports it; the page decides what picking one means.
 */
export const AttachStaff = Mount.makeStream(
  "AttachStaff",
  { args: StaffArgs },
  (node: HTMLElement, _args, changes) =>
    Stream.unwrap(
      Effect.gen(function* () {
        const playback = yield* Playback;

        return Stream.callback<StaffClick>((queue) =>
          Effect.gen(function* () {
            const stack = stackIn(node);
            const layer = document.createElementNS(SVG, "g");
            layer.setAttribute("pointer-events", "none");
            stack.over.append(layer);
            let args: Schema.Struct.Type<typeof StaffArgs> | undefined;
            let cursor: TabPlayer | undefined;
            let time = 0;
            let playing = false;
            let recolored: ReadonlyArray<SVGElement> = [];

            const follow = () => {
              if (cursor && args) {
                const local = time - args.offset;

                // Before or after the measures the cursor is out of sight, at the end.
                cursor.seek(
                  playing && local > -0.05 && local < args.drawing.timeline.duration
                    ? Math.max(0, local)
                    : args.drawing.timeline.duration,
                );
              }
            };
            const paint = () => {
              for (const element of recolored) {
                element.style.removeProperty("fill");
              }
              recolored = [];

              if (!args) {
                layer.replaceChildren();

                return;
              }
              const { timeline } = args.drawing;
              const firsts = new Map<number, number>();

              drawMarks(layer, timeline, args.strings, args.marks);
              for (const beat of timeline.beats) {
                firsts.set(
                  beat.measure,
                  Math.min(firsts.get(beat.measure) ?? beat.index, beat.index),
                );
              }
              for (const mark of args.marks) {
                const beat = timeline.beats[mark.beat];

                if (mark.kind === "picked" && beat) {
                  const number = stack.rows.children[beat.line]?.querySelector<SVGElement>(
                    `[data-svz-id="fret.${beat.measure}.${beat.index - (firsts.get(beat.measure) ?? 0)}.${mark.string}"]`,
                  );

                  if (number) {
                    number.style.fill = "var(--accent)";
                    recolored = [...recolored, number];
                  }
                }
              }
            };
            // The note under a pointer, when it is close enough to mean it.
            const noteAt = (event: MouseEvent): StaffClick | undefined =>
              args &&
              noteNear(
                args.drawing.timeline,
                args.strings,
                pointIn(stack.over, event.clientX, event.clientY),
              );
            const click = (event: MouseEvent) => {
              const hit = noteAt(event);

              if (hit) {
                Queue.offerUnsafe(queue, hit);
              }
            };
            const hover = (event: MouseEvent) => {
              node.style.cursor = noteAt(event) ? "pointer" : "default";
            };
            node.addEventListener("click", click);
            node.addEventListener("pointermove", hover);
            yield* Effect.addFinalizer(() =>
              Effect.sync(() => {
                node.removeEventListener("click", click);
                node.removeEventListener("pointermove", hover);
                stack.stop();
                cursor?.destroy();
              }),
            );
            yield* Stream.runForEach(playback.changes, (transport) =>
              Effect.sync(() => {
                time = transport.time;
                playing = transport.playing;
                follow();
              }),
            ).pipe(Effect.forkScoped);
            yield* Stream.runForEach(changes, (next) =>
              Effect.sync(() => {
                if (args?.drawing !== next.drawing) {
                  cursor?.destroy();
                  stack.show(next.drawing);
                  cursor = rowPlayer(stack.under, stack.rows, next.drawing.timeline, {
                    // No band over the measure: it is all there is.
                    marks: {
                      ...(next.drawing.marks.cursor && { cursor: next.drawing.marks.cursor }),
                      ...(next.drawing.marks.playing && { playing: next.drawing.marks.playing }),
                    },
                  });
                }
                args = next;
                follow();
                paint();
              }),
            );
          }),
        );
      }),
    ),
);

/** The staff host: the measures as the score draws them. */
export const StudyStaff = (
  h: H,
  options: {
    readonly drawing: Drawing | undefined;
    readonly offset: number;
    readonly strings: number;
    readonly marks: ReadonlyArray<NoteMark>;
    readonly onClick: (click: StaffClick) => TabPlayerMessage;
  },
) => {
  const { drawing, offset, strings, marks, onClick } = options;
  const host = h.div.class("tab", "study-staff");

  return drawing
    ? host.onMount(AttachStaff({ drawing, offset, strings, marks }).pipe(Mount.map(onClick)))
    : host;
};
