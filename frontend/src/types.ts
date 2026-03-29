export type StoreMode = "main" | "dev" | "sandbox";

export type CatalogItem = {
  sku: string;
  name: string;
  category?: string;
  price_cents?: number;
  image_url?: string;
  description?: string;

  // UI-populated
  stock?: number;
  inv_id?: string;
};