import { createRoot } from "react-dom/client";
import "./index.css";
import App from "./App.tsx";
import { installLayoutFallbacks } from "./game/browser-compat";
import { APP_BASE_PATH } from "./game/deployment";
import { updatePageMetadata } from "./game/seo-browser";

installLayoutFallbacks();
updatePageMetadata(window.location.pathname, APP_BASE_PATH);

createRoot(document.getElementById("root")!).render(<App />);
