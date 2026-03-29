// Copyright (c) 2026 Andrew Wolverton. All Rights Reserved.
// I AM THE ONE™ — Customer App (Multi-Store Catalog + Live Inventory + Checkout)

import React, { useEffect, useMemo, useRef, useState } from "react";
import { getCatalog, getHealth, getInventory, postCheckout } from "./api";
import type { CatalogItem, StoreMode } from "./types";
import ProductImage from "./components/ProductImage";

type SortMode =
  | "relevance"
  | "price_asc"
  | "price_desc"
  | "name_asc"
  | "stock_desc";

type CartLine = {
  product_id: string;
  inv_id: string;
  sku?: string;
  name: string;
  unit_amount_cents: number;
  qty: number;
};

type ToastKind = "ok" | "error";
type ToastState = { kind: ToastKind; msg: string } | null;

const LS = {
  store: "iam.store",
  safe: "iam.safe",
  fx: "iam.fx",
  q: "iam.q",
  cat: "iam.cat",
  sort: "iam.sort",
  cart: "iam.cart",
};

const skuKey = (v: unknown) => String(v ?? "").trim().toUpperCase();
const norm = (v: unknown) => String(v ?? "").toLowerCase().trim();

function money(cents: number) {
  return ((cents || 0) / 100).toLocaleString(undefined, {
    style: "currency",
    currency: "USD",
  });
}

function safeJSONParse<T>(s: string | null, fallback: T): T {
  if (!s) return fallback;
  try {
    return JSON.parse(s) as T;
  } catch {
    return fallback;
  }
}

function normalizeArray(res: any): any[] {
  return Array.isArray(res)
    ? res
    : Array.isArray(res?.items)
      ? res.items
      : Array.isArray(res?.catalog)
        ? res.catalog
        : Array.isArray(res?.inventory)
          ? res.inventory
          : [];
}

function inStockPill(stock?: number) {
  if (typeof stock !== "number") {
    return { kind: "na" as const, label: "STOCK N/A" };
  }
  if (stock <= 0) {
    return { kind: "out" as const, label: "OUT" };
  }
  if (stock <= 5) {
    return { kind: "low" as const, label: `LOW (${stock})` };
  }
  return { kind: "ok" as const, label: `IN (${stock})` };
}

