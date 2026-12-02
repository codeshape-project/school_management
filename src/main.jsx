import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./index.css";
import { ToastHost } from "./components/Toast";
import { installReadOnlyGuard } from "./access/accessStore";

installReadOnlyGuard();

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode><App /> <ToastHost /></React.StrictMode>
);