import React from "react";

type Mode = "customer" | "operator";

const MODE_KEY = "iam_mode";
const OP_UNLOCK_KEY = "iam_operator_unlocked";

export function getRuntimeMode(): Mode {
  const saved = String(localStorage.getItem(MODE_KEY) || "").toLowerCase();
  if (saved === "customer" || saved === "operator") return saved as Mode;

  const envMode = String(import.meta.env.VITE_APP_MODE || "customer").toLowerCase();
  return envMode === "operator" ? "operator" : "customer";
}

function applyMode(mode: Mode) {
  localStorage.setItem(MODE_KEY, mode);

  // safety: leaving operator always relocks
  if (mode !== "operator") localStorage.removeItem(OP_UNLOCK_KEY);

  // hard reload so main.tsx re-evaluates mode
  window.location.assign(window.location.pathname + window.location.search);
}

function resetMode() {
  localStorage.removeItem(MODE_KEY);
  localStorage.removeItem(OP_UNLOCK_KEY);
  window.location.assign(window.location.pathname + window.location.search);
}

export default function ModeToggle() {
  // show in dev OR if explicitly enabled (Render)
  const show =
    Boolean(import.meta.env.DEV) ||
    String(import.meta.env.VITE_SHOW_MODE_TOGGLE || "") === "1";

  if (!show) return null;

  const mode = getRuntimeMode();

  return (
    <div className="mode-toggle" role="group" aria-label="Mode toggle">
      <span className="mode-toggle-label">Mode</span>

      <button
        type="button"
        className={mode === "customer" ? "chip active" : "chip"}
        onClick={() => applyMode("customer")}
      >
        Customer
      </button>

      <button
        type="button"
        className={mode === "operator" ? "chip active" : "chip"}
        onClick={() => applyMode("operator")}
      >
        Operator
      </button>

      <button
        type="button"
        className="chip"
        onClick={resetMode}
        title="Reset to VITE_APP_MODE"
      >
        Reset
      </button>
    </div>
  );
}