export default function CustomerApp() {
  const aliveRef = useRef(true);

  const [store, setStore] = useState<StoreMode>(() => {
    const raw = norm(localStorage.getItem(LS.store));
    return raw === "main" || raw === "dev" || raw === "sandbox"
      ? (raw as StoreMode)
      : "main";
  });

  const [safeMode, setSafeMode] = useState(
    () => localStorage.getItem(LS.safe) === "1"
  );
  const [fxEnhanced, setFxEnhanced] = useState(
    () => localStorage.getItem(LS.fx) !== "0"
  );

  const [catalog, setCatalog] = useState<CatalogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [isCheckingOut, setIsCheckingOut] = useState(false);

  const [q, setQ] = useState(() => localStorage.getItem(LS.q) || "");
  const [category, setCategory] = useState(
    () => localStorage.getItem(LS.cat) || "all"
  );
  const [sort, setSort] = useState<SortMode>(
    () => (localStorage.getItem(LS.sort) as SortMode) || "relevance"
  );

  const [online, setOnline] = useState(true);
  const [healthTs, setHealthTs] = useState("");

  const [cart, setCart] = useState<CartLine[]>(() => {
    const raw = safeJSONParse<any[]>(localStorage.getItem(LS.cart), []);
    if (!Array.isArray(raw)) return [];

    return raw
      .map((line) => ({
        product_id: String(line?.product_id ?? "").trim(),
        inv_id: String(line?.inv_id ?? "").trim(),
        sku: line?.sku ? String(line.sku) : undefined,
        name: String(line?.name || "Item"),
        unit_amount_cents: Number(line?.unit_amount_cents ?? 0) || 0,
        qty: Number(line?.qty ?? 0) || 0,
      }))
      .filter((line) => line.inv_id && line.qty > 0);
  });

  const [toast, setToast] = useState<ToastState>(null);
  const [lastOrderId, setLastOrderId] = useState("");
  const [lastOrderMsg, setLastOrderMsg] = useState("");

  useEffect(() => localStorage.setItem(LS.store, store), [store]);
  useEffect(
    () => localStorage.setItem(LS.safe, safeMode ? "1" : "0"),
    [safeMode]
  );
  useEffect(
    () => localStorage.setItem(LS.fx, fxEnhanced ? "1" : "0"),
    [fxEnhanced]
  );
  useEffect(() => localStorage.setItem(LS.q, q), [q]);
  useEffect(() => localStorage.setItem(LS.cat, category), [category]);
  useEffect(() => localStorage.setItem(LS.sort, sort), [sort]);
  useEffect(() => localStorage.setItem(LS.cart, JSON.stringify(cart)), [cart]);

  const stockByInvId = useMemo(() => {
    const m = new Map<string, number>();

    for (const p of catalog as any[]) {
      const inv = String(p?.inv_id ?? "").trim();
      const s = p?.stock;
      if (inv && typeof s === "number") {
        m.set(inv, s);
      }
    }

    return m;
  }, [catalog]);

  const metaByInvId = useMemo(() => {
    const m = new Map<
      string,
      {
        product_id: string;
        sku?: string;
        name: string;
        unit_amount_cents: number;
      }
    >();

    for (const p of catalog as any[]) {
      const inv = String(p?.inv_id ?? "").trim();
      const product_id = String(p?.id ?? p?.product_id ?? "").trim();
      if (!inv || !product_id) continue;

      m.set(inv, {
        product_id,
        sku: p?.sku ? String(p.sku) : undefined,
        name: String(p?.name || "Item"),
        unit_amount_cents:
          Number(p?.price_cents ?? p?.unit_amount_cents ?? 0) || 0,
      });
    }

    return m;
  }, [catalog]);

  async function refresh(silent = false) {
    if (!silent) {
      setLoading(true);
    }

    try {
      const [h, catRes, invRes] = await Promise.all([
        getHealth(),
        getCatalog(store),
        getInventory(store),
      ]);

      if (!aliveRef.current) return;

      setOnline(true);
      if (typeof h?.ts === "string") {
        setHealthTs(h.ts);
      }

      const catItems = normalizeArray(catRes);
      const invItems = normalizeArray(invRes);

      const invIdBySku = new Map<string, string>();
      const stockBySku = new Map<string, number>();
      const stockById = new Map<string, number>();

      for (const r of invItems) {
        const invId = String(r?.id ?? "").trim();
        const sku = skuKey(r?.sku);
        const stock = r?.stock;

        if (invId && typeof stock === "number") {
          stockById.set(invId, stock);
        }
        if (invId && sku) {
          invIdBySku.set(sku, invId);
        }
        if (sku && typeof stock === "number") {
          stockBySku.set(sku, stock);
        }
      }

      const merged = catItems.map((p: any) => {
        const sku = skuKey(p?.sku);
        const inv_id = (sku && invIdBySku.get(sku)) || "";
        const stock =
          (inv_id && stockById.get(inv_id)) ??
          (sku ? stockBySku.get(sku) : undefined);

        const out: any = { ...p, inv_id };
        if (typeof stock === "number") {
          out.stock = stock;
        }
        return out;
      });

      setCatalog(merged);

      const repairByInvId = new Map<
        string,
        {
          product_id: string;
          sku?: string;
          name: string;
          unit_amount_cents: number;
        }
      >();

      for (const p of merged as any[]) {
        const inv = String(p?.inv_id ?? "").trim();
        const product_id = String(p?.id ?? p?.product_id ?? "").trim();
        if (!inv || !product_id) continue;

        repairByInvId.set(inv, {
          product_id,
          sku: p?.sku ? String(p.sku) : undefined,
          name: String(p?.name || "Item"),
          unit_amount_cents:
            Number(p?.price_cents ?? p?.unit_amount_cents ?? 0) || 0,
        });
      }

      setCart((prev) => {
        if (!prev.length) return prev;

        let changed = false;
        const next: CartLine[] = [];

        for (const line of prev) {
          const have = stockById.get(line.inv_id);
          if (typeof have !== "number" || have <= 0) {
            changed = true;
            continue;
          }

          const repair = repairByInvId.get(line.inv_id);

          const repairedLine: CartLine = {
            ...line,
            product_id:
              !line.product_id || line.product_id === line.inv_id
                ? repair?.product_id || ""
                : line.product_id,
            sku: line.sku || repair?.sku,
            name: line.name || repair?.name || "Item",
            unit_amount_cents:
              line.unit_amount_cents > 0
                ? line.unit_amount_cents
                : repair?.unit_amount_cents || 0,
          };

          if (!repairedLine.product_id) {
            changed = true;
            continue;
          }

          if (repairedLine.qty > have) {
            changed = true;
            next.push({ ...repairedLine, qty: have });
            continue;
          }

          if (
            repairedLine.product_id !== line.product_id ||
            repairedLine.sku !== line.sku ||
            repairedLine.name !== line.name ||
            repairedLine.unit_amount_cents !== line.unit_amount_cents
          ) {
            changed = true;
          }

          next.push(repairedLine);
        }

        if (changed) {
          setToast({ kind: "ok", msg: "Cart synced to live inventory." });
        }

        return changed ? next : prev;
      });
    } catch (e: any) {
      if (!aliveRef.current) return;
      setOnline(false);
      setCatalog([]);
      setToast({
        kind: "error",
        msg: e?.message || "Backend offline / catalog failed.",
      });
    } finally {
      if (!aliveRef.current) return;
      if (!silent) {
        setLoading(false);
      }
    }
  }

  useEffect(() => {
    aliveRef.current = true;
    void refresh();

    return () => {
      aliveRef.current = false;
    };
  }, [store]);

  const categories = useMemo(() => {
    const set = new Set<string>();

    for (const p of catalog as any[]) {
      const c = String(p?.category || "").trim();
      if (c) {
        set.add(c);
      }
    }

    return ["all", ...Array.from(set).sort((a, b) => a.localeCompare(b))];
  }, [catalog]);

  const filtered = useMemo(() => {
    const qq = norm(q);
    const cat = norm(category);

    const list = (catalog as any[]).filter((p) => {
      const name = norm(p?.name);
      const sku = norm(p?.sku);
      const c = norm(p?.category);

      const matchesQ =
        !qq || name.includes(qq) || sku.includes(qq) || c.includes(qq);

      const matchesCat = cat === "all" || !cat ? true : c === cat;
      return matchesQ && matchesCat;
    });

    const withStock = (p: any) =>
      typeof p.stock === "number" ? p.stock : -1;

    switch (sort) {
      case "price_asc":
        list.sort((a, b) => (a.price_cents ?? 0) - (b.price_cents ?? 0));
        break;
      case "price_desc":
        list.sort((a, b) => (b.price_cents ?? 0) - (a.price_cents ?? 0));
        break;
      case "name_asc":
        list.sort((a, b) =>
          String(a.name ?? "").localeCompare(String(b.name ?? ""))
        );
        break;
      case "stock_desc":
        list.sort((a, b) => withStock(b) - withStock(a));
        break;
      default:
        break;
    }

    return list;
  }, [catalog, q, category, sort]);

  const totalCents = useMemo(() => {
    return cart.reduce(
      (sum, l) => sum + (l.unit_amount_cents || 0) * (l.qty || 0),
      0
    );
  }, [cart]);

  function addToCart(item: CatalogItem) {
    setLastOrderId("");
    setLastOrderMsg("");

    const product_id = String(
      (item as any)?.id ?? (item as any)?.product_id ?? ""
    ).trim();
    const inv = String((item as any)?.inv_id ?? "").trim();
    const sku = (item as any)?.sku ? String((item as any).sku) : undefined;
    const name = String((item as any)?.name || "Item");
    const price = Number(
      (item as any)?.price_cents ?? (item as any)?.unit_amount_cents ?? 0
    );
    const stock =
      typeof (item as any)?.stock === "number"
        ? (item as any).stock
        : undefined;

    if (!product_id) {
      setToast({ kind: "error", msg: "No catalog product id for this item." });
      return;
    }

    if (!inv) {
      setToast({
        kind: "error",
        msg: "No inventory id for this SKU (catalog/inventory mismatch).",
      });
      return;
    }

    if (typeof stock !== "number") {
      setToast({ kind: "error", msg: "Stock unavailable. Hit Refresh." });
      return;
    }

    if (stock <= 0) {
      setToast({ kind: "error", msg: "Out of stock." });
      return;
    }

    setCart((prev) => {
      const i = prev.findIndex((x) => x.inv_id === inv);
      const existingQty = i >= 0 ? prev[i].qty : 0;

      if (existingQty + 1 > stock) {
        setToast({ kind: "error", msg: `Only ${stock} in stock.` });
        return prev;
      }

      if (i >= 0) {
        const copy = [...prev];
        copy[i] = {
          ...copy[i],
          product_id,
          sku: sku || copy[i].sku,
          name,
          unit_amount_cents: price,
          qty: copy[i].qty + 1,
        };
        return copy;
      }

      return [
        ...prev,
        {
          product_id,
          inv_id: inv,
          sku,
          name,
          unit_amount_cents: price,
          qty: 1,
        },
      ];
    });

    setToast({ kind: "ok", msg: `Added: ${name}` });
  }

  function decLine(inv_id: string) {
    setCart((prev) =>
      prev
        .map((l) => (l.inv_id === inv_id ? { ...l, qty: l.qty - 1 } : l))
        .filter((l) => l.qty > 0)
    );
  }

  function incLine(inv_id: string) {
    setCart((prev) => {
      const line = prev.find((l) => l.inv_id === inv_id);
      if (!line) return prev;

      const have = stockByInvId.get(inv_id);
      if (typeof have !== "number") {
        setToast({ kind: "error", msg: "Stock unavailable. Hit Refresh." });
        return prev;
      }

      if (line.qty + 1 > have) {
        setToast({ kind: "error", msg: `Only ${have} in stock.` });
        return prev;
      }

      return prev.map((l) =>
        l.inv_id === inv_id ? { ...l, qty: l.qty + 1 } : l
      );
    });
  }

  function removeLine(inv_id: string) {
    setCart((prev) => prev.filter((l) => l.inv_id !== inv_id));
  }

  function clearCart() {
    setCart([]);
    setToast({ kind: "ok", msg: "Cart cleared." });
  }

  async function checkout() {
    if (!cart.length) {
      setToast({ kind: "error", msg: "Cart is empty." });
      return;
    }

    if (isCheckingOut) return;

    setLastOrderId("");
    setLastOrderMsg("");
    setIsCheckingOut(true);

    try {
      setToast({ kind: "ok", msg: "Validating stock..." });

      const invRes = await getInventory(store);
      const invItems = normalizeArray(invRes);

      const liveStockById = new Map<string, number>();
      for (const r of invItems) {
        const invId = String(r?.id ?? "").trim();
        const stock = r?.stock;
        if (invId && typeof stock === "number") {
          liveStockById.set(invId, stock);
        }
      }

      const cleaned: CartLine[] = [];
      let changed = false;

      for (const line of cart) {
        const have = liveStockById.get(line.inv_id);

        if (typeof have !== "number" || have <= 0) {
          changed = true;
          continue;
        }

        const meta = metaByInvId.get(line.inv_id);

        const repaired: CartLine = {
          ...line,
          product_id:
            !line.product_id || line.product_id === line.inv_id
              ? meta?.product_id || ""
              : line.product_id,
          sku: line.sku || meta?.sku,
          name: line.name || meta?.name || "Item",
          unit_amount_cents:
            line.unit_amount_cents > 0
              ? line.unit_amount_cents
              : meta?.unit_amount_cents || 0,
        };

        if (!repaired.product_id) {
          changed = true;
          continue;
        }

        if (repaired.qty > have) {
          changed = true;
          cleaned.push({ ...repaired, qty: have });
          continue;
        }

        if (
          repaired.product_id !== line.product_id ||
          repaired.sku !== line.sku ||
          repaired.name !== line.name ||
          repaired.unit_amount_cents !== line.unit_amount_cents
        ) {
          changed = true;
        }

        cleaned.push(repaired);
      }

      if (changed) {
        setCart(cleaned);
        setToast({
          kind: "error",
          msg: "Cart changed: some items were removed or adjusted. Try checkout again.",
        });
        return;
      }

      for (const line of cleaned) {
        const have = liveStockById.get(line.inv_id);

        if (typeof have !== "number") {
          throw new Error(`Unknown inventory id: ${line.inv_id}`);
        }

        if (line.qty > have) {
          throw new Error(
            `Insufficient stock for ${line.name}: want ${line.qty}, have ${have}`
          );
        }

        if (!line.product_id) {
          throw new Error(`Missing catalog product id for ${line.name}`);
        }
      }

      setToast({ kind: "ok", msg: "Starting checkout..." });

      const items = cleaned.map((l) => ({
        product_id: l.product_id,
        id: l.product_id,
        inv_id: l.inv_id,
        inventory_id: l.inv_id,
        ...(l.sku ? { sku: l.sku } : {}),
        name: l.name,
        quantity: l.qty,
        qty: l.qty,
        unit_amount_cents: l.unit_amount_cents,
      }));

      const data = await postCheckout(store, { items });

      const url = data?.url || data?.checkout_url || data?.session_url;
      if (url) {
        window.location.assign(String(url));
        return;
      }

      const status = String(data?.status ?? "").toLowerCase();
      const success =
        data?.ok === true ||
        !!data?.order_id ||
        !!data?.id ||
        status === "created" ||
        status === "pending" ||
        status === "submitted" ||
        status.startsWith("awaiting_");

      if (success) {
        const orderId = String(data?.order_id || data?.id || "").trim();
        const msg = orderId ? `Order placed: ${orderId}` : "Order placed.";

        setLastOrderId(orderId);
        setLastOrderMsg(msg);
        setToast({ kind: "ok", msg });

        setCart([]);
        await refresh(true);
        return;
      }

      throw new Error(data?.error || data?.message || "Checkout failed.");
    } catch (e: any) {
      setToast({ kind: "error", msg: e?.message || "Checkout failed." });
      await refresh(true);
    } finally {
      setIsCheckingOut(false);
    }
  }

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 2600);
    return () => window.clearTimeout(id);
  }, [toast]);

  const rootClass = `app-root ${safeMode ? "safe-mode" : ""} ${
    fxEnhanced ? "" : "minimal-fx"
  }`;

  return (
    <div className={rootClass}>
      <div className="topbar">
        <div className="topbar-left">
          <div className="brand">
            <div className="brand-title">I AM THE ONE</div>
            <div className="brand-subtitle">Customer View</div>
          </div>

          <div className={`status-pill ${online ? "ok" : "bad"}`}>
            {online ? "ONLINE" : "OFFLINE"}
            {healthTs ? (
              <span style={{ opacity: 0.7, marginLeft: 8 }}>{healthTs}</span>
            ) : null}
          </div>
        </div>

        <div className="topbar-right">
          <button
            type="button"
            className="btn"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              void refresh();
            }}
            title="Refresh catalog + inventory + health"
          >
            Refresh
          </button>
        </div>
      </div>

      {toast ? <div className={`toast ${toast.kind}`}>{toast.msg}</div> : null}

      <main className="layout">
        <section className="panel">
          <div className="panel-header">
            <div>
              <h2>Catalog</h2>
              <p className="panel-subtitle">
                Stock is live-merged from /api/inventory. Checkout validates
                live stock before posting.
              </p>
            </div>

            <div className="store-switcher">
              <div className="store-switcher-label">Store Mode</div>
              <div className="store-switcher-buttons">
                {(["main", "dev", "sandbox"] as StoreMode[]).map((s) => (
                  <button
                    key={s}
                    type="button"
                    className={`chip chip-compact ${
                      store === s ? "chip-active" : ""
                    }`}
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setStore(s);
                    }}
                    title={`Switch store to ${s}`}
                  >
                    {s.toUpperCase()}
                  </button>
                ))}
              </div>
            </div>
          </div>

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
              type="button"
              className="chip chip-compact"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setQ("");
                setCategory("all");
                setSort("relevance");
              }}
              title="Clear filters"
            >
              Clear
            </button>
          </div>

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
          ) : filtered.length === 0 ? (
            <p className="empty-state">
              No items. Check backend /api/catalog and /api/inventory for this
              store.
            </p>
          ) : (
            <div className="product-grid">
              {filtered.map((p: any) => {
                const stock =
                  typeof p.stock === "number" ? p.stock : undefined;
                const pill = inStockPill(stock);
                const out = pill.kind === "out" || pill.kind === "na";
                const hasCatalogId = !!String(p?.id ?? "").trim();

                return (
                  <article
                    key={String(p?.id || p?.inv_id || p?.sku)}
                    className={`product-card fx-pulse ${
                      out ? "product-out" : ""
                    }`}
                  >
                    <div className="product-top">
                      <ProductImage
                        sku={p?.sku}
                        src={p?.image_url}
                        alt={p?.name}
                        preferLocalRaster
                      />
                      {out ? (
                        <div className="product-overlay">
                          {pill.kind === "na" ? "N/A" : "OUT"}
                        </div>
                      ) : null}
                    </div>

                    <div className="product-main">
                      <div className="product-chip-row">
                        <span className="pill pill-category">
                          {String(p?.category || "Product").toUpperCase()}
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
                      </div>

                      <h3 className="product-name">
                        {String(p?.name || "Item")}
                      </h3>
                      <p className="product-description">
                        {String(p?.description || "Teal cyber catalog item.")}
                      </p>
                    </div>

                    <div className="product-footer">
                      <div className="product-price-block">
                        <div className="product-price">
                          {money(Number(p?.price_cents ?? 0))}
                        </div>
                        <div className="product-meta">
                          {p?.sku ? `SKU ${p.sku}` : "SKU N/A"}
                        </div>
                      </div>

                      <button
                        type="button"
                        className="btn btn-primary"
                        disabled={out || !p?.inv_id || !hasCatalogId}
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          addToCart(p);
                        }}
                      >
                        Add
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        <aside className="panel side-panel">
          <div className="card-block">
            <div className="card-block-header">
              <strong>Cart</strong>
              <span className="badge-soft">{money(totalCents)}</span>
            </div>

            {lastOrderMsg ? (
              <div
                style={{
                  marginTop: 10,
                  marginBottom: 10,
                  padding: 12,
                  border: "1px solid rgba(0,255,180,0.35)",
                  borderRadius: 12,
                  background: "rgba(0,255,180,0.08)",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: 10,
                  }}
                >
                  <div style={{ fontWeight: 700 }}>Checkout Complete</div>
                  <button
                    type="button"
                    className="chip chip-compact"
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setLastOrderId("");
                      setLastOrderMsg("");
                    }}
                  >
                    Dismiss
                  </button>
                </div>

                <div style={{ marginTop: 6 }}>{lastOrderMsg}</div>

                {lastOrderId ? (
                  <div style={{ marginTop: 6, opacity: 0.8 }}>
                    Reference: {lastOrderId}
                  </div>
                ) : null}
              </div>
            ) : null}

            {cart.length === 0 ? (
              <p className="empty-state">Cart is empty.</p>
            ) : (
              <>
                <ul className="cart-list">
                  {cart.map((l) => (
                    <li key={l.inv_id} className="cart-line">
                      <div>
                        <div className="cart-line-name">{l.name}</div>
                        <div className="cart-line-meta">
                          {money(l.unit_amount_cents)} · {l.sku || "SKU N/A"}
                        </div>
                      </div>

                      <div className="cart-line-actions">
                        <button
                          type="button"
                          className="chip chip-compact"
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            decLine(l.inv_id);
                          }}
                        >
                          -
                        </button>

                        <span className="cart-line-qty">{l.qty}</span>

                        <button
                          type="button"
                          className="chip chip-compact"
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            incLine(l.inv_id);
                          }}
                        >
                          +
                        </button>

                        <button
                          type="button"
                          className="chip chip-compact"
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            removeLine(l.inv_id);
                          }}
                        >
                          ×
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>

                <div style={{ display: "flex", gap: 10, marginTop: 12 }}>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      clearCart();
                    }}
                    style={{ flex: 1 }}
                  >
                    Clear
                  </button>

                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      void checkout();
                    }}
                    style={{ flex: 1 }}
                    disabled={isCheckingOut}
                  >
                    {isCheckingOut ? "Processing..." : "Checkout"}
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
              <p className="safety-help">Safety ON reduces intense effects.</p>
            </div>

            <div className="fx-row">
              <span className="fx-label">FX</span>
              <div className="fx-buttons">
                <button
                  type="button"
                  className={`chip chip-compact ${
                    fxEnhanced ? "chip-active" : ""
                  }`}
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setFxEnhanced(true);
                  }}
                >
                  Enhanced
                </button>

                <button
                  type="button"
                  className={`chip chip-compact ${
                    !fxEnhanced ? "chip-active" : ""
                  }`}
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setFxEnhanced(false);
                  }}
                >
                  Minimal
                </button>
              </div>
            </div>
          </div>

          <div className="card-block">
            <p className="card-note">
              Product images load from <b>/public/products</b> as{" "}
              <b>/products/SKU.png</b> (then .webp/.jpg/.svg). Raster is
              preferred.
            </p>
          </div>
        </aside>
      </main>

      <footer className="footer">
        <span>Customer View</span>
        <span>Cyber Teal Glass · v2</span>
      </footer>

      <div className="legal-wrap">
        <div className="legal">
          <div className="legal-top">
            <div className="legal-brand">I AM THE ONE™</div>
            <div className="legal-right">
              © 2026 Andrew Wolverton. All Rights Reserved.
            </div>
          </div>
          <div className="legal-mid">
            This software and its source code are proprietary. Unauthorized
            copying, modification, distribution, or use is prohibited.
          </div>
          <ul className="legal-list">
            <li>Trademarks: I AM THE ONE™, Wolf OS™ (where applicable).</li>
            <li>
              Customer UI + inventory merge + checkout flow are protected
              works.
            </li>
            <li>
              Third-party libraries remain under their respective licenses.
            </li>
          </ul>
          <div className="legal-note">
            Built for multi-store commerce operations with live inventory
            validation.
          </div>
        </div>
      </div>
    </div>
  );
}
