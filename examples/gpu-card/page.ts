import { required } from "../required.ts";
import { mount } from "svjeez/page";
import svg from "../dist/gpu-card.svg" with { type: "text" };

const card = required(document.querySelector<HTMLElement>("#card"));
const toggle = required(document.querySelector<HTMLButtonElement>("#toggle"));

card.innerHTML = svg;

const storm = mount(required(card.querySelector("svg"))).clock("storm");

toggle.addEventListener("click", () => {
  const stormy = toggle.getAttribute("aria-pressed") !== "true";

  toggle.setAttribute("aria-pressed", String(stormy));
  toggle.textContent = stormy ? "Calm" : "Storm";
  (stormy ? storm.play() : storm.reverse()).catch(reportError);
});
