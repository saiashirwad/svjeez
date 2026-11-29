import { icon } from "@svjeez/icons";
import {
  bell,
  bolt,
  cloud,
  heartFilled,
  mail,
  moon,
  rocket,
  search,
  starFilled,
} from "@svjeez/icons/tabler";
import { center, ease, enter, grid, group, scene, shape, span, stack, track } from "svjeez";
import { theme } from "../theme";

const SIZE = 64;
const CELL = 128;
const STARS = 5;

const outlines = [rocket, bolt, bell, cloud, moon, search, mail];

const pop = span(3.2, 0.55);

export default scene(
  {
    size: [640, 360],
    duration: 5,
    title: "Icons",
    desc: "Seven Tabler outline icons draw themselves one stroke at a time, a filled heart pops into the last place in the grid, and five stars pop in below.",
    theme,
    loop: false,
    still: 4.5,
  },
  (canvas) =>
    group([
      shape({ geometry: canvas.rect, fill: theme.background }),
      center({ width: 640, height: 360 }, [
        stack({ gap: 12, align: "center" }, [
          grid(
            {
              columns: 4,
              padding: 8,
              fill: theme.surface,
              stroke: { paint: theme.raised, width: 1 },
              radius: 20,
            },
            [
              outlines.map((data, index) =>
                center({ width: CELL, height: CELL - 12 }, [
                  icon({
                    icon: data,
                    size: SIZE,
                    color: theme.text,
                    stroke: { width: 1.75 },
                    draw: (piece) =>
                      track(0).to(1, span(0.3, 0.7).shift(index * 0.3 + piece * 0.25)),
                  }),
                ]),
              ),
              center({ width: CELL, height: CELL - 12 }, [
                icon({
                  icon: heartFilled,
                  size: SIZE,
                  color: theme.red,
                  motion: enter(pop, { from: { scale: 0.3 }, curve: ease.pop }),
                }),
              ]),
            ],
          ),
          stack({ direction: "row", gap: 6 }, [
            Array.from({ length: STARS }, (_, i) =>
              icon({
                icon: starFilled,
                size: 24,
                color: theme.yellow,
                motion: enter(pop.shift(0.15 * (i + 1)), {
                  from: { scale: 0.3 },
                  curve: ease.pop,
                }),
              }),
            ),
          ]),
        ]),
      ]),
    ]),
);
