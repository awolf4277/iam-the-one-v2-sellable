import type { Product, StoreMode } from "./types";

const CATEGORIES = ["Displays", "Input", "Audio", "Compute", "Storage", "Network", "Tools"] as const;

function mulberry32(seed: number) {
  return function () {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function seedFromStore(store: StoreMode) {
  return store === "main" ? 777 : store === "dev" ? 1337 : 404;
}

function moneyCents(rand: () => number) {
  // $9.99 - $999.99
  const dollars = Math.floor(rand() * 990) + 10;
  const cents = [0, 9, 49, 99][Math.floor(rand() * 4)];
  return dollars * 100 + cents;
}

export function buildLocalCatalog(store: StoreMode, count = 100): Product[] {
  const rand = mulberry32(seedFromStore(store));
  const out: Product[] = [];

  for (let i = 1; i <= count; i++) {
    const cat = CATEGORIES[Math.floor(rand() * CATEGORIES.length)];
    const sku = `ONE-${store.toUpperCase()}-${String(i).padStart(3, "0")}`;
    const price_cents = moneyCents(rand);

    const stockBase = store === "sandbox" ? 25 : store === "dev" ? 50 : 100;
    const stock = Math.max(0, Math.floor(rand() * stockBase) - Math.floor(rand() * 12));

    out.push({
      id: sku,
      sku,
      name: `${cat} Unit ${String(i).padStart(3, "0")}`,
      description: `Cyber-grade ${cat.toLowerCase()} gear built for speed, reliability, and clean ops.`,
      category: cat,
      price_cents,
      stock,
    });
  }

  return out;
}
