import React from "react";
import ReactDOM from "react-dom/client";
import "./styles.css";

class ErrorBoundary extends React.Component<{ children: React.ReactNode }, { err?: any }> {
  state = { err: undefined as any };
  componentDidCatch(err: any) {
    console.error("💥 React crashed:", err);
    this.setState({ err });
  }
  render() {
    if (this.state.err) {
      return (
        <div style={{ padding: 16, fontFamily: "ui-monospace, Menlo, Consolas, monospace" }}>
          <h2>UI crashed</h2>
          <pre style={{ whiteSpace: "pre-wrap" }}>{String(this.state.err?.stack || this.state.err)}</pre>
        </div>
      );
    }
    return this.props.children;
  }
}

// Lazy imports so import-time failures become visible
const CustomerApp = React.lazy(() => import("./CustomerApp"));
const OperatorApp = React.lazy(() => import("./OperatorApp"));
const App = React.lazy(() => import("./App"));

const mode = (import.meta as any).env?.VITE_APP_MODE || "customer";
const m = String(mode).toLowerCase();

function Root() {
  if (m === "operator") return <OperatorApp />;
  if (m === "customer") return <CustomerApp />;
  return <App />;
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <ErrorBoundary>
      <React.Suspense fallback={<div style={{ padding: 20, color: "white" }}>Loading…</div>}>
        <Root />
      </React.Suspense>
    </ErrorBoundary>
  </React.StrictMode>
);