import { required } from "../required.ts";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import "./app.css";

createRoot(required(document.getElementById("root"))).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
