import { useEffect, useMemo, useState } from "react";
import { getCatalog, getHealth } from "./api";
import type { CatalogItem, StoreMode } from "./types";
import OperatorConsole from "./OperatorConsole";

type Toast = { kind: "ok" | "error"; msg: string } | null;

type SetInventoryPayload = {
  store: StoreMode;
  sku: string;
  stock: number;
};

function money(cents: number) {
  const v = (cents || 0) / 100;
  return v.toLocaleString(undefined, { style: "currency", currency: "USD" });
}

async function setInventory(payload: SetInventoryPayload) {
  const res = await fetch("/api/inventory/set", {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });

  const text = await res.text();
  let data: any = null;

  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }

  if (!res.ok) {
    const msg =
      typeof data === "string"
        ? data
        : data?.error || data?.message || `HTTP ${res.status}`;
    throw new Error(msg);
  }

  return data;
}

export default function OperatorApp() {
  const [unlocked, setUnlocked] = useState(false);
  const [store, setStore] = useState<StoreMode>("main");
  const [catalog, setCatalog] = useState<CatalogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");
  const [toast, setToast] = useState<Toast>(null);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 2600);
    return () => window.clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    if (!unlocked) return;

    let alive = true;

    const run = async () => {
      setLoading(true);

      try {
        await getHealth();
        const res = await getCatalog(store);
        if (!alive) return;
        setCatalog(Array.isArray(res?.catalog) ? res.catalog : []);
      } catch (e: any) {
        if (!alive) return;
        setToast({ kind: "error", msg: e?.message || "Failed to load catalog" });
        setCatalog([]);
      } finally {
        if (alive) setLoading(false);
      }
    };

    run();

    return () => {
      alive = false;
    };
  }, [unlocked, store]);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    if (!needle) return catalog;

    return catalog.filter((p) => {
      const s = `${(p as any)?.name || ""} ${(p as any)?.sku || ""} ${(p as any)?.category || ""}`.toLowerCase();
      return s.includes(needle);
    });
  }, [catalog, q]);

  async function saveStock(sku: string, nextStock: number) {
    try {
      await setInventory({ store, sku, stock: nextStock });

      setCatalog((prev) =>
        prev.map((p) =>
          (p as any)?.sku === sku ? ({ ...(p as any), stock: nextStock } as CatalogItem) : p
        )
      );

      setToast({ kind: "ok", msg: `Saved ${sku} → ${nextStock}` });
    } catch (e: any) {
      setToast({
        kind: "error",
        msg:
          (e?.message || "Save failed") +
          " — If /api/inventory/set needs a different payload, patch the backend route next.",
      });
    }
  }

  if (!unlocked) {
    return <OperatorConsole onUnlocked={() => setUnlocked(true)} />;
  }

  return (
    <div className="app-root fx-mode fx-enhanced operator-root">
      {toast && (
        <div className={`toast ${toast.kind === "ok" ? "toast-ok" : "toast-error"}`}>
          {toast.msg}
        </div>
      )}

      <header className="hero">
        <div className="hero-left">
          <div className="pill pill-main">OWNER CONSOLE</div>
          <h1 className="hero-title">Inventory &amp; Management</h1>
          <p className="hero-subtitle">Operator View · Live catalog + stock editing</p>
        </div>

        <div className="hero-right">
          <div className="hero-stat">
            <span className="label">Store</span>
            <span className="value">{store.toUpperCase()}</span>
          </div>
          <div className="hero-stat">
            <span className="label">Rows</span>
            <span className="value">{loading ? "…" : catalog.length}</span>
          </div>
        </div>
      </header>

      <div className="status-bar">
        <div className="status-left">
          <span className="status-dot" />
          <span className="status-label">SYSTEM STATUS:</span>
          <span className="status-value">GREEN</span>
        </div>

        <div className="status-middle">
          <span className="status-tag">Mode → operator</span>
          <span className="status-tag">Write → /api/inventory/set</span>
        </div>

        <div className="status-right">
          <a className="btn btn-link" href="http://127.0.0.1:5173/">
            Back to Customer
          </a>
        </div>
      </div>

      <main className="layout">
        <section className="panel">
          <div className="panel-header">
            <div>
              <h2>Inventory</h2>
              <p className="panel-subtitle">
                Edit stock per SKU. Save writes to backend (if endpoint exists).
              </p>
            </div>

            <div className="store-switcher">
              <div className="store-switcher-label">Store Mode</div>
              <div className="store-switcher-buttons">
                {(["main", "dev", "sandbox"] as StoreMode[]).map((s) => (
                  <button
                    key={s}
                    className={`chip chip-compact ${store === s ? "chip-active" : ""}`}
                    onClick={() => setStore(s)}
                  >
                    {s.toUpperCase()}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="operator-toolbar">
            <input
              className="operator-search"
              placeholder="Search name / SKU / category…"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </div>

          {loading ? (
            <p className="empty-state">Loading…</p>
          ) : filtered.length === 0 ? (
            <p className="empty-state">No matches.</p>
          ) : (
            <div className="operator-table">
              <div className="operator-row operator-head">
                <div>SKU</div>
                <div>Name</div>
                <div>Category</div>
                <div>Price</div>
                <div>Stock</div>
                <div>Action</div>
              </div>

              {filtered.map((p) => (
                <OperatorRow
                  key={String((p as any)?.sku || (p as any)?.name || Math.random())}
                  item={p}
                  onSave={saveStock}
                />
              ))}
            </div>
          )}
        </section>

        <aside className="panel side-panel">
          <div className="card-block">
            <div className="card-block-header">
              <strong>Operator Notes</strong>
            </div>
            <p className="card-note">
              Catalog is coming from <code>/api/catalog?store=…</code>. Stock saves go to{" "}
              <code>/api/inventory/set</code>. If save fails, adjust the backend route payload
              next.
            </p>
          </div>
        </aside>
      </main>

      <footer className="footer">
        <span>Owner Console</span>
        <span>Teal Cyber Glass · Inventory Control</span>
      </footer>
    </div>
  );
}

function OperatorRow({
  item,
  onSave,
}: {
  item: CatalogItem;
  onSave: (sku: string, nextStock: number) => Promise<void>;
}) {
  const sku = String((item as any)?.sku || "");
  const name = String((item as any)?.name || "Item");
  const category = String((item as any)?.category || "—");
  const priceCents = Number((item as any)?.price_cents ?? 0);
  const stock = typeof (item as any)?.stock === "number" ? (item as any).stock : 0;

  const [val, setVal] = useState<number>(stock);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setVal(stock);
  }, [stock]);

  async function handleSave() {
    if (!sku) return;
    setBusy(true);
    try {
      await onSave(sku, Math.max(0, Math.floor(val)));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="operator-row">
      <div className="mono">{sku || "—"}</div>
      <div>{name}</div>
      <div>{category}</div>
      <div className="mono">{money(priceCents)}</div>
      <div>
        <input
          className="operator-stock"
          type="number"
          min={0}
          value={val}
          onChange={(e) => setVal(Number(e.target.value))}
        />
      </div>
      <div>
        <button className="chip chip-compact chip-active" disabled={!sku || busy} onClick={handleSave}>
          {busy ? "Saving…" : "Save"}
        </button>
      </div>
    </div>
  );
}