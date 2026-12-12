import { mermaid } from "@svjeez/mermaid";
import { enter, exit, group, scene, shape, span, text } from "svjeez";
import { geist } from "../fonts/faces.ts";
import { theme as t } from "../colors.ts";

// Each caption and the branch it describes share one cue.
const steps = [
  {
    when: span(0.6, 3.2),
    path: ["cart", "stock", "pay"],
    note: "In stock. Reserve the last item.",
  },
  { when: span(4, 3.6), path: ["pay", "retry", "pay"], note: "Card declined. Try a second card." },
  {
    when: span(7.8, 3.8),
    path: ["pay", "order", "ship"],
    note: "Payment received. Dispatch the order.",
  },
];
const chart = mermaid(
  `flowchart LR
  cart(Cart) --> stock{Stock?}
  stock -->|Yes| pay{Paid?}
  stock -->|No| wait[Waitlist]
  pay -->|No| retry[New card]
  retry --> pay
  pay -->|Yes| order[Order]
  order --> ship[Ship]
  order --> receipt[Receipt]
  retry --> cancel[Cancel]
  cancel --> free[Release stock]`,
  {
    font: geist,
    textSize: 19,
    weight: 600,
    focus: steps,
    colors: {
      background: t.background,
      text: t.text,
      line: t.border,
      accent: t.blue,
      highlight: t.magenta,
      roles: { decision: t.orange },
    },
  },
);
export default scene(
  {
    title: "A second try at checkout",
    desc: "Trace one order through a payment failure and a retry. Each cue pairs a path of Mermaid node IDs with a caption and a time span.",
    size: [1040, 585],
    duration: 12.4,
    still: 6.8,
    fonts: { sans: geist },
    theme: t,
  },
  (c) => [
    shape({ geometry: c.rect, fill: t.background }),
    group(
      {
        at: [520, 248],
        anchor: "center",
        scale: Math.min(950 / chart.size[0], 410 / chart.size[1]),
      },
      chart.node,
    ),
    steps.map(({ when, note }, i) =>
      group(
        {
          at: [52, 513],
          motion: [enter(span(when.start, 0.18)), exit(span(when.end - 0.18, 0.18))],
        },
        [
          text({ anchor: "left", size: 24, fill: t.text }, "0" + (i + 1) + " / 03"),
          text({ at: [134, 0], anchor: "left", size: 31, weight: 600, fill: t.text }, note),
        ],
      ),
    ),
  ],
);
