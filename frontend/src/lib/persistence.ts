// src/lib/persistence.ts
export type StoreMode = "main" | "dev" | "sandbox";

export type CartItem = {
  id: string;
  name: string;
  price: number; // dollars
  quantity: number;
};

export type SKU = {
  id: string;
  name: string;
  price: number; // dollars
  stock: number;
};

export type Order = {
  id: string;
  store: StoreMode;
  createdAt: string;
  status: "created" | "submitted" | "paid" | "fulfilled";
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
    method: "cash" | "card_on_delivery" | "invoice" | "cashapp" | "venmo" | "other";
    reference?: string;
  };
  notes?: string;
  items: CartItem[];
  totals: {
    subtotal: number;
    tax: number;
    shipping: number;
    grandTotal: number;
  };
};

const key = (k: string, store: StoreMode) => `${k}:${store}`;

export function money(n: number) {
  return Math.round(n * 100) / 100;
}

export function calcTotals(subtotal: number, taxRate = 0, shipping = 0) {
  const tax = money(subtotal * taxRate);
  const grandTotal = money(subtotal + tax + shipping);
  return { subtotal: money(subtotal), tax, shipping: money(shipping), grandTotal };
}

export function makeOrderId() {
  return `ord_${Date.now()}_${Math.random().toString(16).slice(2)}`;
}

// Orders
export function loadOrders(store: StoreMode): Order[] {
  const raw = localStorage.getItem(key("orders", store));
  if (!raw) return [];
  try { return JSON.parse(raw) as Order[]; } catch { return []; }
}

export function saveOrders(store: StoreMode, orders: Order[]) {
  localStorage.setItem(key("orders", store), JSON.stringify(orders));
}

export function addOrder(store: StoreMode, order: Order) {
  const orders = loadOrders(store);
  const next = [order, ...orders];
  saveOrders(store, next);
  return next;
}

// Inventory
export function loadInventory(store: StoreMode, fallback: SKU[]): SKU[] {
  const raw = localStorage.getItem(key("inventory", store));
  if (!raw) return fallback;
  try { return JSON.parse(raw) as SKU[]; } catch { return fallback; }
}

export function saveInventory(store: StoreMode, inv: SKU[]) {
  localStorage.setItem(key("inventory", store), JSON.stringify(inv));
}

export function deductInventory(
  store: StoreMode,
  inv: SKU[],
  cart: { id: string; quantity: number }[]
) {
  const map = new Map(inv.map(s => [s.id, { ...s }]));
  for (const line of cart) {
    const sku = map.get(line.id);
    if (!sku) continue;
    sku.stock = Math.max(0, sku.stock - line.quantity);
    map.set(line.id, sku);
  }
  const next = Array.from(map.values());
  saveInventory(store, next);
  return next;
}

