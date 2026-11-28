import { required } from "../required.ts";
import { createRoot } from "react-dom/client";
import Board from "../dom-react/Board.tsx";

createRoot(required(document.getElementById("root"))).render(<Board />);
