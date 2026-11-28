import { film } from "@svjeez/dom";
import { serve } from "@svjeez/dom/vite";
import { selectors } from "playwright-core";
import { theme } from "../../../../examples/colors.ts";

selectors.setTestIdAttribute("data-part");

export default await film(
  serve({ selector: "#root" }),
  async ({ page, snap }) => {
    const part = (name: string) => page.getByTestId(name);
    const rest = () => page.mouse.move(680, 410);

    await rest();
    await snap("idle", { hold: 1.2 });

    await page.keyboard.press("ControlOrMeta+k");
    await snap("palette", { duration: 0.35 });
    await part("query").fill("new");
    await snap("query", { duration: 0.45 });
    await part("query").fill("new iss");
    await snap("narrowed", { duration: 0.4, hold: 0.4 });

    await part("cmd-new-issue").click();
    await snap("dialog", { duration: 0.3 });
    await part("title").fill("Save drafts offline");
    await snap("titled", { duration: 1.1, hold: 0.3 });

    await part("label-feature").click();
    await snap("labelled", { duration: 0.2, hold: 0.35 });
    await part("who-mara").click();
    await snap("assigned", { duration: 0.2, hold: 0.4 });
    await part("create").click();
    await snap("created", { duration: 0.6, hold: 0.9 });

    await part("card-ENG-143").hover();
    await page.mouse.down();
    await part("lane-progress").hover({ force: true });
    await snap("carried", { duration: 0.6 });
    await page.mouse.up();
    await snap("dropped", { duration: 0.2, hold: 0.6 });

    await part("status-ENG-143").click();
    await snap("menu", { duration: 0.25, hold: 0.4 });
    await part("set-done").click();
    await snap("done", { duration: 0.7, hold: 2.8 });

    await page.reload();
    await part("board").waitFor();
    await rest();
    await snap("again", { duration: 0.9, hold: 0.4 });
  },
  {
    theme,
    cursor: true,
    title: "A project board, filmed from its React app",
    viewport: { width: 800, height: 450 },
    cache: "states.json",
  },
);
