import React from "react";
import { createRoot } from "react-dom/client";
import "./style.css";
import App from "./App";
import { dismissSplash } from "./splash";

createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
dismissSplash();
