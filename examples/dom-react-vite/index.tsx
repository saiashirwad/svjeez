import { film } from "@svjeez/dom";
import { serve } from "@svjeez/dom/vite";

export default await film(
  serve({ selector: "#app" }),
  async ({ page, snap }) => {
    await snap("start");

    await page.locator('[data-key="col-todo"] button').first().click();
    await snap("moved", { duration: 0.7 });
  },
  {
    scheme: "both",
    title: "Sprint board (Vite)",
    viewport: { width: 760, height: 560 },
    cache: "states.json",
  },
);
