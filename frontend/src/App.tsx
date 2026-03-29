// Copyright (c) 2026 Andrew Wolverton. All Rights Reserved.
// src/App.tsx

import React, { useEffect, useMemo, useRef, useState } from "react";
import type { CatalogItem, StoreMode } from "./types";
import ProductImage from "./components/ProductImage";

/* =========================
   Error Boundary
========================= */
type EBProps = { children: React.ReactNode };
type EBState = { error?: Error; info?: React.ErrorInfo };

class ErrorBoundary extends React.Component<EBProps, EBState> {
  state: EBState = {};

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error("💥 React crashed:", error);
    console.error("Component stack:", info.componentStack);
    this.setState({ error, info });
  }

  render() {
    if (this.state.error) {
      return (
        <div
          style={{
            padding: 16,
            fontFamily:
              "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
            lineHeight: 1.35,
          }}
        >
          <h2>💥 UI Crash (Recovered)</h2>
          <p>The app hit a render error. Fix the code and refresh.</p>
          <pre style={{ whiteSpace: "pre-wrap" }}>
            {String(this.state.error.stack || this.state.error.message)}
          </pre>
          <pre style={{ whiteSpace: "pre-wrap", opacity: 0.9 }}>
            {this.state.info?.componentStack}
          </pre>
        </div>
      );
    }

    return this.props.children;
  }
}

/* =========================
   Types
========================= */
type Toast = { kind: "ok" | "error"; msg: string } | null;

type SortMode =
  | "relevance"
  | "price_asc"
  | "price_desc"
  | "name_asc"
  | "stock_desc";

type CartLine = {
  id: string;
  sku?: string;
  image_url?: string;
  name: string;
  price_cents: number;
  qty: number;
};

type CheckoutItem = {
  id?: string;
  sku?: string;
  name: string;
  unit_amount_cents: number;
  quantity: number;
};

type OrderSummary = {
  id: string;
  timestamp: string;
  store: string;
  amount_cents: number;
};

type InventorySetItem = { id: string; stock: number };
type InventorySetResponse = { ok?: boolean; message?: string } & Record<
  string,
  any
>;

/* =========================
   LocalStorage helpers
========================= */
const LS = {
  mode: "iam.mode",
  store: "iam.store",
  safe: "iam.safe",
  fx: "iam.fx",
  q: "iam.q",
  cat: "iam.cat",
  sort: "iam.sort",
  cart: "iam.cart",
};

function safeGetLS(key: string, fallback: string) {
  try {
    return localStorage.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
}

function safeSetLS(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // ignore
  }
}

function safeGetJSON<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeSetJSON(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore
  }
}

/* =========================
   API helper
========================= */
const RAW_BASE = String((import.meta as any)?.env?.VITE_API_BASE ?? "").trim();
let ORIGIN = RAW_BASE.replace(/\/+$/, "");
if (ORIGIN === "/api") ORIGIN = "";
if (ORIGIN.endsWith("/api")) ORIGIN = ORIGIN.slice(0, -4);

function apiUrl(path: string) {
  const p = path.startsWith("/") ? path : `/${path}`;
  return `${ORIGIN}/api${p}`;
}

async function httpJSON<T>(path: string, init: RequestInit = {}): Promise<T> {
  const method = String(init.method || "GET").toUpperCase();
  const hasBody = init.body !== undefined && init.body !== null;

  const headers: Record<string, string> = {
    Accept: "application/json",
    ...(init.headers as Record<string, string> | undefined),
  };

  if (hasBody && !headers["Content-Type"]) {
    headers["Content-Type"] = "application/json";
  }

  const controller = new AbortController();
  const timeoutMs = method === "GET" ? 8000 : 12000;
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);

  let res: Response;
  try {
    res = await fetch(apiUrl(path), {
      ...init,
      method,
      headers,
      signal: controller.signal,
      cache: "no-store",
    });
  } catch (e: any) {
    throw new Error(
      e?.name === "AbortError" ? "Request timed out" : e?.message || "Network error"
    );
  } finally {
    window.clearTimeout(timer);
  }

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

  return data as T;
}

/* =========================
   Domain helpers
========================= */
function money(cents: number) {
  return ((cents || 0) / 100).toLocaleString(undefined, {
    style: "currency",
    currency: "USD",
  });
}

function normalizeCategory(v: string) {
  return (v || "").trim().toLowerCase();
}

function normalizeText(v: string) {
  return (v || "").trim().toLowerCase();
}

