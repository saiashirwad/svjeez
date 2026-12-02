import {
  align,
  arc,
  arrow,
  circle,
  ease,
  font,
  grid,
  group,
  morph,
  picture,
  rect,
  ref,
  scene,
  sequence,
  shape,
  span,
  stack,
  text,
  tokens,
  track,
} from "svjeez";
import type { Vec } from "svjeez";
import { fontFixture } from "../../../../../fixtures/fonts";

const mono = await font.load(fontFixture("SpaceMono-Regular"));

const theme = tokens({
  light: { ink: "#14161A", paper: "#F4F1EA", accent: "#E0533D", cool: "#2F7FD0", soft: "#C9C2B4" },
  dark: { ink: "#EDEAE2", paper: "#16181C", accent: "#FF7A5C", cool: "#5AA8F0", soft: "#3A3D44" },
});

const badge = picture.from(
  '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"><rect width="20" height="20" rx="4" fill="#2F7FD0"/><circle cx="10" cy="10" r="5" fill="#F4F1EA"/></svg>',
);

const star = shape({
  geometry: rect(12, 12, { radius: 3 }),
  fill: theme.accent,
  rotate: track(0).to(360, span(0, 2), { curve: ease.linear }).loop(2),
});

export default scene({ size: [320, 200], duration: 4, title: "Integration", theme }, () => {
  const gridRef = ref();
  const card = ref();
  const dot = ref();
  const angle = track(0).to(270, span(0.5, 2.5), { curve: ease.inOut });
  const dim = track(1).to(0.3, span(0, 0.6));

  const cardAt = track<Vec>([60, 110]).to([200, 110], span(0, 1.2), {
    curve: ease.spring({ stiffness: 120, damping: 14 }),
  });

  const turn = track(0).to(45, span(cardAt.span.end, 0.8));
  const lateAt = track<Vec>([90, 170]).to([130, 170], span(0, 0.8), { curve: ease.inOut });

  return group([
    shape({ geometry: rect(320, 200), fill: theme.paper }),
    grid({ key: "grid", ref: gridRef, columns: 2, gap: 4, at: [12, 12], anchor: "top-left" }, [
      shape({ key: "a", geometry: rect(16, 16), fill: theme.cool }),
      shape({ key: "b", geometry: rect(16, 16), fill: theme.accent, opacity: dim }),
      group({ rotate: turn }, shape({ geometry: rect(16, 16), fill: theme.ink })),
      picture({ src: badge, width: 16 }),
    ]),
    group({ key: "card", ref: card, at: cardAt }, [
      shape({ geometry: rect(70, 40, { radius: 6 }), fill: theme.soft }),
      text(
        { font: mono, size: 11, width: 60, at: [6, 16], anchor: "baseline-left", fill: theme.ink },
        "a card that wraps",
      ),
    ]),
    arrow({
      from: gridRef.right,
      to: card.left,
      stroke: { paint: theme.ink, width: 1.5 },
      bend: 0.2,
      inset: 4,
    }),
    group(
      { at: [150, 20] },
      morph(
        stack({ key: "row", direction: "row", gap: 6, align: "center" }, [
          shape({ key: "x", geometry: rect(20, 20), fill: theme.cool }),
          shape({ key: "y", geometry: rect(20, 30), fill: theme.accent }),
        ]),
        stack({ key: "row", direction: "row", gap: 6, align: "center" }, [
          shape({ key: "x", geometry: rect(20, 20), fill: theme.cool }),
          shape({ key: "new", geometry: circle(12), fill: theme.ink }),
          shape({ key: "y", geometry: rect(40, 30), fill: theme.accent }),
        ]),
        span(1, 1),
      ),
    ),
    shape({
      geometry: arc({ radius: 18, sweep: 270 }),
      at: [280, 140],
      anchor: "center",
      stroke: { paint: theme.accent, width: 4, cap: "round" },
      trim: angle.map((a) => [0, a / 270] as const),
    }),
    shape({
      key: "dot",
      ref: dot,
      geometry: circle(3),
      fill: theme.cool,
      anchor: "center",
      at: angle.map((a) => [250 + a / 6, 186] as const),
    }),
    arrow({ head: "none", from: [250, 160], to: dot.top, stroke: { paint: theme.cool } }),
    group({ at: [20, 170] }, star),
    group({ at: [44, 170], scale: 1.5 }, star),
    sequence(
      { when: span(1) },
      sequence(
        { when: span(0.5) },
        shape({ geometry: circle(6), at: lateAt, anchor: "center", fill: theme.accent }),
      ),
    ),
    align(
      { place: "bottom-right", inset: 6 },
      text({ font: mono, size: 9, fill: theme.ink }, "svjeez"),
    ),
  ]);
});
