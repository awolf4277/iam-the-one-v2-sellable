// Copyright (c) 2026 Andrew Wolverton. All Rights Reserved.
// src/components/ProductImage.tsx

import React, { useEffect, useMemo, useState } from "react";

export type ProductImageProps = {
  sku?: string | null;
  src?: string | null; // backend-provided path/url (optional)
  alt?: string | null;
  className?: string;

  // Prefer /public/products/SKU.(png/webp/jpg) before trusting src (default true).
  preferLocalRaster?: boolean;

  // Optional: show which URL is being used (debug label on the tile).
  debugUrl?: boolean;
};

function cleanSku(v: any) {
  return String(v ?? "")
    .trim()
    .toUpperCase()
    // normalize “weird dashes” to hyphen-minus
    .replace(/[–—−]/g, "-");
}

function stripQuery(u: string) {
  return (u || "").split("?")[0].split("#")[0];
}

function isSvg(u: string) {
  return stripQuery(u).toLowerCase().endsWith(".svg");
}

/** Join with Vite BASE_URL (supports non-root deploys). */
function baseJoin(path: string) {
  const base = (import.meta as any).env?.BASE_URL || "/";
  const b = base.endsWith("/") ? base.slice(0, -1) : base;
  const p = path.startsWith("/") ? path : `/${path}`;
  return `${b}${p}`;
}

/**
 * Normalize a "src" that could be:
 * - absolute URL (https://...)
 * - absolute path (/products/CT-0001.png)
 * - relative path (products/CT-0001.png)
 */
function normalizeSrc(s?: string | null) {
  const v = String(s ?? "").trim();
  if (!v) return "";
  if (v.startsWith("http://") || v.startsWith("https://")) return v;
  if (v.startsWith("/")) return baseJoin(v);
  return baseJoin(`/${v}`);
}

export default function ProductImage({
  sku,
  src,
  alt,
  className,
  preferLocalRaster = true,
  debugUrl = false,
}: ProductImageProps) {
  const [idx, setIdx] = useState(0);
  const [status, setStatus] = useState<"loading" | "ok" | "fail">("loading");

  const candidates = useMemo(() => {
    const list: string[] = [];

    const k = cleanSku(sku);
    const enc = k ? encodeURIComponent(k) : "";

    // Local rasters first
    if (enc) {
      list.push(baseJoin(`/products/${enc}.png`));
      list.push(baseJoin(`/products/${enc}.webp`));
      list.push(baseJoin(`/products/${enc}.jpg`));
      list.push(baseJoin(`/products/${enc}.jpeg`));
    }

    // Backend src next (but SKIP SVGs because they can be “blank placeholders” that still load)
    const srcNorm = normalizeSrc(src);
    if (srcNorm && !isSvg(srcNorm)) {
      if (preferLocalRaster) list.push(srcNorm);
      else list.unshift(srcNorm); // legacy mode: backend first
    }

    // NOTE: we intentionally do NOT try SKU.svg here.
    // SVGs can "load" while rendering blank, preventing fallthrough to PNG.

    // Always last resort
    list.push(baseJoin(`/products/_fallback.svg`));

    // De-dupe in order
    return Array.from(new Set(list.filter(Boolean)));
  }, [sku, src, preferLocalRaster]);

  // Reset whenever the candidate list changes
  useEffect(() => {
    setIdx(0);
    setStatus("loading");
  }, [candidates.join("|")]);

  const safeIdx = Math.min(idx, Math.max(0, candidates.length - 1));
  const url = candidates[safeIdx] || baseJoin(`/products/_fallback.svg`);

  return (
    <div className={`product-image ${className || ""}`.trim()}>
      <img
        key={url} // force reload when URL changes
        src={url}
        alt={String(alt ?? sku ?? "Product")}
        loading="lazy"
        decoding="async"
        draggable={false}
        onLoad={() => setStatus("ok")}
        onError={() => {
          setStatus("fail");
          setIdx((n) => Math.min(n + 1, candidates.length - 1));
        }}
      />
      <div className="product-image-glow" />

      {debugUrl ? (
        <div
          style={{
            position: "absolute",
            bottom: 6,
            left: 8,
            fontSize: 10,
            opacity: 0.85,
            background: "rgba(0,0,0,0.55)",
            padding: "2px 6px",
            borderRadius: 8,
            maxWidth: "92%",
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
            zIndex: 5,
          }}
          title={`${status.toUpperCase()} · ${url}`}
        >
          {status.toUpperCase()} · {url}
        </div>
      ) : null}
    </div>
  );
}