function inStockPill(stock?: number) {
  if (typeof stock !== "number") {
    return { kind: "na" as const, label: "STOCK N/A" };
  }
  if (stock <= 0) {
    return { kind: "out" as const, label: "OUT" };
  }
  if (stock <= 5) {
    return { kind: "low" as const, label: `LOW · ${stock}` };
  }
  return { kind: "ok" as const, label: `IN STOCK · ${stock}` };
}

function sumCartCount(cart: CartLine[]) {
  return cart.reduce((n, l) => n + (l.qty || 0), 0);
}

function sumCartTotal(cart: CartLine[]) {
  return cart.reduce((s, l) => s + (l.price_cents || 0) * (l.qty || 0), 0);
}

function getCatalogDebugEmpty(store: StoreMode) {
  if (store === "dev") {
    return "Dev store is currently empty (rows=0). Seed dev inventory or point dev to the right DB.";
  }
  if (store === "sandbox") {
    return "Sandbox store may be empty unless seeded.";
  }
  return "Catalog is empty (rows=0). Backend seed/DB path issue.";
}

function getModeFromUrl(): "customer" | "operator" {
  const qs = new URLSearchParams(window.location.search);
  const m = (qs.get("mode") || "").toLowerCase();
  return m === "operator" ? "operator" : "customer";
}

/* =========================
   Operator key
========================= */
const OPERATOR_KEY =
  String((import.meta as any)?.env?.VITE_OPERATOR_KEY ?? "WOLF-777").trim() ||
  "WOLF-777";

const MAX_KEY_ATTEMPTS = 3;
const LOCKOUT_SECONDS = 60;

/* =========================
   Main
========================= */
export default function App() {
  return (
    <ErrorBoundary>
      <AppInner />
    </ErrorBoundary>
  );
}

