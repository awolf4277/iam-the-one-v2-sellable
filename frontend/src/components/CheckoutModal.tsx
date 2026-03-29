import React from "react";

export type CartLine = {
  id: string;
  name: string;
  price_cents: number;
  quantity: number;
};

function money(cents: number) {
  const v = Number.isFinite(cents) ? cents : 0;
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(v / 100);
}

export default function CheckoutModal({
  open,
  onClose,
  lines,
}: {
  open: boolean;
  onClose: () => void;
  lines: CartLine[];
}) {
  if (!open) return null;

  const total = lines.reduce((s, l) => s + l.price_cents * l.quantity, 0);

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(0,0,0,0.72)",
        display: "grid",
        placeItems: "center",
        zIndex: 9999,
        padding: 16,
      }}
      onMouseDown={onClose}
    >
      <div
        style={{
          width: "min(820px, 100%)",
          background: "rgba(18,18,18,0.96)",
          border: "1px solid rgba(255,255,255,0.14)",
          borderRadius: 16,
          padding: 16,
          color: "white",
        }}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div style={{ display: "flex", justifyContent: "space-between", gap: 12, alignItems: "center" }}>
          <div style={{ fontWeight: 900, fontSize: 18 }}>Checkout</div>
          <button className="refresh" onClick={onClose}>Close</button>
        </div>

        <div style={{ marginTop: 12, display: "grid", gap: 8 }}>
          {lines.length ? (
            lines.map((l) => (
              <div
                key={l.id}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  gap: 10,
                  padding: 10,
                  borderRadius: 12,
                  background: "rgba(255,255,255,0.06)",
                }}
              >
                <div>
                  <div style={{ fontWeight: 800 }}>{l.name}</div>
                  <div style={{ opacity: 0.75, fontSize: 12 }}>{l.id}</div>
                </div>
                <div style={{ textAlign: "right" }}>
                  <div style={{ opacity: 0.85 }}>
                    {l.quantity} × {money(l.price_cents)}
                  </div>
                  <div style={{ fontWeight: 900 }}>{money(l.price_cents * l.quantity)}</div>
                </div>
              </div>
            ))
          ) : (
            <div style={{ opacity: 0.8 }}>Cart is empty.</div>
          )}
        </div>

        <div style={{ marginTop: 12, display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
          <div style={{ fontWeight: 900 }}>Total: {money(total)}</div>
          <button
            className="refresh"
            disabled={!lines.length}
            onClick={() => alert("Shipping build: wire this to /api/checkout when ready.")}
          >
            Place Order (stub)
          </button>
        </div>

        <div style={{ marginTop: 10, opacity: 0.7, fontSize: 12 }}>
          No Stripe dependency — this ALWAYS boots.
        </div>
      </div>
    </div>
  );
}
