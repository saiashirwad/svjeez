import { player } from "svjeez/page";
import { look } from "./look";
import { PALETTECHANGE } from "./palette";
import { calm, THEMECHANGE } from "./scheme";

export const follow = (img: HTMLImageElement) => {
  const scene = player(img, { adopt: true, look });
  const sync = (fade: boolean) => scene.refresh({ fade }).then(() => (img.dataset.shown = ""));

  void scene.ready.then(() => (img.dataset.shown = ""));
  addEventListener(PALETTECHANGE, () => {
    void sync(true);
  });
  addEventListener(THEMECHANGE, () => {
    void sync(true);
  });
  calm.addEventListener("change", () => {
    void sync(false);
  });
};
