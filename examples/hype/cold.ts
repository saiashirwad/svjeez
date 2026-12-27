import { ease, group, span, text, track, typed } from "svjeez";
import { blip, GROUND, jumps, pivot } from "../blip";
import { mono } from "../theme";
import { C, rise, W } from "./kit";

const typing = span(0.5, 1.1);
export const coldDuration = typing.end + 2.25;
const cheer = jumps([
  { land: typing.end + 0.6, height: 60 },
  { land: typing.end + 1.7, height: 30 },
]);

export const coldShot = group([
  pivot(
    {
      around: GROUND,
      at: [W / 2, 288],
      motion: { scale: track(0).to(0.8, span(0.15, 0.45), { curve: ease.pop }) },
    },
    blip({
      blinks: [1.4, 2.5],
      body: { offset: cheer.body },
      stretch: cheer.stretch,
      bulb: cheer.bulb,
    }),
  ),
  text({ font: mono, size: 44, at: [W / 2, 374], anchor: "baseline", fill: C.text }, [
    "$ ",
    typed("npm i svjeez", typing, { caret: { blink: false } }),
  ]),
  text(
    {
      font: mono,
      size: 20,
      at: [W / 2, 435],
      anchor: "baseline",
      fill: C.soft,
      motion: rise(typing.end + 0.15),
    },
    "added 1 package in 0.4s",
  ),
]);
