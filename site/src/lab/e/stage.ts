import { ease, ellipse, group, moved, path, rect, shape, span, text, track } from "svjeez";
import type { Child, Vec } from "svjeez";
import { Speech } from "./bits";
import { H, W } from "./geometry";
import { CAT } from "./layout";
import { r1 } from "./look";
import type { Cx } from "./look";
import { INK } from "./palette";
import { QUIRK, QUIRK_AT } from "./quirk";

/** The wrap quirk: the creature walks off the right edge and back in from the left. */
const WRAP = span(QUIRK_AT.at, 1.9);

/** The quirk: the one odd thing this specimen does each loop, as motion on a wrapper around the whole creature. */
export const stage = (cx: Cx, creature: () => Child): Child => {
  const { g, lay } = cx;
  const midX = lay.ox + lay.center.x * lay.scale;

  if (g.quirk === "wrap") {
    return group(
      {
        motion: {
          offset: track<Vec>([0, 0])
            .to([W, 0], WRAP, { curve: ease.inOut })
            .set([0, 0], span(WRAP.end)),
        },
      },
      [creature(), group({ at: [-W, 0] }, [creature()])],
    );
  }

  if (g.quirk === "split") {
    const half = (left: boolean): Child =>
      group(
        {
          motion: {
            offset: track<Vec>([0, 0])
              .to([left ? -36 : 36, 0], span(QUIRK_AT.at, 0.7), { curve: ease.pop })
              .to([0, 0], span(QUIRK_AT.at + 1.5, 0.5), { curve: ease.in }),
            rotate: track(0)
              .to(left ? -6 : 6, span(QUIRK_AT.at, 0.7), { curve: ease.pop })
              .to(0, span(QUIRK_AT.at + 1.5, 0.5), { curve: ease.in }),
          },
        },
        [
          group(
            {
              clip: moved(rect(left ? midX + W : W * 2, H * 3), [left ? -W : midX, -H]),
            },
            [creature()],
          ),
        ],
      );

    return [half(true), half(false)];
  }

  if (g.quirk === "float") {
    const [, back] = span(QUIRK_AT.at, 1.8).chain(0.6);

    return group(
      {
        motion: {
          offset: track<Vec>([0, 0])
            .to([0, -26], span(QUIRK_AT.at, 1.8), { curve: ease.inOut })
            .to([0, 0], back, { curve: ease.pop }),
          rotate: track(0).to(360, span(QUIRK_AT.at, 1.8), { curve: ease.inOut }),
        },
      },
      [creature()],
    );
  }

  if (g.quirk === "spin" && lay.heads.length === 0) {
    return group(
      {
        motion: {
          rotate: track(0).to(360, span(QUIRK_AT.at, 1.2), { curve: ease.inOut }),
        },
      },
      [creature()],
    );
  }

  return creature();
};

export const magicHat = (cx: Cx): Child => {
  const { g, lay } = cx;
  const first = lay.heads[0];

  const at = first
    ? { x: lay.ox + first.at.x * lay.scale, y: lay.oy + (first.at.y - first.r * 0.3) * lay.scale }
    : { x: lay.ox + lay.center.x * lay.scale, y: lay.oy + lay.center.y * lay.scale };

  const hr = (first?.r ?? lay.G) * lay.scale;

  return (
    g.quirk === "hat" &&
    group({ at: [r1(at.x), r1(at.y)] }, [
      group(
        {
          motion: {
            offset: track<Vec>([0, -H])
              .to([0, 0], span(QUIRK_AT.at, 0.6), { curve: ease.in })
              .to([0, -H], span(QUIRK_AT.hatLift, 0.9), { curve: ease.in }),
            rotate: track(0).to(24, span(QUIRK_AT.hatLift, 0.9), { curve: ease.in }),
          },
        },
        [
          shape({
            geometry: rect(r1(hr * 2.2), r1(hr * 2.2), { radius: 3 }),
            at: [r1(-hr * 1.1), r1(-hr * 2.2)],
            fill: INK,
          }),
          shape({
            geometry: rect(r1(hr * 2.2), r1(hr * 0.28)),
            at: [r1(-hr * 1.1), r1(-hr * 0.55)],
            fill: "#B33A3A",
          }),
          shape({ geometry: ellipse(r1(hr * 1.7), r1(hr * 0.3)), fill: INK }),
        ],
      ),
    ])
  );
};

/** The word the specimen says when its quirk happens. */
export const quirkWord = (cx: Cx): Child => {
  const { g, lay } = cx;
  const word = QUIRK[g.quirk].word;
  const midX = lay.ox + lay.center.x * lay.scale;
  const topY = lay.oy + (Math.min(...lay.spine.map((p) => p.y)) - lay.G) * lay.scale;

  return (
    word &&
    group(
      {
        at: [r1(Math.min(W - 130, Math.max(40, midX + 30))), r1(Math.max(34, topY - 8))],
      },
      [
        Speech({
          cx,
          text: word,
          size: 18,
          delay: g.quirk === "hat" ? QUIRK_AT.at + 1.1 : QUIRK_AT.at - 0.5,
        }),
      ],
    )
  );
};

export const unitBar = (cx: Cx): Child => {
  const bar = CAT * cx.lay.scale;
  const x = W - 22 - bar;

  return group({}, [
    shape({
      geometry: path.parse(`M${r1(x)} 378v6H${W - 22}v-6`),
      stroke: { paint: INK, width: 1.4 },
    }),
    text(
      {
        at: [W - 22, 372],
        anchor: "baseline-right",
        font: "mono",
        size: 11,
        fill: INK,
        opacity: 0.75,
      },
      "1 cat",
    ),
  ]);
};
