import { ease, group, span, merge, line, rect, scene, shape, text, track } from "svjeez";
import type { Anim, Paint, Scene, Seconds, Vec } from "svjeez";
import { geist, mono } from "../../fonts/faces";

const WIDTH = 1600;
const HEIGHT = 900;
const DURATION = 8;
const FIRST = 226;
const PITCH = 41;
const SIZE = 23;
const COLUMNS = { time: 70, flight: 230, destination: 420, gate: 1010, status: 1170 } as const;
const AMBER = "#ffb000";

const STATUS = {
  "ON TIME": "#4ade80",
  BOARDING: AMBER,
  DELAYED: "#ff6b5e",
  "FINAL CALL": "#ff9f0a",
  "GATE CLOSED": "#9aa3ad",
  CANCELLED: "#ff6b5e",
  "CHECK-IN": "#64d2ff",
  "NEW GATE": "#c58aff",
} as const;

// flips: [status when the loop starts, status after the flip, seconds of the first flip, seconds of the flip back]
type Status = keyof typeof STATUS;
const STATUS_OF = new Map(Object.entries(STATUS));
type Row = readonly [string, string, string, string, Status, Status?, number?, number?];

const rows: ReadonlyArray<Row> = [
  ["06:15", "LH 1182", "FRANKFURT", "B12", "BOARDING", "FINAL CALL", 1.4, 5.6],
  ["06:20", "BA 0278", "LONDON HEATHROW", "A04", "ON TIME"],
  ["06:35", "AF 1641", "PARIS CHARLES DE GAULLE", "C21", "DELAYED", "ON TIME", 2.6, 6.4],
  ["06:40", "KL 1004", "AMSTERDAM SCHIPHOL", "B07", "CHECK-IN", "BOARDING", 3.4, 7.2],
  ["06:55", "IB 3166", "MADRID BARAJAS", "D15", "ON TIME"],
  ["07:05", "SK 0828", "COPENHAGEN KASTRUP", "A11", "ON TIME", "NEW GATE", 4.2, 7.0],
  ["07:10", "TP 0471", "LISBON HUMBERTO DELGADO", "C03", "DELAYED"],
  ["07:25", "LX 0345", "ZURICH", "B19", "CHECK-IN", "BOARDING", 1.9, 5.0],
  ["07:30", "AZ 0233", "ROME FIUMICINO", "D02", "ON TIME"],
  ["07:45", "OS 0412", "VIENNA SCHWECHAT", "A17", "GATE CLOSED", "CANCELLED", 2.2, 6.0],
  ["08:00", "EI 0605", "DUBLIN", "C14", "ON TIME"],
  ["08:10", "AY 0954", "HELSINKI VANTAA", "B03", "ON TIME", "DELAYED", 3.0, 6.8],
  ["08:25", "TK 1856", "ISTANBUL", "D09", "CHECK-IN"],
];

/** What the board shows besides its flights. */
export interface Board {
  /** The row under the pointer. */
  readonly hover?: number | undefined;
  /** The row clicked: highlighted, with its details in a strip below the rows. */
  readonly selected?: number | undefined;
  /** The last change of selection, which animates from `from` at scene time `at`; undefined once it has settled. */
  readonly change?: { readonly from: number | undefined; readonly at: Seconds } | undefined;
}

/** How long a selection takes to animate in. */
const SETTLE = 0.9;
/** How far each flight's boarding has got, by its status when the loop starts. */
const BOARDED: Record<Status, number> = {
  "ON TIME": 0.2,
  BOARDING: 0.58,
  DELAYED: 0.08,
  "FINAL CALL": 0.9,
  "GATE CLOSED": 1,
  CANCELLED: 0,
  "CHECK-IN": 0.04,
  "NEW GATE": 0.3,
};
const DETAIL = { x: 70, y: 748, width: WIDTH - 140, height: 96 } as const;

