import React from "react";

type Props = {
  children: React.ReactNode;
  /** Optional: show your own UI instead of the default crash screen */
  fallback?: (args: { error: Error; reset: () => void }) => React.ReactNode;
};

type State = {
  hasError: boolean;
  error?: Error;
  info?: React.ErrorInfo;
};

export default class ErrorBoundary extends React.Component<Props, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(error: Error): Partial<State> {
    // Ensures fallback UI renders immediately on the next render
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error("💥 React crashed:", error);
    console.error("Component stack:", info.componentStack);
    this.setState({ info });
  }

  reset = () => {
    this.setState({ hasError: false, error: undefined, info: undefined });
  };

  copyDetails = async () => {
    const error = this.state.error;
    const stack = String(error?.stack || error?.message || "");
    const componentStack = this.state.info?.componentStack || "";
    const text = `ERROR:\n${stack}\n\nCOMPONENT STACK:\n${componentStack}`.trim();

    try {
      await navigator.clipboard.writeText(text);
      console.log("✅ Crash details copied to clipboard");
    } catch {
      // clipboard can fail on some contexts; at least log it
      console.log(text);
    }
  };

  render() {
    const { hasError, error } = this.state;

    if (hasError && error) {
      if (this.props.fallback) return this.props.fallback({ error, reset: this.reset });

      return (
        <div
          style={{
            padding: 16,
            fontFamily: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
            lineHeight: 1.35,
          }}
        >
          <h2 style={{ margin: "0 0 12px" }}>💥 UI crashed (this is why you saw black)</h2>

          <div style={{ display: "flex", gap: 8, marginBottom: 12, flexWrap: "wrap" }}>
            <button onClick={this.reset} style={{ padding: "6px 10px", cursor: "pointer" }}>
              Reset boundary
            </button>
            <button onClick={() => window.location.reload()} style={{ padding: "6px 10px", cursor: "pointer" }}>
              Reload page
            </button>
            <button onClick={this.copyDetails} style={{ padding: "6px 10px", cursor: "pointer" }}>
              Copy details
            </button>
          </div>

          <pre style={{ whiteSpace: "pre-wrap", margin: 0 }}>
            {String(error.stack || error.message)}
          </pre>

          {this.state.info?.componentStack ? (
            <pre style={{ whiteSpace: "pre-wrap", opacity: 0.9, marginTop: 12 }}>
              {this.state.info.componentStack}
            </pre>
          ) : null}
        </div>
      );
    }

    return this.props.children;
  }
}
