import { createRoot } from "react-dom/client";
import "./index.css";
import App from "./App.tsx";
import { installLayoutFallbacks } from "./game/browser-compat";

installLayoutFallbacks();

createRoot(document.getElementById("root")!).render(<App />);
