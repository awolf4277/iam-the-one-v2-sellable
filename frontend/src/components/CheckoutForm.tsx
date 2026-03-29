// Copyright (c) 2025 Andrew Wolverton. All Rights Reserved.
// src/components/CheckoutForm.tsx
import React from "react";

type StoreMode = "main" | "dev" | "sandbox";

interface StripeCartItem {
  name: string;
  unit_amount_cents: number;
  quantity: number;
}

interface CheckoutFormProps {
  cartItems: StripeCartItem[];
  cartTotal: number; // dollars
  store: StoreMode;
  onSuccess: () => void | Promise<void>;
}

type PaymentMethod =
  | "invoice"
  | "cash"
  | "card_on_delivery"
  | "cashapp"
  | "venmo"
  | "other";

type LocalOrder = {
  id: string;
  store: StoreMode;
  createdAt: string;
  status: "submitted";
  customer: {
    name: string;
    email: string;
    address1?: string;
    city?: string;
    region?: string;
    postal?: string;
    country?: string;
  };
  payment: {
    method: PaymentMethod;
    reference?: string;
  };
  notes?: string;
  items: {
    name: string;
    unit_amount_cents: number;
    quantity: number;
  }[];
  totals: {
    subtotal_cents: number;
    grand_total_cents: number;
  };
};

const ordersKey = (store: StoreMode) => `orders:${store}`;

function makeOrderId() {
  return `ord_${Date.now()}_${Math.random().toString(16).slice(2)}`;
}

function loadOrders(store: StoreMode): LocalOrder[] {
  const raw = localStorage.getItem(ordersKey(store));
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as LocalOrder[]) : [];
  } catch {
    return [];
  }
}

function saveOrders(store: StoreMode, orders: LocalOrder[]) {
  localStorage.setItem(ordersKey(store), JSON.stringify(orders));
}