function AppInner() {
  const [mode, setMode] = useState<"customer" | "operator">(() => {
    const urlMode = getModeFromUrl();
    const saved = safeGetLS(LS.mode, urlMode);
    return saved === "operator" || saved === "customer" ? saved : urlMode;
  });

  const [safeMode, setSafeMode] = useState(() => safeGetLS(LS.safe, "1") === "1");
  const [fxEnhanced, setFxEnhanced] = useState(
    () => safeGetLS(LS.fx, "enhanced") === "enhanced"
  );

  const [store, setStore] = useState<StoreMode>(() => {
    const v = safeGetLS(LS.store, "main") as StoreMode;
    return (v || "main") as StoreMode;
  });

  const [toast, setToast] = useState<Toast>(null);

  const [online, setOnline] = useState(false);
  const [healthTs, setHealthTs] = useState("");

  const [catalog, setCatalog] = useState<CatalogItem[]>([]);
  const [loading, setLoading] = useState(true);

  const [q, setQ] = useState(() => safeGetLS(LS.q, ""));
  const [category, setCategory] = useState(() => safeGetLS(LS.cat, "all"));
  const [sort, setSort] = useState<SortMode>(
    () => (safeGetLS(LS.sort, "relevance") as SortMode) || "relevance"
  );

  const [cart, setCart] = useState<CartLine[]>(() =>
    safeGetJSON<CartLine[]>(LS.cart, [])
  );

  const [operatorKeyInput, setOperatorKeyInput] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [isOperator, setIsOperator] = useState(false);
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [lockedUntilMs, setLockedUntilMs] = useState(0);

  const [stockEdits, setStockEdits] = useState<Record<string, number>>({});
  const [savingInv, setSavingInv] = useState(false);

  const [orders, setOrders] = useState<OrderSummary[]>([]);
  const [checkingOut, setCheckingOut] = useState(false);

  const aliveRef = useRef(true);

  useEffect(() => safeSetLS(LS.mode, mode), [mode]);
  useEffect(() => safeSetLS(LS.store, String(store)), [store]);
  useEffect(() => safeSetLS(LS.safe, safeMode ? "1" : "0"), [safeMode]);
  useEffect(
    () => safeSetLS(LS.fx, fxEnhanced ? "enhanced" : "minimal"),
    [fxEnhanced]
  );
  useEffect(() => safeSetLS(LS.q, q), [q]);
  useEffect(() => safeSetLS(LS.cat, category), [category]);
  useEffect(() => safeSetLS(LS.sort, sort), [sort]);
  useEffect(() => safeSetJSON(LS.cart, cart), [cart]);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 2600);
    return () => window.clearTimeout(t);
  }, [toast]);

  const rootClass = useMemo(() => {
    const a = ["app-root", "fx-mode"];
    if (safeMode) a.push("safe-mode");
    a.push(fxEnhanced ? "fx-enhanced" : "fx-minimal");
    if (fxEnhanced && !safeMode) a.push("scanlines");
    a.push(mode === "operator" ? "mode-operator" : "mode-customer");
    return a.join(" ");
  }, [safeMode, fxEnhanced, mode]);

  const isLocked = lockedUntilMs > Date.now();
  const lockRemainingSec = isLocked
    ? Math.max(1, Math.ceil((lockedUntilMs - Date.now()) / 1000))
    : 0;

  const categories = useMemo(() => {
    const set = new Set<string>();

    for (const p of catalog) {
      const c = (p as any)?.category ? String((p as any).category).trim() : "";
      if (c) set.add(c);
    }

    return ["all", ...Array.from(set).sort((a, b) => a.localeCompare(b))];
  }, [catalog]);

  const lowStockCount = useMemo(() => {
    let n = 0;
    for (const p of catalog) {
      const stock = (p as any)?.stock;
      if (typeof stock === "number" && stock > 0 && stock <= 5) n++;
    }
    return n;
  }, [catalog]);

  const filtered = useMemo(() => {
    const needle = normalizeText(q);
    const catNeedle = normalizeCategory(category);

    let list = catalog;

    if (catNeedle !== "all") {
      list = list.filter(
        (p) =>
          normalizeCategory(String((p as any)?.category || "")) === catNeedle
      );
    }

    if (needle) {
      list = list.filter((p) => {
        const hay = normalizeText(
          `${(p as any)?.name || ""} ${(p as any)?.sku || ""} ${(p as any)?.category || ""} ${(p as any)?.description || ""}`
        );
        return hay.includes(needle);
      });
    }

    const withKey = list.map((p) => ({
      p,
      price: Number((p as any)?.price_cents ?? 0),
      stock: typeof (p as any)?.stock === "number" ? (p as any).stock : -1,
      name: normalizeText(String((p as any)?.name || "")),
    }));

    switch (sort) {
      case "price_asc":
        withKey.sort((a, b) => a.price - b.price);
        break;
      case "price_desc":
        withKey.sort((a, b) => b.price - a.price);
        break;
      case "name_asc":
        withKey.sort((a, b) => a.name.localeCompare(b.name));
        break;
      case "stock_desc":
        withKey.sort((a, b) => b.stock - a.stock);
        break;
      default:
        break;
    }

    return withKey.map((x) => x.p);
  }, [catalog, q, category, sort]);

  const cartCount = useMemo(() => sumCartCount(cart), [cart]);
  const totalCents = useMemo(() => sumCartTotal(cart), [cart]);

  const checkoutItems: CheckoutItem[] = useMemo(
    () =>
      cart.map((l) => ({
        id: l.id,
        sku: l.sku,
        name: l.name,
        unit_amount_cents: l.price_cents,
        quantity: l.qty,
      })),
    [cart]
  );

  const dirtyCount = useMemo(() => {
    let n = 0;
    for (const p of catalog) {
      const id = String((p as any)?.id || "");
      if (!id) continue;

      const current = (p as any)?.stock;
      const edited = stockEdits[id];

      if (
        typeof edited === "number" &&
        typeof current === "number" &&
        edited !== current
      ) {
        n++;
      }
    }
    return n;
  }, [catalog, stockEdits]);

  async function refresh() {
    setLoading(true);
    setOnline(false);
    setHealthTs("");

    try {
      const h = await httpJSON<any>("health");
      if (!aliveRef.current) return;

      setOnline(true);

      const ts = h?.ts;
      if (typeof ts === "string") setHealthTs(ts);

      const res = await httpJSON<any>(
        `catalog?store=${encodeURIComponent(String(store))}`
      );
      if (!aliveRef.current) return;

      const next = Array.isArray(res?.catalog)
        ? (res.catalog as CatalogItem[])
        : [];

      setCatalog(next);
      setStockEdits({});
    } catch (e: any) {
      if (!aliveRef.current) return;

      setOnline(false);
      setCatalog([]);
      setToast({
        kind: "error",
        msg: e?.message || "Backend offline / catalog failed.",
      });
    } finally {
      if (aliveRef.current) setLoading(false);
    }
  }

  async function refreshOrders() {
    try {
      const res = await httpJSON<any>("orders");
      if (!aliveRef.current) return;
      const arr = Array.isArray(res?.orders) ? (res.orders as OrderSummary[]) : [];
      setOrders(arr);
    } catch {
      // ignore if endpoint not present yet
    }
  }

  async function saveInventory() {
    if (!isOperator) {
      setToast({ kind: "error", msg: "Operator key required." });
      return;
    }

    const updates: InventorySetItem[] = [];

    for (const p of catalog) {
      const id = String((p as any)?.id || "");
      if (!id) continue;

      const current = (p as any)?.stock;
      const edited = stockEdits[id];

      if (
        typeof edited === "number" &&
        typeof current === "number" &&
        edited !== current
      ) {
        updates.push({ id, stock: edited });
      }
    }

    if (updates.length === 0) {
      setToast({ kind: "ok", msg: "No inventory changes to save." });
      return;
    }

    setSavingInv(true);

    try {
      const payload = { store, items: updates };

      const r = await httpJSON<InventorySetResponse>("inventory/set", {
        method: "POST",
        headers: {
          "X-Operator-Key": operatorKeyInput.trim() || OPERATOR_KEY,
        },
        body: JSON.stringify(payload),
      });

      const ok = typeof r?.ok === "boolean" ? r.ok : true;
      if (!ok) throw new Error(r?.message || "Inventory update failed.");

      setToast({
        kind: "ok",
        msg: `Inventory saved (${updates.length} item(s)).`,
      });

      await refresh();
    } catch (e: any) {
      setToast({
        kind: "error",
        msg: e?.message || "Inventory save failed.",
      });
    } finally {
      setSavingInv(false);
    }
  }

  async function checkoutToBackend(email = "") {
    if (checkoutItems.length === 0) {
      setToast({ kind: "error", msg: "Cart is empty." });
      return;
    }

    setCheckingOut(true);

    try {
      const payload = {
        store,
        email: String(email || "").trim(),
        items: checkoutItems,
      };

      const res = await httpJSON<any>("checkout/create-session", {
        method: "POST",
        body: JSON.stringify(payload),
      });

      const redirectUrl =
        res?.url ||
        res?.checkout_url ||
        res?.redirect_url ||
        res?.checkoutUrl ||
        "";

      if (typeof redirectUrl === "string" && redirectUrl.trim()) {
        window.location.assign(redirectUrl);
        return;
      }

      setToast({
        kind: "ok",
        msg: res?.message || "Checkout session created.",
      });
    } catch (e: any) {
      setToast({
        kind: "error",
        msg: e?.message || "Checkout failed.",
      });
    } finally {
      setCheckingOut(false);
    }
  }

  useEffect(() => {
    aliveRef.current = true;
    refresh();

    return () => {
      aliveRef.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store]);

  useEffect(() => {
    const id = window.setInterval(() => {
      httpJSON<any>("health")
        .then((h) => {
          if (!aliveRef.current) return;
          setOnline(true);

          const ts = h?.ts;
          if (typeof ts === "string") setHealthTs(ts);
        })
        .catch(() => {
          if (!aliveRef.current) return;
          setOnline(false);
        });

      if (mode === "operator" && isOperator) {
        refreshOrders();
      }
    }, 15000);

    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, isOperator]);

  function addToCart(item: CatalogItem) {
    const id = String((item as any)?.id || "");
    const name = String((item as any)?.name || "Item");
    const sku = (item as any)?.sku ? String((item as any).sku) : undefined;
    const image_url = (item as any)?.image_url
      ? String((item as any).image_url)
      : undefined;
    const price = Number((item as any)?.price_cents ?? 0);
    const stock =
      typeof (item as any)?.stock === "number" ? (item as any).stock : undefined;

    if (!id) return;

    if (stock !== undefined && stock <= 0) {
      setToast({ kind: "error", msg: "Out of stock." });
      return;
    }

    setCart((prev) => {
      const i = prev.findIndex((x) => x.id === id);

      if (i >= 0) {
        const copy = [...prev];
        copy[i] = { ...copy[i], qty: copy[i].qty + 1 };
        return copy;
      }

      return [
        ...prev,
        { id, sku, image_url, name, price_cents: price, qty: 1 },
      ];
    });

    setToast({ kind: "ok", msg: `Added: ${name}` });
  }

  function decLine(id: string) {
    setCart((prev) =>
      prev
        .map((l) => (l.id === id ? { ...l, qty: l.qty - 1 } : l))
        .filter((l) => l.qty > 0)
    );
  }

  function incLine(id: string) {
    setCart((prev) =>
      prev.map((l) => (l.id === id ? { ...l, qty: l.qty + 1 } : l))
    );
  }

  function removeLine(id: string) {
    setCart((prev) => prev.filter((l) => l.id !== id));
  }

  function clearCart() {
    setCart([]);
    setToast({ kind: "ok", msg: "Cart cleared." });
  }

  function submitOperatorKey(e: React.FormEvent) {
    e.preventDefault();

    if (isLocked) {
      setToast({
        kind: "error",
        msg: `Locked. Try again in ${lockRemainingSec}s.`,
      });
      return;
    }

    const trimmed = operatorKeyInput.trim();

    if (!trimmed) {
      setToast({ kind: "error", msg: "Enter operator key." });
      return;
    }

    if (trimmed === OPERATOR_KEY) {
      setIsOperator(true);
      setFailedAttempts(0);
      setLockedUntilMs(0);
      setToast({ kind: "ok", msg: "Operator authenticated." });
      refreshOrders();
      return;
    }

    setFailedAttempts((prev) => {
      const next = prev + 1;
      const remaining = MAX_KEY_ATTEMPTS - next;

      if (remaining <= 0) {
        const until = Date.now() + LOCKOUT_SECONDS * 1000;
        setLockedUntilMs(until);
        setIsOperator(false);
        setToast({ kind: "error", msg: `LOCKOUT: ${LOCKOUT_SECONDS}s.` });
        return 0;
      }

      setToast({
        kind: "error",
        msg: `Invalid key. ${remaining} attempt(s) left.`,
      });

      return next;
    });
  }

  function disarm() {
    setIsOperator(false);
    setOperatorKeyInput("");
    setStockEdits({});
    setToast({ kind: "ok", msg: "Operator disarmed." });
  }

  function setEditStock(id: string, value: number) {
    setStockEdits((prev) => ({ ...prev, [id]: value }));
  }

  const year = new Date().getFullYear();
  const operatorBadge = isLocked
    ? `LOCKED ${lockRemainingSec}s`
    : isOperator
      ? "ARMED"
      : "DISARMED";

  return (
    <div className={rootClass}>
      {toast && (
        <div
          className={`toast ${toast.kind === "ok" ? "toast-ok" : "toast-error"}`}
        >
          {toast.msg}
        </div>
      )}

      <div className="status-bar" style={{ marginTop: 0 }}>
        <div className="status-left">
          <span className="status-dot" />
          <span className="status-label">SYSTEM STATUS:</span>
          <span className={`status-value ${online ? "" : "status-red"}`}>
            {online ? "GREEN" : "OFFLINE"}
          </span>
          {healthTs ? <span className="status-tag">ts → {healthTs}</span> : null}
          <span className="status-tag">
            API → {ORIGIN ? ORIGIN : "same-origin"}
          </span>
        </div>

        <div className="status-middle">
          <span className="status-tag">Catalog → /api/catalog</span>
          <span className="status-tag">Low Stock → {lowStockCount}</span>
          <span className="status-tag">Mode → {mode}</span>
        </div>

        <div
          className="status-right"
          style={{ display: "flex", alignItems: "center", gap: 10 }}
        >
          <span className={`safety-pill ${safeMode ? "safety-on" : "safety-off"}`}>
            Safety {safeMode ? "ON" : "OFF"}
          </span>

          <button
            className="chip chip-compact"
            onClick={refresh}
            title="Refresh catalog + health"
          >
            Refresh
          </button>

          <button
            className={`chip chip-compact ${mode === "customer" ? "chip-active" : ""}`}
            onClick={() => setMode("customer")}
            title="Customer mode"
          >
            Customer
          </button>

          <button
            className={`chip chip-compact ${mode === "operator" ? "chip-active" : ""}`}
            onClick={() => setMode("operator")}
            title="Operator mode"
          >
            Operator
          </button>
        </div>
      </div>

      <header className="hero">
        <div className="hero-left">
          <div className="pill pill-main">I AM THE ONE</div>
          <h1 className="hero-title">Multi-Store Commerce Engine</h1>
          <p className="hero-subtitle">
            {mode === "operator"
              ? "Operator View · Inventory & Orders"
              : "Customer View · v2 stable core + v3 visual layer"}
          </p>
        </div>

        <div className="hero-right">
          <div className="hero-stat">
            <span className="label">Store</span>
            <span className="value">{String(store).toUpperCase()}</span>
          </div>

          <div className="hero-stat">
            <span className="label">Products</span>
            <span className="value">{loading ? "…" : catalog.length}</span>
          </div>

          <div className="hero-stat">
            <span className="label">
              {mode === "operator" ? "Dirty Edits" : "Cart"}
            </span>
            <span className="value">
              {mode === "operator" ? dirtyCount : cartCount}
            </span>
          </div>
        </div>
      </header>

      <main className="layout">
        <section className="panel">
          <div className="panel-header">
            <div>
              <h2>{mode === "operator" ? "Inventory" : "Catalog"}</h2>
              <p className="panel-subtitle">
                {mode === "operator"
                  ? "Edit stock, save to backend. Orders list is on the right."
                  : "Search, filter, sort, add to cart, and show product images cleanly."}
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
                    title={`Switch store to ${s}`}
                  >
                    {String(s).toUpperCase()}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {mode === "customer" && (
            <div className="catalog-toolbar">
              <input
                className="catalog-search"
                placeholder="Search name / SKU / category…"
                value={q}
                onChange={(e) => setQ(e.target.value)}
              />

              <select
                className="catalog-select"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              >
                {categories.map((c) => (
                  <option key={c} value={c}>
                    {c === "all" ? "All categories" : c}
                  </option>
                ))}
              </select>

              <select
                className="catalog-select"
                value={sort}
                onChange={(e) => setSort(e.target.value as SortMode)}
              >
                <option value="relevance">Sort: Relevance</option>
                <option value="price_asc">Sort: Price (Low)</option>
                <option value="price_desc">Sort: Price (High)</option>
                <option value="name_asc">Sort: Name (A–Z)</option>
                <option value="stock_desc">Sort: Stock (High)</option>
              </select>

              <button
                className="chip chip-compact"
                onClick={() => {
                  setQ("");
                  setCategory("all");
                  setSort("relevance");
                  setToast({ kind: "ok", msg: "Filters cleared." });
                }}
                title="Clear filters"
              >
                Clear
              </button>
            </div>
          )}

          {loading ? (
            <div className="product-grid">
              {Array.from({ length: 10 }).map((_, i) => (
                <div key={i} className="product-card skeleton-card">
                  <div className="skeleton-img" />
                  <div className="skeleton-line" />
                  <div className="skeleton-line short" />
                  <div className="skeleton-row">
                    <div className="skeleton-pill" />
                    <div className="skeleton-pill" />
                  </div>
                </div>
              ))}
            </div>
          ) : catalog.length === 0 ? (
            <p className="empty-state">{getCatalogDebugEmpty(store)}</p>
          ) : filtered.length === 0 ? (
            <p className="empty-state">No matches. Try clearing filters.</p>
          ) : (
            <div className="product-grid">
              {filtered.map((p) => {
                const id = String((p as any)?.id || "");
                const sku = (p as any)?.sku ? String((p as any).sku) : "";
                const name = String((p as any)?.name || "Item");
                const desc = String((p as any)?.description || "");
                const categoryTxt = String((p as any)?.category || "Product");
                const price = Number((p as any)?.price_cents ?? 0);
                const stock =
                  typeof (p as any)?.stock === "number"
                    ? (p as any).stock
                    : undefined;
                const out = stock !== undefined && stock <= 0;
                const pill = inStockPill(stock);

                const edited = stockEdits[id];
                const showEdited =
                  mode === "operator" &&
                  typeof edited === "number" &&
                  typeof stock === "number" &&
                  edited !== stock;

                return (
                  <article
                    key={id || sku || name}
                    className={`product-card fx-pulse ${out ? "product-out" : ""}`}
                  >
                    <div className="product-top" style={{ position: "relative" }}>
                      <ProductImage
                        sku={sku}
                        src={(p as any)?.image_url}
                        alt={name}
                        className="product-image"
                      />

                      {pill.kind === "out" ? (
                        <div
                          className="product-overlay"
                          style={{
                            position: "absolute",
                            inset: 0,
                            display: "grid",
                            placeItems: "center",
                          }}
                        >
                          OUT
                        </div>
                      ) : null}
                    </div>

                    <div className="product-main">
                      <div className="product-chip-row">
                        <span className="pill pill-category">
                          {categoryTxt.toUpperCase()}
                        </span>

                        {pill.kind === "na" ? (
                          <span className="badge-soft">{pill.label}</span>
                        ) : pill.kind === "ok" ? (
                          <span className="pill pill-ok">{pill.label}</span>
                        ) : pill.kind === "low" ? (
                          <span className="pill pill-warn">{pill.label}</span>
                        ) : (
                          <span className="pill pill-danger">{pill.label}</span>
                        )}

                        {showEdited ? <span className="badge-soft">EDITED</span> : null}
                      </div>

                      <h3 className="product-name">{name}</h3>
                      <p className="product-description">
                        {desc || "Teal cyber catalog item."}
                      </p>
                    </div>

                    <div className="product-footer">
                      <div className="product-price-block">
                        <div className="product-price">{money(price)}</div>
                        <div className="product-meta">
                          {sku ? `SKU ${sku}` : "SKU N/A"}
                        </div>
                      </div>

                      {mode === "customer" ? (
                        <button
                          className="btn btn-primary"
                          disabled={out}
                          onClick={() => addToCart(p)}
                        >
                          Add
                        </button>
                      ) : (
                        <div style={{ display: "grid", gap: 8, minWidth: 120 }}>
                          <label style={{ fontSize: 12, opacity: 0.85 }}>Stock</label>
                          <input
                            value={
                              typeof stockEdits[id] === "number"
                                ? String(stockEdits[id])
                                : typeof stock === "number"
                                  ? String(stock)
                                  : ""
                            }
                            onChange={(e) => {
                              const v = e.target.value.trim();
                              if (v === "") return;
                              const n = Number(v);
                              if (Number.isNaN(n)) return;
                              setEditStock(id, Math.max(0, Math.floor(n)));
                            }}
                            inputMode="numeric"
                            style={{ padding: "10px 12px", borderRadius: 10 }}
                          />
                          <button
                            className="btn btn-secondary"
                            type="button"
                            onClick={() => {
                              if (typeof stock === "number") setEditStock(id, stock);
                            }}
                            disabled={typeof stock !== "number"}
                          >
                            Reset
                          </button>
                        </div>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        <aside className="panel side-panel">
          {mode === "customer" ? (
            <>
              <div className="card-block">
                <div className="card-block-header">
                  <strong>Cart</strong>
                  <span className="badge-soft">{money(totalCents)}</span>
                </div>

                {cart.length === 0 ? (
                  <p className="empty-state">Cart is empty.</p>
                ) : (
                  <>
                    <ul className="cart-list">
                      {cart.map((l) => (
                        <li key={l.id} className="cart-line">
                          <ProductImage
                            sku={l.sku}
                            src={l.image_url}
                            alt={l.name}
                            className="cart-thumb"
                          />

                          <div className="cart-line-main">
                            <div className="cart-line-name">{l.name}</div>
                            <div className="cart-line-meta">
                              {money(l.price_cents)} · {l.sku || "SKU N/A"}
                            </div>
                          </div>

                          <div className="cart-line-actions">
                            <button
                              className="chip chip-compact"
                              onClick={() => decLine(l.id)}
                              title="Decrease"
                            >
                              -
                            </button>
                            <span className="cart-line-qty">{l.qty}</span>
                            <button
                              className="chip chip-compact"
                              onClick={() => incLine(l.id)}
                              title="Increase"
                            >
                              +
                            </button>
                            <button
                              className="chip chip-compact"
                              onClick={() => removeLine(l.id)}
                              title="Remove"
                            >
                              ×
                            </button>
                          </div>
                        </li>
                      ))}
                    </ul>

                    <div style={{ display: "flex", gap: 10, marginTop: 12 }}>
                      <button
                        className="btn btn-secondary"
                        onClick={clearCart}
                        style={{ flex: 1 }}
                      >
                        Clear Cart
                      </button>
                      <button
                        className="btn btn-primary"
                        onClick={() => checkoutToBackend("")}
                        style={{ flex: 1 }}
                        disabled={cart.length === 0 || checkingOut}
                        title="POST /api/checkout/create-session"
                      >
                        {checkingOut ? "Working..." : "Checkout"}
                      </button>
                    </div>
                  </>
                )}
              </div>

              <div className="card-block">
                <div className="card-block-header">
                  <strong>Visual Controls</strong>
                </div>

                <div className="safety-row">
                  <label className="toggle">
                    <input
                      checked={safeMode}
                      onChange={(e) => setSafeMode(e.target.checked)}
                      type="checkbox"
                    />
                    <span className="toggle-slider" />
                    <span className="toggle-label">Safety mode</span>
                  </label>
                  <p className="safety-help">
                    Safety ON reduces intense effects. Use OFF only if you’re
                    comfortable.
                  </p>
                </div>

                <div className="fx-row">
                  <span className="fx-label">FX</span>
                  <div className="fx-buttons">
                    <button
                      className={`chip chip-compact ${fxEnhanced ? "chip-active" : ""}`}
                      onClick={() => setFxEnhanced(true)}
                    >
                      Enhanced
                    </button>
                    <button
                      className={`chip chip-compact ${!fxEnhanced ? "chip-active" : ""}`}
                      onClick={() => setFxEnhanced(false)}
                    >
                      Minimal
                    </button>
                  </div>
                </div>
              </div>

              <div className="card-block">
                <p className="card-note">
                  Operator panel: open <b>?mode=operator</b> to manage inventory.
                </p>
                <p className="card-note">
                  Images: UI prefers <b>/products/{"{SKU}"}.png</b> when present.
                </p>
              </div>
            </>
          ) : (
            <>
              <div className="card-block">
                <div className="card-block-header">
                  <strong>Operator Auth</strong>
                  <span className="badge-soft">{operatorBadge}</span>
                </div>

                <form onSubmit={submitOperatorKey} style={{ display: "grid", gap: 10 }}>
                  <input
                    className="operator-key-input"
                    placeholder={isLocked ? `Locked (${lockRemainingSec}s)` : "Operator key"}
                    value={operatorKeyInput}
                    onChange={(e) => setOperatorKeyInput(e.target.value)}
                    type={showKey ? "text" : "password"}
                    disabled={isLocked}
                    autoComplete="off"
                    autoCorrect="off"
                    autoCapitalize="off"
                    spellCheck={false}
                  />

                  <div style={{ display: "flex", gap: 10 }}>
                    <button
                      type="button"
                      className="chip chip-compact"
                      onClick={() => setShowKey((p) => !p)}
                      disabled={isLocked}
                    >
                      {showKey ? "HIDE" : "SHOW"}
                    </button>

                    <button
                      type="submit"
                      className="chip chip-compact"
                      disabled={isLocked}
                    >
                      {isOperator ? "ACK" : "ARM"}
                    </button>

                    <button
                      type="button"
                      className="chip chip-compact"
                      onClick={disarm}
                      disabled={!isOperator}
                    >
                      DISARM
                    </button>
                  </div>

                  <div style={{ fontSize: 12, opacity: 0.85 }}>
                    Attempts: {failedAttempts}/{MAX_KEY_ATTEMPTS}{" "}
                    {isLocked ? `· LOCKED ${lockRemainingSec}s` : ""}
                  </div>
                </form>
              </div>

              <div className="card-block">
                <div className="card-block-header">
                  <strong>Inventory</strong>
                  <span className="badge-soft">{dirtyCount} changed</span>
                </div>

                <button
                  className="btn btn-primary"
                  disabled={!isOperator || savingInv || dirtyCount === 0}
                  onClick={saveInventory}
                  title="POST /api/inventory/set"
                >
                  {savingInv ? "Saving..." : `Save Inventory (${dirtyCount})`}
                </button>

                <p className="card-note" style={{ marginTop: 10 }}>
                  This posts updates to <b>/api/inventory/set</b> and sends{" "}
                  <b>X-Operator-Key</b>.
                </p>
              </div>

              <div className="card-block">
                <div className="card-block-header">
                  <strong>Last Orders</strong>
                  <span className="badge-soft">
                    {orders.length ? `${Math.min(5, orders.length)} shown` : "none"}
                  </span>
                </div>

                <button
                  className="chip chip-compact"
                  onClick={refreshOrders}
                  disabled={!isOperator}
                >
                  Refresh Orders
                </button>

                {orders.length === 0 ? (
                  <p className="empty-state" style={{ marginTop: 10 }}>
                    No orders yet (or /api/orders not implemented).
                  </p>
                ) : (
                  <ul className="orders-list" style={{ marginTop: 10 }}>
                    {orders.slice(0, 5).map((o) => (
                      <li key={o.id} className="orders-line">
                        <div className="orders-line-main">
                          <span className="orders-amount">
                            {money(o.amount_cents)}
                          </span>
                          <span className="orders-store">
                            {String(o.store || "unknown").toUpperCase()}
                          </span>
                        </div>
                        <div className="orders-meta">
                          {new Date(o.timestamp).toLocaleString()}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </>
          )}
        </aside>
      </main>

      <footer className="footer">
        <span>© {year} Andrew Wolverton. All Rights Reserved.</span>
        <span>
          Use <b>?mode=operator</b> for operator console
        </span>
      </footer>
    </div>
  );
}