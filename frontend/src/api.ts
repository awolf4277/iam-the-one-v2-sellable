import type { StoreMode } from "./types";

type HttpMethod = "GET" | "POST";

export class ApiError extends Error {
  status: number;
  url: string;
  bodyPreview: string;
  responseData: unknown;

  constructor(
    status: number,
    url: string,
    bodyPreview: string,
    responseData: unknown
  ) {
    super(`API ${status} for ${url}${bodyPreview ? ` — ${bodyPreview}` : ""}`);
    this.status = status;
    this.url = url;
    this.bodyPreview = bodyPreview;
    this.responseData = responseData;
  }
}

const API_ORIGIN = import.meta.env.DEV
  ? ""
  : (import.meta.env.VITE_API_ORIGIN || "");

function buildUrl(path: string, params?: Record<string, string | undefined>) {
  const u = new URL(`${API_ORIGIN}${path}`, window.location.origin);

  if (params) {
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null && String(v).length) {
        u.searchParams.set(k, String(v));
      }
    }
  }

  return u.toString();
}

async function requestJson<T>(
  method: HttpMethod,
  path: string,
  opts?: { params?: Record<string, string | undefined>; body?: any }
): Promise<T> {
  const url = buildUrl(path, opts?.params);

  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 15000);

  const init: RequestInit = {
    method,
    headers: { Accept: "application/json" },
    signal: controller.signal,
  };

  if (opts?.body !== undefined) {
    (init.headers as Record<string, string>)["Content-Type"] =
      "application/json";
    init.body = JSON.stringify(opts.body);
  }

  try {
    const res = await fetch(url, init);
    const text = await res.text();

    let data: unknown = null;
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        data = text;
      }
    }

    if (!res.ok) {
      const preview = typeof text === "string" ? text.slice(0, 240) : "";
      throw new ApiError(res.status, url, preview, data);
    }

    return data as T;
  } catch (err: any) {
    if (err?.name === "AbortError") {
      throw new Error(`Request timed out for ${url}`);
    }
    throw err;
  } finally {
    window.clearTimeout(timeoutId);
  }
}

function toPositiveInt(value: unknown, fallback = 0): number {
  try {
    const n = Number(value);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(0, Math.trunc(n));
  } catch {
    return fallback;
  }
}

function toPriceCents(item: Record<string, any>): number {
  if (item.unit_amount_cents != null) {
    return toPositiveInt(item.unit_amount_cents, 0);
  }
  if (item.price_cents != null) {
    return toPositiveInt(item.price_cents, 0);
  }
  if (item.price != null) {
    const n = Number(item.price);
    return Number.isFinite(n) ? Math.max(0, Math.round(n * 100)) : 0;
  }
  if (item.unit_amount != null) {
    const n = Number(item.unit_amount);
    return Number.isFinite(n) ? Math.max(0, Math.round(n * 100)) : 0;
  }
  return 0;
}

function normalizeCheckoutItems(items: any[]): any[] {
  if (!Array.isArray(items)) return [];

  return items
    .map((item) => {
      const qty = Math.max(
        1,
        toPositiveInt(item?.qty ?? item?.quantity ?? 1, 1)
      );

      const unit_amount_cents = toPriceCents(item || {});

      const normalized: Record<string, any> = {
        name: String(
          item?.name ||
            item?.title ||
            item?.sku ||
            item?.product_id ||
            item?.id ||
            "Item"
        ),
        quantity: qty,
        qty,
        unit_amount_cents,
      };

      if (item?.id != null && String(item.id).trim()) {
        normalized.id = String(item.id).trim();
      }

      if (item?.product_id != null && String(item.product_id).trim()) {
        normalized.product_id = String(item.product_id).trim();
      }

      if (item?.inv_id != null && String(item.inv_id).trim()) {
        normalized.inv_id = String(item.inv_id).trim();
      }

      if (item?.inventory_id != null && String(item.inventory_id).trim()) {
        normalized.inventory_id = String(item.inventory_id).trim();
      }

      if (item?.sku != null && String(item.sku).trim()) {
        normalized.sku = String(item.sku).trim();
      }

      return normalized;
    })
    .filter((item) => item.quantity > 0);
}

export function getHealth() {
  return requestJson<any>("GET", "/api/health");
}

export function getInventory(store: StoreMode) {
  return requestJson<any>("GET", "/api/inventory", { params: { store } });
}

export function getCatalog(store: StoreMode) {
  return requestJson<any>("GET", "/api/catalog", { params: { store } });
}

export function postCheckout(
  store: StoreMode,
  payload: {
    items: any[];
    email?: string;
    notes?: string;
    customer?: { name?: string; email?: string };
    [key: string]: any;
  }
) {
  const items = normalizeCheckoutItems(payload?.items || []);

  return requestJson<any>("POST", "/api/checkout", {
    body: {
      ...payload,
      store,
      items,
    },
  });
}