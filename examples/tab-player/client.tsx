import { required } from "../required.ts";
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";

createRoot(required(document.getElementById("root"))).render(<App />);
