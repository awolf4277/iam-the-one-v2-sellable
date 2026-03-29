// src/hooks/useCatalogInventory.ts
import { useEffect, useMemo, useState } from "react";
import type { CatalogItem, StoreMode } from "../types";

type InventoryRow = {
  sku?: string | null;
  stock?: number | null;
};

type UiProduct = {
  id?: string;
  sku: string;
  name: string;
  stock: number;
  price_cents: number;
  image_url?: string | null;
  category?: string | null;
  description?: string | null;
  raw: CatalogItem;
};

function normalizeSku(value: unknown) {
  return String(value ?? "").trim();
}

function toNumber(value: unknown, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function buildInventoryMap(rows: InventoryRow[]) {
  const map: Record<string, number> = {};

  for (const r of rows) {
    const sku = normalizeSku(r?.sku);
    if (!sku) continue;
    map[sku] = Math.max(0, toNumber(r?.stock, 0));
  }

  return map;
}

async function fetchJSON<T>(url: string): Promise<T> {
  const res = await fetch(url, {
    method: "GET",
    headers: { Accept: "application/json" },
    cache: "no-store",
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

  return data as T;
}

export function useCatalogInventory(store: StoreMode = "main") {
  const [catalog, setCatalog] = useState<CatalogItem[] | null>(null);
  const [inventoryRows, setInventoryRows] = useState<InventoryRow[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  async function reload() {
    setLoading(true);
    setError("");

    try {
      const [catalogRes, inventoryRes] = await Promise.all([
        fetchJSON<any>(`/api/catalog?store=${encodeURIComponent(String(store))}`),
        fetchJSON<any>(`/api/inventory?store=${encodeURIComponent(String(store))}`),
      ]);

      const nextCatalog: CatalogItem[] = Array.isArray(catalogRes?.catalog)
        ? catalogRes.catalog
        : Array.isArray(catalogRes)
          ? catalogRes
          : [];

      const nextInventory: InventoryRow[] = Array.isArray(inventoryRes?.inventory)
        ? inventoryRes.inventory
        : Array.isArray(inventoryRes?.rows)
          ? inventoryRes.rows
          : Array.isArray(inventoryRes)
            ? inventoryRes
            : [];

      setCatalog(nextCatalog);
      setInventoryRows(nextInventory);
    } catch (e: any) {
      setError(e?.message || String(e));
      setCatalog([]);
      setInventoryRows([]);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store]);

  const products: UiProduct[] = useMemo(() => {
    const c = catalog || [];
    const inv = buildInventoryMap(inventoryRows || []);

    return c
      .map((item) => {
        const sku = normalizeSku((item as any)?.sku);
        const fallbackStock =
          typeof (item as any)?.stock === "number" ? (item as any).stock : 0;

        return {
          id: (item as any)?.id ? String((item as any).id) : undefined,
          sku,
          name: String((item as any)?.name || sku || "Item"),
          stock: sku ? (inv[sku] ?? fallbackStock) : fallbackStock,
          price_cents: toNumber((item as any)?.price_cents ?? (item as any)?.price, 0),
          image_url: (item as any)?.image_url ?? null,
          category: (item as any)?.category ?? null,
          description: (item as any)?.description ?? null,
          raw: item,
        };
      })
      .filter((item) => !!item.sku)
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [catalog, inventoryRows]);

  return {
    loading,
    error,
    products,
    reload,
    raw: { catalog, inventoryRows },
  };
}