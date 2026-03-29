import React, { useMemo, useState } from "react";

export default function OperatorConsole({ onUnlocked }: { onUnlocked: () => void }) {
  const [key, setKey] = useState("");
  const [err, setErr] = useState<string | null>(null);

  const expected = useMemo(() => {
    const fromEnv = (import.meta.env.VITE_OPERATOR_KEY || "").trim();
    return fromEnv || "WOLF-777";
  }, []);

  function unlock() {
    const got = key.trim();
    if (!got) {
      setErr("Enter operator key.");
      return;
    }
    if (got !== expected) {
      setErr("Invalid key.");
      return;
    }
    setErr(null);
    onUnlocked();
  }

  return (
    <div className="app-root fx-mode fx-enhanced operator-lock">
      <header className="hero">
        <div className="hero-left">
          <div className="pill pill-main">WOLF OS</div>
          <h1 className="hero-title">Operator Gate</h1>
          <p className="hero-subtitle">Enter key to access inventory + management.</p>
        </div>
      </header>

      <main className="layout">
        <section className="panel">
          <div className="panel-header">
            <div>
              <h2>Unlock</h2>
              <p className="panel-subtitle">Default: WOLF-777 (or set VITE_OPERATOR_KEY)</p>
            </div>
          </div>

          <div className="operator-toolbar">
            <input
              className="operator-search"
              placeholder="Operator Key…"
              value={key}
              onChange={(e) => setKey(e.target.value)}
            />
            <button className="btn btn-primary" onClick={unlock}>
              Unlock
            </button>
          </div>

          {err && <p className="checkout-error">{err}</p>}
          <p className="card-note">
            Customer view: <a className="btn btn-link" href="http://127.0.0.1:5173/">/</a>
          </p>
        </section>
      </main>
    </div>
  );
}
