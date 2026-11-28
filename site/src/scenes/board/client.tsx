import { required } from "../../required.ts";
import { createRoot } from "react-dom/client";
import { Board } from "./app.tsx";

createRoot(required(document.getElementById("root"))).render(<Board />);
