import { player } from "svjeez/page";
import { look } from "./look";
import { PALETTECHANGE } from "./palette";
import { calm, THEMECHANGE } from "./scheme";

export const follow = (img: HTMLImageElement) => {
  const scene = player(img, { adopt: true, look });
  const sync = (fade: boolean) => scene.refresh({ fade }).then(() => (img.dataset.shown = ""));

  scene.ready.then(() => (img.dataset.shown = "")).catch(reportError);
  addEventListener(PALETTECHANGE, () => {
    sync(true).catch(reportError);
  });
  addEventListener(THEMECHANGE, () => {
    sync(true).catch(reportError);
  });
  calm.addEventListener("change", () => {
    sync(false).catch(reportError);
  });
};