const ticker =
  "   ///   GATE CHANGES ARE ANNOUNCED ON THE BOARD   ///   PLEASE KEEP YOUR LUGGAGE WITH YOU   ///   SECURITY QUEUES ARE SHORTEST BEFORE 06:00   ";
const tickerSize = 19;
const tickerWidth = ticker.length * 0.6 * tickerSize;
const flap = (first: number, back: number) =>
  [
    [0, 1],
    [first, 1],
    [first + 0.11, 0],
    [first + 0.22, 1],
    [back, 1],
    [back + 0.11, 0],
    [back + 0.22, 1],
    [DURATION, 1],
  ] as Array<[number, number]>;
const swap = (first: number, back: number, showing: 0 | 1) => {
  const a = showing === 0 ? 1 : 0;

  return [
    [0, a],
    [first + 0.1, a],
    [first + 0.1001, 1 - a],
    [back + 0.1, 1 - a],
    [back + 0.1001, a],
    [DURATION, a],
  ] as Array<[number, number]>;
};

/** Minutes after midnight as a board's hh:mm. */
const clock = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

/** A flight's details: gate, boarding time, walk and how far boarding has got, its bar drawing in. */
const strip = (
  [time, flight, destination, gate, status]: Row,
  opacity: Anim<number>,
  eased: (from: number, to: number, delay?: number) => Anim<number>,
) => {
  const [hours = 0, minutes = 0] = time.split(":").map(Number);
  const departs = hours * 60 + minutes;
  const boarded = BOARDED[status];
  const seats = 180;
  const walk = 3 + ((gate.charCodeAt(0) * 7 + Number(gate.slice(1))) % 9);
  const bar = { x: 1040, y: DETAIL.y + 58, width: 420 };

  return group({ key: "detail", opacity }, [
    shape({
      geometry: rect(DETAIL.width, DETAIL.height, { radius: 8 }),
      at: [DETAIL.x, DETAIL.y],
      fill: "#121822",
      stroke: { paint: "#ffb00066", width: 1.5 },
    }),
    text(
      {
        font: geist,
        size: 30,
        at: [DETAIL.x + 30, DETAIL.y + 44],
        anchor: "baseline-left",
        fill: AMBER,
      },
      flight,
    ),
    text(
      {
        font: mono,
        size: 16,
        at: [DETAIL.x + 30, DETAIL.y + 74],
        anchor: "baseline-left",
        fill: "#e6e9ee",
      },
      destination,
    ),
    ...(
      [
        [500, "GATE", gate, AMBER],
        [640, "BOARDS", clock(departs - 30), "#e6e9ee"],
        [820, "WALK", `${walk} MIN`, "#e6e9ee"],
      ] as const satisfies ReadonlyArray<readonly [number, string, string, Paint]>
    ).flatMap(([x, name, words, fill]) => [
      text(
        { font: mono, size: 13, at: [x, DETAIL.y + 30], anchor: "baseline-left", fill: "#7d8793" },
        name,
      ),
      text({ font: mono, size: 30, at: [x, DETAIL.y + 70], anchor: "baseline-left", fill }, words),
    ]),
    text(
      {
        font: mono,
        size: 13,
        at: [bar.x, DETAIL.y + 30],
        anchor: "baseline-left",
        fill: "#7d8793",
      },
      `BOARDED  ${Math.round(boarded * seats)} / ${seats}`,
    ),
    text(
      {
        font: mono,
        size: 13,
        at: [bar.x + bar.width, DETAIL.y + 30],
        anchor: "baseline-right",
        fill: "#7d8793",
      },
      `GATE CLOSES ${clock(departs - 20)}`,
    ),
    shape({
      geometry: line([bar.x, bar.y], [bar.x + bar.width, bar.y]),
      stroke: { paint: "#232a36", width: 12, cap: "round" },
    }),
    ...(boarded > 0
      ? [
          shape({
            geometry: line([bar.x, bar.y], [bar.x + boarded * bar.width, bar.y]),
            stroke: { paint: AMBER, width: 12, cap: "round" },
            draw: eased(0, 1, 0.25),
          }),
        ]
      : []),
  ]);
};

