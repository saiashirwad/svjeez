import { group, path, rect, scene, shape } from "svjeez";
import type { Child, Scene } from "svjeez";
import { displace } from "svjeez/fx";
import { body, spots } from "./body";
import { bodyEyes, headless, heads, legs, tails } from "./parts";
import { drips, ghost, shadow } from "./extras";
import type { Genome } from "./genome";
import { DURATION, H, STILL_AT, W } from "./geometry";
import { newCx, r1 } from "./look";
import { breathing } from "./motions";
import { PAPER } from "./palette";
import { magicHat, quirkWord, stage, unitBar } from "./stage";

export const build = (g: Genome): Scene => {
  const cx = newCx(g);
  const { lay } = cx;

  const breath = breathing(cx);

  const torso = body(cx, breath);
  const spotted = spots(cx);
  const legsDrawn = legs(cx);
  const tailsDrawn = tails(cx);
  const eyesDrawn = bodyEyes(cx);
  const headsDrawn = heads(cx);
  const headlessDrawn = headless(cx);
  const ghostDrawn = ghost(cx, torso.d);
  const dripsDrawn = drips(cx);
  const shadowDrawn = shadow(cx);

  const boil =
    g.ink > 0.05
      ? displace({
          scale: r1(g.ink * 1.4),
          frequency: 0.035,
          seed: Math.max(1, g.seed % 50),
          octaves: 2,
        })
      : undefined;

  const creature = (): Child =>
    group({ at: [r1(lay.ox), r1(lay.oy)], scale: lay.scale, origin: "own" }, [
      shadowDrawn,
      ghostDrawn,
      tailsDrawn,
      legsDrawn,
      torso.whole(),
      spotted,
      torso.crossings(),
      eyesDrawn,
      headsDrawn,
      headlessDrawn,
      dripsDrawn,
    ]);

  return scene(
    {
      size: [W, H],
      duration: DURATION,
      title: "Catoid",
      desc: `A catoid with ${g.heads} heads, ${g.legs} legs and ${g.tails} tails, ${r1(g.length)} cats long.`,
      still: STILL_AT,
    },
    () => [
      shape({ geometry: rect(W, H), fill: PAPER }),
      shape({
        geometry: path.parse(
          Array.from({ length: 16 }, (_, i) => `M${i * 40 + 20} 0V${H}`).join("") +
            Array.from({ length: 10 }, (_, i) => `M0 ${i * 40 + 20}H${W}`).join(""),
        ),
        stroke: { paint: "#D9D0BC", width: 0.6 },
        opacity: 0.55,
      }),
      group({ effects: boil && [boil] }, [stage(cx, creature), magicHat(cx), quirkWord(cx)]),
      unitBar(cx),
    ],
  );
};
