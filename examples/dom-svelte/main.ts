import { required } from "../required.ts";
import "../dom-react/theme.css";
import { mount } from "svelte";
import App from "./App.svelte";

mount(App, { target: required(document.getElementById("root")) });
