import React from "react";

type Props = {
  brand?: string;
  ownerName?: string;
  year?: number;
  trademarkLine?: string;
  copyrightLine?: string;
  additional?: string[];
};

export default function Legal({
  brand = "I AM THE ONE",
  ownerName = "Andrew Wolverton",
  year = new Date().getFullYear(),
  trademarkLine = `I AM THE ONE™ and Wolf OS™ are trademarks of ${ownerName}.`,
  copyrightLine = `Copyright (c) ${year} ${ownerName}. All Rights Reserved.`,
  additional = [
    "Unauthorized reproduction, distribution, or modification is prohibited.",
    "Operator console and inventory controls are restricted to authorized owner/operator use.",
  ],
}: Props) {
  return (
    <section className="legal" aria-label="Legal notice">
      <div className="legal-top">
        <span className="legal-brand">{brand}</span>
        <span className="legal-right">{copyrightLine}</span>
      </div>

      <div className="legal-mid">{trademarkLine}</div>

      {additional?.length ? (
        <ul className="legal-list">
          {additional.map((t, i) => (
            <li key={i}>{t}</li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
