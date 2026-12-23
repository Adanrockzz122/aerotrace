import { StrictMode } from "react";
import { renderToString } from "react-dom/server";
import { Demo } from "./Demo";
import { Home } from "./Home";
import { Missing } from "./Missing";

/** The public pages as HTML, so they can be read before any script runs. */
export const pages: Record<string, () => string> = {
  "index.html": () => renderToString(<StrictMode><Home /></StrictMode>),
  "demo.html": () => renderToString(<StrictMode><Demo /></StrictMode>),
  "404.html": () => renderToString(<StrictMode><Missing /></StrictMode>),
};