function downloadJson(filename: string, data: unknown) {
  const blob = new Blob([JSON.stringify(data, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

const CheckoutForm: React.FC<CheckoutFormProps> = ({
  cartItems,
  cartTotal,
  store,
  onSuccess,
}) => {
  const [name, setName] = React.useState("Demo User");
  const [email, setEmail] = React.useState("demo@example.com");

  // “Elaborate” fields
  const [address1, setAddress1] = React.useState("");
  const [city, setCity] = React.useState("");
  const [region, setRegion] = React.useState("");
  const [postal, setPostal] = React.useState("");
  const [country, setCountry] = React.useState("US");

  const [method, setMethod] = React.useState<PaymentMethod>("invoice");
  const [reference, setReference] = React.useState("");
  const [notes, setNotes] = React.useState("");

  const [status, setStatus] = React.useState<
    "idle" | "saving" | "success" | "error"
  >("idle");
  const [error, setError] = React.useState<string | null>(null);

  const [recentOrders, setRecentOrders] = React.useState<LocalOrder[]>([]);

  const cartEmpty = cartItems.length === 0;

  React.useEffect(() => {
    setRecentOrders(loadOrders(store));
  }, [store]);

  const subtotalCents = Math.round(cartTotal * 100);
  const grandTotalCents = subtotalCents; // add tax/shipping later if you want

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (cartEmpty) {
      setError("Cart is empty.");
      setStatus("error");
      return;
    }
    if (!name.trim() || !email.trim()) {
      setError("Name and email are required.");
      setStatus("error");
      return;
    }

    setStatus("saving");

    try {
      const order: LocalOrder = {
        id: makeOrderId(),
        store,
        createdAt: new Date().toISOString(),
        status: "submitted",
        customer: {
          name: name.trim(),
          email: email.trim(),
          address1: address1.trim() || undefined,
          city: city.trim() || undefined,
          region: region.trim() || undefined,
          postal: postal.trim() || undefined,
          country: country.trim() || undefined,
        },
        payment: {
          method,
          reference: reference.trim() || undefined,
        },
        notes: notes.trim() || undefined,
        items: cartItems.map((i) => ({
          name: i.name,
          unit_amount_cents: i.unit_amount_cents,
          quantity: i.quantity,
        })),
        totals: {
          subtotal_cents: subtotalCents,
          grand_total_cents: grandTotalCents,
        },
      };

      const existing = loadOrders(store);
      const next = [order, ...existing];
      saveOrders(store, next);
      setRecentOrders(next);

      // keep your existing pipeline behavior (clear cart, refresh UI, etc.)
      await onSuccess();

      setStatus("success");
    } catch (err: any) {
      setError(err?.message || "Failed to place order.");
      setStatus("error");
    }
  }

  const last3 = recentOrders.slice(0, 3);

  return (
    <form onSubmit={handleSubmit} className="checkout-form">
      <div className="checkout-meta" style={{ marginBottom: 10 }}>
        <span>
          Store: <strong>{store}</strong>
        </span>
        <span>
          Total: <strong>${cartTotal.toFixed(2)}</strong>
        </span>
      </div>

      <div className="field">
        <label className="label">Name</label>
        <input
          className="input"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Your name"
        />
      </div>

      <div className="field">
        <label className="label">Email</label>
        <input
          className="input"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@example.com"
        />
      </div>

      <div className="field">
        <label className="label">Address (optional)</label>
        <input
          className="input"
          value={address1}
          onChange={(e) => setAddress1(e.target.value)}
          placeholder="Street address"
        />
      </div>

      <div className="field" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
        <div>
          <label className="label">City</label>
          <input className="input" value={city} onChange={(e) => setCity(e.target.value)} />
        </div>
        <div>
          <label className="label">State/Region</label>
          <input className="input" value={region} onChange={(e) => setRegion(e.target.value)} />
        </div>
      </div>

      <div className="field" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
        <div>
          <label className="label">Postal</label>
          <input className="input" value={postal} onChange={(e) => setPostal(e.target.value)} />
        </div>
        <div>
          <label className="label">Country</label>
          <input className="input" value={country} onChange={(e) => setCountry(e.target.value)} />
        </div>
      </div>

      <div className="field">
        <label className="label">Payment Method</label>
        <select
          className="input"
          value={method}
          onChange={(e) => setMethod(e.target.value as PaymentMethod)}
        >
          <option value="invoice">Invoice</option>
          <option value="cash">Cash</option>
          <option value="card_on_delivery">Card on delivery</option>
          <option value="cashapp">Cash App</option>
          <option value="venmo">Venmo</option>
          <option value="other">Other</option>
        </select>
      </div>

      <div className="field">
        <label className="label">Payment Reference (optional)</label>
        <input
          className="input"
          value={reference}
          onChange={(e) => setReference(e.target.value)}
          placeholder="e.g. Paid via Cash App $andrew..."
        />
      </div>

      <div className="field">
        <label className="label">Notes (user can elaborate)</label>
        <textarea
          className="input"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Delivery instructions, preferences, etc."
          rows={4}
        />
      </div>

      <button
        className="btn btn-primary"
        type="submit"
        disabled={status === "saving" || cartEmpty}
      >
        {status === "saving" ? "Saving..." : "Place Order"}
      </button>

      <button
        className="btn"
        type="button"
        style={{ marginLeft: 10 }}
        disabled={last3.length === 0}
        onClick={() => {
          const latest = recentOrders[0];
          if (latest) downloadJson(`${latest.id}.json`, latest);
        }}
      >
        Export Latest Order JSON
      </button>

      {status === "success" && (
        <div className="notice ok">Order saved locally (no Stripe). Cart cleared.</div>
      )}
      {status === "error" && error && <div className="notice error">{error}</div>}

      <div style={{ marginTop: 16 }}>
        <div style={{ fontWeight: 700, marginBottom: 6 }}>Last 3 Orders (Local)</div>
        {last3.length === 0 ? (
          <div style={{ opacity: 0.8 }}>No orders yet.</div>
        ) : (
          <ul style={{ margin: 0, paddingLeft: 18 }}>
            {last3.map((o) => (
              <li key={o.id}>
                <strong>{o.id}</strong> · {o.store} · ${ (o.totals.grand_total_cents / 100).toFixed(2) } ·{" "}
                {new Date(o.createdAt).toLocaleString()}
              </li>
            ))}
          </ul>
        )}

        <div style={{ marginTop: 10 }}>
          <button
            className="btn"
            type="button"
            onClick={() => {
              saveOrders(store, []);
              setRecentOrders([]);
            }}
          >
            Clear Local Orders (this store)
          </button>
        </div>
      </div>
    </form>
  );
};

export default CheckoutForm;


