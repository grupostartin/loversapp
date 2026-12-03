"use client";

import { useState } from "react";
import { money } from "@/lib/format";

export interface PickerLine {
  id: string;
  label: string;
  detail: string;
  priceCents: number;
  people: number; // ingressos que cada unidade entrega
  free: number;
  promo: boolean;
  half: boolean;
}

export interface PickerSector {
  id: string;
  name: string;
  description: string;
  lotName: string | null;
  lines: PickerLine[];
}

export function TicketPicker({ slug, sectors, max }: { slug: string; sectors: PickerSector[]; max: number }) {
  const [counts, setCounts] = useState<Record<string, number>>({});
  const all = sectors.flatMap((s) => s.lines);
  const sum = (value: (line: PickerLine) => number) => all.reduce((total, line) => total + (counts[line.id] ?? 0) * value(line), 0);
  const quantity = sum((line) => line.people);
  const total = sum((line) => line.priceCents);
  // "A partir de" ignora meia-entrada e promoção, como na página inicial (se só houver elas, usa elas).
  const full = all.filter((line) => !line.half && !line.promo);
  const fromCents = Math.min(...(full.length ? full : all).map((line) => line.priceCents));

  return (
    <form action={`/checkout/${slug}`} className="card picker" id="ingressos">
      <h2>Ingressos</h2>
      {sectors.length === 0 && <p className="muted">Vendas ainda não disponíveis.</p>}
      {sectors.map((sector) => (
        <div key={sector.id} className="picker-sector">
          <div className="row between">
            <h3>{sector.name}</h3>
            {sector.lines.length === 0 ? (
              <span className="badge">Indisponível</span>
            ) : (
              sector.lotName && <span className="badge brand">{sector.lotName}</span>
            )}
          </div>
          {sector.description && <p className="muted small-text pre">{sector.description}</p>}
          {sector.lines.map((line) => {
            const count = counts[line.id] ?? 0;
            const change = (delta: number) => setCounts({ ...counts, [line.id]: count + delta });
            return (
              <div key={line.id} className={`ticket-line ${line.promo ? "promo" : ""}`}>
                <div>
                  <div>{line.label}</div>
                  {line.detail && <small>{line.detail}</small>}
                  <strong>{money(line.priceCents)}</strong>
                </div>
                <div className="stepper">
                  <button type="button" onClick={() => change(-1)} disabled={count === 0} aria-label={`Remover ${line.label} ${sector.name}`}>
                    −
                  </button>
                  <output>{count}</output>
                  <button
                    type="button"
                    onClick={() => change(1)}
                    disabled={quantity + line.people > max || count >= line.free}
                    aria-label={`Adicionar ${line.label} ${sector.name}`}
                  >
                    +
                  </button>
                </div>
                {count > 0 && <input type="hidden" name={`q_${line.id}`} value={count} />}
              </div>
            );
          })}
        </div>
      ))}
      <div className="total-line big">
        <span>{quantity} ingresso(s)</span>
        <span>{money(total)}</span>
      </div>
      <button className="btn block" disabled={quantity === 0}>
        Comprar
      </button>
      {all.length > 0 && (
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
