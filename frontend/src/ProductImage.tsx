// Copyright (c) 2026 Andrew Wolverton. All Rights Reserved.
// src/components/ProductImage.tsx

import React, { useEffect, useMemo, useState } from "react";

type Props = {
  sku?: string | null;
  src?: string | null;
  alt?: string | null;
  className?: string;
};

const EXTS = ["webp", "png", "jpg", "jpeg"];

function cleanSku(value?: string | null) {
  return String(value ?? "")
    .trim()
    .toUpperCase()
    .replace(/\s+/g, "-");
}

function cleanSrc(value?: string | null) {
  const s = String(value ?? "").trim();
  if (!s) return "";
  if (/^https?:\/\//i.test(s)) return s;
  return s.startsWith("/") ? s : `/${s}`;
}

export default function ProductImage({
  sku,
  src,
  alt,
  className = "",
}: Props) {
  const normalizedSku = useMemo(() => cleanSku(sku), [sku]);
  const normalizedSrc = useMemo(() => cleanSrc(src), [src]);

  const candidates = useMemo(() => {
    const local = normalizedSku
      ? EXTS.map((ext) => `/products/${normalizedSku}.${ext}`)
      : [];
    const remote = normalizedSrc ? [normalizedSrc] : [];
    return [...local, ...remote, "/products/placeholder.png"];
  }, [normalizedSku, normalizedSrc]);

  const [index, setIndex] = useState(0);

  useEffect(() => {
    setIndex(0);
  }, [normalizedSku, normalizedSrc]);

  const currentSrc =
    candidates[Math.min(index, candidates.length - 1)] ||
    "/products/placeholder.png";

  return (
    <img
      src={currentSrc}
      alt={alt || normalizedSku || "Product"}
      className={className}
      loading="lazy"
      onError={() => {
        setIndex((prev) => (prev < candidates.length - 1 ? prev + 1 : prev));
      }}
    />
  );
}

