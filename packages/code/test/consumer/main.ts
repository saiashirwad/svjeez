import { code, highlight, tsx } from "@svjeez/code";
import type { CodeProps, Lang } from "@svjeez/code";
import { tomorrow } from "@svjeez/code/palettes";
import { font, group, scene, shape } from "svjeez";
import { emitSvg } from "svjeez/render";

const lang: Lang = tsx;

const runs: ReadonlyArray<ReadonlyArray<readonly [string, string]>> = highlight(
  "const answer = 42;",
  lang,
  {
    tabSize: 4,
  },
);

const face = await font.load(new URL("./fonts/ABeeZee-Regular.ttf", import.meta.url));

const props: CodeProps = {
  lang,
  font: face,
  size: 16,
  palette: tomorrow,
  source: "const answer = 42;",
};

export const out: string = emitSvg(
  scene({ size: [240, 60], duration: 1, title: "Code" }, (canvas) =>
    group([
      shape({ geometry: canvas.rect, fill: "#FFFFFF" }),
      code({ ...props, at: [10, 10], anchor: "top-left" }),
    ]),
  ),
);

export { runs };
