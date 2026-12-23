import { StrictMode } from "react";
import { createRoot, hydrateRoot } from "react-dom/client";
import "../index.css";
import { Demo } from "./Demo";

const root = document.getElementById("root")!;
const page = (
  <StrictMode>
    <Demo />
  </StrictMode>
);
// The built page already holds its HTML. In development it is empty.
if (root.firstElementChild) hydrateRoot(root, page);
else createRoot(root).render(page);
