import { ease, group, span, merge, line, rect, scene, shape, text, track } from "svjeez";
import type { Vec } from "svjeez";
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

export default scene(
  {
    size: [WIDTH, HEIGHT],
    duration: DURATION,
    title: "Departures board",
    desc: "An airport departures board whose status cells flip while a ticker scrolls along the bottom.",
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
        { font: mono, size: 15, at: [WIDTH - 70, 134], anchor: "baseline-right", fill: "#7d8793" },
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
            line([70, FIRST + i * PITCH + PITCH / 2], [WIDTH - 70, FIRST + i * PITCH + PITCH / 2]),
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

        return [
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
        ];
      }),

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

      text(
        { font: mono, size: 9, at: [70, 868], anchor: "baseline-left", fill: "#5d6672" },
        "Times are local. Boarding closes 20 minutes before departure. Gate assignments may change without notice; listen for announcements. Flight data is illustrative.",
      ),
    ]),
);
