"use client";

import { useState } from "react";
import { CATEGORY_LABEL, money } from "@/lib/format";

export interface PickerSector {
  id: string;
  name: string;
  description: string;
  lotName: string | null;
  remaining: number;
  prices: { id: string; label: string; priceCents: number }[];
}

export function TicketPicker({ slug, sectors, max }: { slug: string; sectors: PickerSector[]; max: number }) {
  const [counts, setCounts] = useState<Record<string, number>>({});
  const all = sectors.flatMap((s) => s.prices);
  const quantity = Object.values(counts).reduce((a, b) => a + b, 0);
  const total = all.reduce((sum, p) => sum + (counts[p.id] ?? 0) * p.priceCents, 0);
  // "A partir de" ignora a meia-entrada, como na página inicial (se só houver meia, usa ela).
  const full = all.filter((p) => p.label !== CATEGORY_LABEL.MEIA);
  const fromCents = Math.min(...(full.length ? full : all).map((p) => p.priceCents));

  return (
    <form action={`/checkout/${slug}`} className="card picker" id="ingressos">
      <h2>Ingressos</h2>
      {sectors.length === 0 && <p className="muted">Vendas ainda não disponíveis.</p>}
      {sectors.map((sector) => {
        const inSector = sector.prices.reduce((sum, p) => sum + (counts[p.id] ?? 0), 0);
        return (
          <div key={sector.id} style={{ marginTop: 18 }}>
            <div className="row between">
              <h3 style={{ margin: 0 }}>{sector.name}</h3>
              {sector.lotName ? (
                <span className="badge brand">{sector.lotName}</span>
              ) : (
                <span className="badge">Indisponível</span>
              )}
            </div>
            {sector.description && <p className="muted small-text pre">{sector.description}</p>}
            {sector.prices.map((price) => {
              const count = counts[price.id] ?? 0;
              const change = (delta: number) => setCounts({ ...counts, [price.id]: count + delta });
              return (
                <div key={price.id} className="ticket-line">
                  <div>
                    <div>{price.label}</div>
                    <strong>{money(price.priceCents)}</strong>
                  </div>
                  <div className="stepper">
                    <button type="button" onClick={() => change(-1)} disabled={count === 0} aria-label={`Remover ${price.label} ${sector.name}`}>
                      −
                    </button>
                    <output>{count}</output>
                    <button
                      type="button"
                      onClick={() => change(1)}
                      disabled={quantity >= max || inSector >= sector.remaining}
                      aria-label={`Adicionar ${price.label} ${sector.name}`}
                    >
                      +
                    </button>
                  </div>
                  {count > 0 && <input type="hidden" name={`q_${price.id}`} value={count} />}
                </div>
              );
            })}
          </div>
        );
      })}
      <div className="total-line big">
        <span>{quantity} ingresso(s)</span>
        <span>{money(total)}</span>
      </div>
      <button className="btn block" disabled={quantity === 0} style={{ opacity: quantity ? 1 : 0.5 }}>
        Comprar
      </button>
      {sectors.some((s) => s.prices.length > 0) && (
        <div className="buy-bar">
          <div>
            <span className="muted small-text">{quantity ? `${quantity} ingresso(s)` : "A partir de"}</span>
            <strong>{money(quantity ? total : fromCents)}</strong>
          </div>
          {quantity ? (
            <button className="btn pill">Comprar</button>
          ) : (
            <a className="btn pill" href="#ingressos">Escolher</a>
          )}
        </div>
      )}
    </form>
  );
}
