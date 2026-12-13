import { ease, ellipse, group, path, rect, shape, span, track, wiggle } from "svjeez";
import type { Child } from "svjeez";
import { blinkAt, Eye } from "./bits";
import { r1 } from "./look";
import type { Cx } from "./look";
import { INK, PINK } from "./palette";

const EYE_SPOTS: Array<[number, number]> = [
  [0, -0.55],
  [-0.74, 0.3],
  [0.74, 0.3],
  [0, 0.62],
  [-0.34, -0.8],
  [0.34, -0.8],
];

export const Face = ({
  cx,
  r,
  face,
  eyes,
  ears,
  seed,
  mini,
}: {
  cx: Cx;
  r: number;
  face: number;
  eyes: number;
  ears: number;
  seed: string;
  mini?: boolean;
}): Child => {
  const { g, f, pal, ink, rand } = cx;
  const { horse, loaf, snout } = f;
  const blink = blinkAt(cx);
  const look = wiggle({ offset: [r * 0.12, 0] }, { seed: `look${seed}`, rate: 1.2, period: 4 });
  const spread = ears <= 1 ? 0 : Math.min(85, 28 + ears * 11);

  const earList = Array.from({ length: ears }, (_, i) =>
    ears <= 1 ? 0 : -spread + (2 * spread * i) / (ears - 1),
  );

  const twitch = Math.floor(rand() * Math.max(1, ears));

  const drawEar = (a: number, i: number): Child => {
    const rad = (a * Math.PI) / 180;
    const x = r * 0.82 * Math.sin(rad);
    const y = -r * 0.82 * Math.cos(rad);
    const h = r * (0.78 + horse * 0.5 - loaf * 0.45);
    const w = r * (0.7 - horse * 0.25);

    const outline = f.floppy
      ? `M${r1(-w * 0.4)} 0C${r1(-w * 0.7)} ${r1(h * 0.6)} ${r1(w * 0.2)} ${r1(h * 1.1)} ${r1(w * 0.45)} ${r1(h * 0.2)}Z`
      : f.boxy
        ? `M${r1(-w / 2)} 0Q0 ${r1(-h * 1.6)} ${r1(w / 2)} 0Z`
        : `M${r1(-w / 2)} 0L${r1(w * 0.05)} ${r1(-h)}L${r1(w / 2)} 0Z`;

    const at = i === twitch ? 2.4 + rand() * 4 : 0;

    return group(
      {
        at: [r1(x), r1(y)],
        rotate: r1(f.floppy ? a + Math.sign(a || face) * 60 : a),
        origin: "own",
      },
      group(
        {
          origin: "own",
          motion:
            i === twitch
              ? {
                  rotate: track(0)
                    .to(14, span(at, 0.225), { curve: ease.inOut })
                    .to(0, span(at + 0.225, 0.225), { curve: ease.inOut }),
                }
              : undefined,
        },
        [
          shape({
            geometry: path.parse(outline),
            fill: f.floppy ? pal.dark : pal.base,
            stroke: { paint: ink, width: 2.2, join: "round" },
          }),
          !f.floppy &&
            !f.boxy &&
            shape({
              geometry: path.parse(
                `M${r1(-w * 0.22)} 0L${r1(w * 0.03)} ${r1(-h * 0.6)}L${r1(w * 0.22)} 0Z`,
              ),
              fill: PINK,
            }),
        ],
      ),
    );
  };

  const sx = face * r * (0.55 + snout * 0.55);
  const sy = r * (0.25 + horse * 0.2);
  const eyeR = eyes === 1 ? r * 0.4 : eyes === 2 ? r * 0.25 : r * 0.21;

  const eyePlaces: Array<[number, number]> =
    eyes === 1
      ? [[0, -0.08]]
      : eyes === 0
        ? []
        : [[-0.38, -0.1], [0.38, -0.1], ...EYE_SPOTS.slice(0, eyes - 2)];

  const mouthAt = f.snouted ? { x: sx + face * r * 0.1, y: sy + r * 0.3 } : { x: 0, y: r * 0.42 };

  return [
    earList.map(drawEar),
    f.boxy
      ? shape({
          geometry: rect(r1(r * 2.3), r1(r * 1.84), { radius: r1(r * 0.62) }),
          at: [r1(-r * 1.15), r1(-r * 0.92)],
          fill: pal.base,
          stroke: { paint: ink, width: 2.6 },
        })
      : shape({
          geometry: ellipse(r1(r * (1.08 + horse * 0.1)), r1(r)),
          fill: pal.base,
          stroke: { paint: ink, width: 2.6 },
        }),
    f.boxy &&
      shape({
        geometry: path.parse(
          `M${r1(-r * 0.9)} ${r1(-r * 0.62)}Q0 ${r1(-r * 0.95)} ${r1(r * 0.9)} ${r1(-r * 0.62)}`,
        ),
        stroke: { paint: pal.dark, width: 3, cap: "round" },
      }),
    g.pattern === "tabby" &&
      !mini &&
      shape({
        geometry: path.parse(
          `M${r1(-r * 0.3)} ${r1(-r * 0.92)}l${r1(r * 0.08)} ${r1(r * 0.28)}M0 ${r1(-r)}v${r1(r * 0.32)}M${r1(r * 0.3)} ${r1(-r * 0.92)}l${r1(-r * 0.08)} ${r1(r * 0.28)}`,
        ),
        stroke: { paint: pal.dark, width: r1(Math.max(2, r * 0.1)), cap: "round" },
      }),
    f.snouted && [
      shape({
        geometry: ellipse(r1(r * (0.4 + snout * 0.3)), r1(r * 0.42)),
        at: [r1(sx), r1(sy)],
        fill: g.pattern === "socks" ? pal.light : pal.base,
        stroke: { paint: ink, width: 2.4 },
      }),
      shape({
        geometry: ellipse(r1(r * 0.12), r1(r * 0.09)),
        at: [r1(sx + face * r * (0.25 + snout * 0.25)), r1(sy - r * 0.12)],
        fill: INK,
      }),
    ],
    eyePlaces.map(([x, y]) =>
      Eye({
        cx,
        x: x * r + (f.snouted ? -face * r * 0.12 : 0),
        y: y * r,
        r: eyeR,
        look,
        blink,
      }),
    ),
    !f.snouted &&
      shape({
        geometry: path.parse(
          `M${r1(-r * 0.09)} ${r1(r * 0.2)}h${r1(r * 0.18)}l${r1(-r * 0.09)} ${r1(r * 0.1)}Z`,
        ),
        fill: PINK,
        stroke: { paint: ink, width: 1, join: "round" },
      }),
    shape({
      geometry: path.parse(
        `M${r1(mouthAt.x - r * 0.2)} ${r1(mouthAt.y - r * 0.05)}q${r1(r * 0.1)} ${r1(r * 0.14)} ${r1(r * 0.2)} 0q${r1(r * 0.1)} ${r1(r * 0.14)} ${r1(r * 0.2)} 0`,
      ),
      stroke: { paint: ink, width: 1.6, cap: "round" },
    }),
    !f.floppy &&
      !mini &&
      rand() < 0.5 &&
      shape({
        geometry: rect(r1(r * 0.14), r1(r * 0.17), { radius: r1(r * 0.07) }),
        at: [r1(mouthAt.x - r * 0.07), r1(mouthAt.y + r * 0.04)],
        fill: PINK,
        stroke: { paint: ink, width: 1 },
        opacity: track(0)
          .set(1, span(blink[1] - 1.6))
          .set(0, span(blink[1] - 0.5)),
      }),
    f.floppy &&
      shape({
        geometry: rect(r1(r * 0.18), r1(r * 0.26), { radius: r1(r * 0.09) }),
        at: [r1(mouthAt.x - r * 0.09), r1(mouthAt.y + r * 0.04)],
        fill: PINK,
        stroke: { paint: ink, width: 1.2 },
      }),
    !mini &&
      !f.snouted &&
      shape({
        geometry: path.parse(
          [-1, 1]
            .map((s) =>
              [0.1, 0.24, 0.38]
                .map(
                  (y) =>
                    `M${r1(s * r * 0.5)} ${r1(r * y)}l${r1(s * r * 0.55)} ${r1((y - 0.24) * r * 0.8)}`,
                )
                .join(""),
            )
            .join(""),
        ),
        stroke: { paint: ink, width: 1 },
        opacity: 0.7,
      }),
    f.maned &&
      shape({
        geometry: path.parse(
          `M${r1(-face * r * 0.2)} ${r1(-r * 0.95)}l${r1(-face * r * 0.3)} ${r1(-r * 0.25)}l${r1(-face * r * 0.05)} ${r1(r * 0.35)}l${r1(-face * r * 0.35)} ${r1(-r * 0.15)}l0 ${r1(r * 0.4)}`,
        ),
        fill: pal.dark,
        stroke: { paint: ink, width: 1.6, join: "round" },
      }),
    f.hat > 0 &&
      group({ at: [0, r1(-r * 0.82)] }, [
        shape({
          geometry: rect(r1(r * 1.24), r1(r * f.hat), { radius: 2 }),
          at: [r1(-r * 0.62), r1(-r * f.hat)],
          fill: INK,
        }),
        shape({
          geometry: rect(r1(r * 1.24), r1(r * 0.16)),
          at: [r1(-r * 0.62), r1(-r * 0.32)],
          fill: "#B33A3A",
        }),
        shape({ geometry: ellipse(r1(r * 1.02), r1(r * 0.17)), fill: INK }),
      ]),
  ];
};
