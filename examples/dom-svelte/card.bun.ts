import { film } from "@svjeez/dom";
import { component } from "@svjeez/dom/bun";
import type { Task } from "../dom-react/Task.ts";
import theme from "../dom-react/theme.css" with { type: "file" };
import Card from "./Card.svelte";

const task: Task = {
  id: 1,
  title: "Sketch the board",
  note: "Two columns, soft shadows",
  done: false,
};

export default await film(
  component(Card, { task }, { css: [theme] }),
  async ({ snap, update }) => {
    await snap("todo");

    await update({ task: { ...task, note: "Wired up, waiting on review" } });
    await snap("note", { duration: 0.5 });

    await update({ task: { ...task, note: "Wired up, waiting on review", done: true } });
    await snap("done", { duration: 0.6 });
  },
  {
    scheme: "both",
    title: "Svelte card (Bun)",
    viewport: { width: 520, height: 120 },
  },
);