/**
 * The board in `state`. A selection animates in on the scene's own timeline: each value that changes holds its new
 * value, jumps back to its old one at the change and eases to the new one, so the scene shows the new state at every
 * other time and needs no rebuild when the change settles but a replay one loop later.
 */
export default (state: Board): Scene => {
  const at = state.change && Math.min(state.change.at, DURATION - SETTLE);
  /** `to`, or eased to from `from` when the selection just changed. */
  const eased = (from: number, to: number, delay = 0) =>
    at === undefined || from === to
      ? to
      : track(to)
          .set(from, span(at, 0))
          .to(to, span(at + delay, SETTLE - delay), { curve: ease.out });
  const was = state.change ? state.change.from : state.selected;
  const shown = state.selected ?? was;
  const detail = shown === undefined ? undefined : rows[shown];

  return scene(
    {
      size: [WIDTH, HEIGHT],
      duration: DURATION,
      title: "Departures board",
      desc: "An airport departures board whose status cells flip while a ticker scrolls along the bottom. Clicking a flight shows its gate, boarding time and boarding progress.",
      loop: true,
    },
    () =>
      group([
        shape({ geometry: rect(WIDTH, HEIGHT), fill: "#0a0d12" }),
        shape({
          geometry: rect(WIDTH - 40, HEIGHT - 40, { radius: 14 }),
          at: [20, 20],
          stroke: { paint: "#5b6470", width: 1.5 },
        }),

        text(
          { font: geist, size: 54, at: [70, 100], anchor: "baseline-left", fill: AMBER },
          "DEPARTURES",
        ),
        text(
          { font: mono, size: 18, at: [70, 134], anchor: "baseline-left", fill: "#7d8793" },
          "TERMINAL 2  /  LEVEL 3",
        ),
        text(
          { font: mono, size: 44, at: [WIDTH - 70, 100], anchor: "baseline-right", fill: AMBER },
          "06:12",
        ),
        text(
          {
            font: mono,
            size: 15,
            at: [WIDTH - 70, 134],
            anchor: "baseline-right",
            fill: "#7d8793",
          },
          "LOCAL TIME  UTC+01",
        ),

        ...(["TIME", "FLIGHT", "DESTINATION", "GATE", "STATUS"] as const).map((label, i) =>
          text(
            {
              font: mono,
              size: 15,
              at: [Object.values(COLUMNS)[i] ?? 0, 190],
              anchor: "baseline-left",
              fill: "#7d8793",
            },
            label,
          ),
        ),
        shape({ geometry: line([70, 164], [WIDTH - 70, 164]), stroke: { paint: AMBER, width: 2 } }),
        shape({
          geometry: line([70, 202], [WIDTH - 70, 202]),
          stroke: { paint: "#ffffff40", width: 1 },
        }),

        shape({
          geometry: merge(
            ...rows.map((_, i) =>
              line(
                [70, FIRST + i * PITCH + PITCH / 2],
                [WIDTH - 70, FIRST + i * PITCH + PITCH / 2],
              ),
            ),
          ),
          stroke: { paint: "#ffffff1a", width: 0.75 },
        }),
        shape({
          geometry: merge(
            ...[330, 1000, 1160].map((x) =>
              line([x - 12, 202], [x - 12, FIRST + rows.length * PITCH - PITCH / 2]),
            ),
          ),
          stroke: { paint: "#ffffff12", width: 0.75, dash: [2, 5] },
        }),

        // The scan highlight steps down the rows and back.
        shape({
          geometry: rect(WIDTH - 140, PITCH),
          fill: "#ffb00012",
          offset: track<Vec>([70, FIRST - PITCH / 2])
            .to([70, FIRST - PITCH / 2 + 6 * PITCH], span(0, 4), { curve: ease.inOut })
            .to([70, FIRST - PITCH / 2], span(4, 4), { curve: ease.inOut }),
        }),

        ...rows.flatMap(([time, flight, destination, gate, status, other, first, back], i) => {
          const y = FIRST + i * PITCH;
          const cell = (label: string) =>
            text(
              {
                font: mono,
                size: SIZE,
                at: [0, 8],
                anchor: "baseline-left",
                fill: STATUS_OF.get(label),
              },
              label,
            );

          return group({ key: `row-${i}` }, [
            shape({
              geometry: rect(WIDTH - 140, PITCH),
              at: [70, y - PITCH / 2],
              fill: state.hover === i && state.selected !== i ? "#ffffff12" : "#ffffff00",
            }),
            shape({
              geometry: rect(WIDTH - 140, PITCH),
              at: [70, y - PITCH / 2],
              fill: "#ffb00026",
              opacity: eased(was === i ? 1 : 0, state.selected === i ? 1 : 0),
            }),
            shape({
              geometry: rect(5, PITCH - 8, { radius: 2.5 }),
              at: [56, y - PITCH / 2 + 4],
              fill: AMBER,
              opacity: eased(was === i ? 1 : 0, state.selected === i ? 1 : 0),
            }),
            text(
              {
                font: mono,
                size: SIZE,
                at: [COLUMNS.time, y + 8],
                anchor: "baseline-left",
                fill: "#e6e9ee",
              },
              time,
            ),
            text(
              {
                font: mono,
                size: SIZE,
                at: [COLUMNS.flight, y + 8],
                anchor: "baseline-left",
                fill: "#e6e9ee",
              },
              flight,
            ),
            text(
              {
                font: mono,
                size: SIZE,
                at: [COLUMNS.destination, y + 8],
                anchor: "baseline-left",
                fill: "#e6e9ee",
              },
              destination,
            ),
            text(
              {
                font: mono,
                size: SIZE,
                at: [COLUMNS.gate, y + 8],
                anchor: "baseline-left",
                fill: AMBER,
              },
              gate,
            ),
            other && first && back
              ? group(
                  {
                    offset: [COLUMNS.status, y],
                    origin: "own",
                    scale: track.keyframes(
                      flap(first, back).map(([t, v]) => [t, [1, v]] as [number, Vec]),
                    ),
                  },
                  [
                    group({ opacity: track.keyframes(swap(first, back, 0)) }, cell(status)),
                    group({ opacity: track.keyframes(swap(first, back, 1)) }, cell(other)),
                  ],
                )
              : group({ offset: [COLUMNS.status, y] }, cell(status)),
          ]);
        }),

        group({ opacity: eased(was === undefined ? 1 : 0, state.selected === undefined ? 1 : 0) }, [
          shape({
            geometry: rect(WIDTH - 140, 44, { radius: 6 }),
            at: [70, 800],
            fill: "#ffb0000f",
            stroke: { paint: "#ffb00055", width: 1 },
          }),
          group(
            { clip: rect(WIDTH - 160, 44), offset: [80, 800] },
            group(
              {
                offset: track<Vec>([0, 0])
                  .to([-tickerWidth, 0], span(0, DURATION / 2), { curve: ease.linear })
                  .loop(DURATION / 2),
              },
              text(
                { font: mono, size: tickerSize, at: [0, 29], anchor: "baseline-left", fill: AMBER },
                ticker + ticker + ticker,
              ),
            ),
          ),
        ]),

        ...(detail === undefined
          ? []
          : [
              strip(
                detail,
                eased(was === shown ? 1 : 0, state.selected === undefined ? 0 : 1),
                eased,
              ),
            ]),

        text(
          { font: mono, size: 9, at: [70, 868], anchor: "baseline-left", fill: "#5d6672" },
          "Times are local. Boarding closes 20 minutes before departure. Gate assignments may change without notice; listen for announcements. Flight data is illustrative.",
        ),
      ]),
  );
};
