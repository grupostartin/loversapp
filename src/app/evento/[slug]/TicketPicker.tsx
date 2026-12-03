"use client";

import Link from "next/link";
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

export interface PickerProduct {
  id: string;
  name: string;
  priceCents: number;
  imageId: string | null;
  free: number;
}

export function TicketPicker({
  slug,
  sectors,
  max,
  products,
  maxPerProduct,
  canBuyAlone,
  loggedIn,
}: {
  slug: string;
  sectors: PickerSector[];
  max: number;
  products: PickerProduct[];
  maxPerProduct: number;
  canBuyAlone: boolean; // já tem ingresso deste evento: pode comprar só produto
  loggedIn: boolean;
}) {
  const [counts, setCounts] = useState<Record<string, number>>({});
  const all = sectors.flatMap((s) => s.lines);
  const sum = (value: (line: PickerLine) => number) => all.reduce((total, line) => total + (counts[line.id] ?? 0) * value(line), 0);
  const quantity = sum((line) => line.people);
  const items = products.reduce((total, product) => total + (counts[product.id] ?? 0), 0);
  const total = sum((line) => line.priceCents) + products.reduce((t, p) => t + (counts[p.id] ?? 0) * p.priceCents, 0);
  const ready = quantity > 0 || (items > 0 && canBuyAlone);
  const chosen = [quantity > 0 && `${quantity} ingresso(s)`, items > 0 && `${items} produto(s)`].filter(Boolean).join(" · ");
  // "A partir de" ignora meia-entrada e promoção, como na página inicial (se só houver elas, usa elas).
  const full = all.filter((line) => !line.half && !line.promo);
  const priced = full.length ? full : all.length ? all : products;
  const fromCents = priced.length ? Math.min(...priced.map((line) => line.priceCents)) : 0;
  const change = (id: string, delta: number) => setCounts((now) => ({ ...now, [id]: (now[id] ?? 0) + delta }));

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
            return (
              <div key={line.id} className={`ticket-line ${line.promo ? "promo" : ""}`}>
                <div>
                  <div>{line.label}</div>
                  {line.detail && <small>{line.detail}</small>}
                  <strong>{money(line.priceCents)}</strong>
                </div>
                <div className="stepper">
                  <button type="button" onClick={() => change(line.id, -1)} disabled={count === 0} aria-label={`Remover ${line.label} ${sector.name}`}>
                    −
                  </button>
                  <output>{count}</output>
                  <button
                    type="button"
                    onClick={() => change(line.id, 1)}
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
      {products.length > 0 && (
        <div className="picker-sector" id="produtos">
          <h3>Produtos</h3>
          <p className="muted small-text">Retirada na portaria, mostrando o QR Code do ingresso.</p>
          {products.map((product) => {
            const count = counts[product.id] ?? 0;
            return (
              <div key={product.id} className="ticket-line">
                {product.imageId && <img className="product-thumb" src={`/api/img/${product.imageId}`} alt="" />}
                <div className="grow">
                  <div>{product.name}</div>
                  <strong>{money(product.priceCents)}</strong>
                </div>
                {product.free === 0 ? (
                  <span className="badge">Esgotado</span>
                ) : (
                  <div className="stepper">
                    <button type="button" onClick={() => change(product.id, -1)} disabled={count === 0} aria-label={`Remover ${product.name}`}>
                      −
                    </button>
                    <output>{count}</output>
                    <button
                      type="button"
                      onClick={() => change(product.id, 1)}
                      disabled={count >= Math.min(product.free, maxPerProduct)}
                      aria-label={`Adicionar ${product.name}`}
                    >
                      +
                    </button>
                  </div>
                )}
                {count > 0 && <input type="hidden" name={`r_${product.id}`} value={count} />}
              </div>
            );
          })}
        </div>
      )}
      <div className="total-line big">
        <span>{chosen || "Nada escolhido"}</span>
        <span>{money(total)}</span>
      </div>
      {items > 0 && !ready && (
        <p className="alert warn">
          Os produtos são vendidos junto com o ingresso. Escolha um ingresso
          {loggedIn ? "." : (
            <> ou, se já tem um deste evento, <Link href={`/entrar?next=${encodeURIComponent(`/evento/${slug}`)}`}><u>entre na sua conta</u></Link>.</>
          )}
        </p>
      )}
      <button className="btn block" disabled={!ready}>
        Comprar
      </button>
      {(all.length > 0 || (canBuyAlone && products.length > 0)) && (
        <div className="buy-bar">
          <div>
            <span className="muted small-text">{chosen || "A partir de"}</span>
            <strong>{money(chosen ? total : fromCents)}</strong>
          </div>
          {ready ? (
            <button className="btn pill">Comprar</button>
          ) : (
            <a className="btn pill" href="#ingressos">Escolher</a>
          )}
        </div>
      )}
    </form>
  );
}
