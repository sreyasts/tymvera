import { Component, StrictMode } from "react";
import { createRoot } from "react-dom/client";

import App from "./planner/PlannerApp.jsx";

class RootErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, message: "" };
  }
  static getDerivedStateFromError(error) {
    return { hasError: true, message: error?.message || "Unexpected error" };
  }
  render() {
    if (this.state.hasError) {
      return (
        <main style={{ maxWidth: 420, margin: "48px auto", padding: 24, fontFamily: "system-ui, sans-serif", textAlign: "center" }}>
          <h1 style={{ fontSize: 20, marginBottom: 8 }}>TYMVERA could not render</h1>
          <p style={{ fontSize: 14, opacity: 0.8, marginBottom: 16 }}>
            Tap Reload to recover your view. Your saved plan stays intact.
          </p>
          <button
            type="button"
            onClick={() => location.reload()}
            style={{ padding: "10px 18px", borderRadius: 10, border: 0, background: "#356b50", color: "#fff", fontSize: 15, cursor: "pointer" }}
          >
            Reload app
          </button>
        </main>
      );
    }
    return this.props.children;
  }
}

const rootElement = document.getElementById("root");
const root = createRoot(rootElement);

root.render(
  <StrictMode>
    <RootErrorBoundary>
      <App />
    </RootErrorBoundary>
  </StrictMode>
);
