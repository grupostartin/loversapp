"use client";

import { useEffect, useState } from "react";
import { More } from "@/components/Fields";
import { AUDIENCE_LABEL, CATEGORY_LABEL, money, parseMoney, PRICE_CATEGORIES } from "@/lib/format";
import { blankLine, type LineDraft, type LotDraft } from "./lot-draft";

/** Um lote: nome, os ingressos (cada um com preço e quantidade), promoções e o período de venda. */
export function LotEditor({
  initial,
  prefix = "",
  onLines,
}: {
  initial: LotDraft;
  prefix?: string;
  onLines?: (lines: LineDraft[]) => void;
}) {
  const [lines, setLines] = useState(initial.lines);
  useEffect(() => {
    onLines?.(lines);
  }, [lines, onLines]);

  const change = (key: number, values: Partial<LineDraft>) =>
    setLines((list) => list.map((line) => (line.key === key ? { ...line, ...values } : line)));
  const nextKey = () => Math.max(-1, ...lines.map((line) => line.key)) + 1;
  const used = new Set(lines.filter((line) => !line.promo).map((line) => line.category));
  const unused = PRICE_CATEGORIES.find((category) => !used.has(category));

  return (
    <div className="form-stack">
      <label>Nome do lote<input name={`${prefix}name`} required maxLength={60} defaultValue={initial.name} /></label>

      <div>
        <span className="field-label">Ingressos</span>
        <div className="lines">
          {lines.map((line) => {
            const field = (name: string) => `${prefix}l${line.key}_${name}`;
            const locked = line.taken > 0;
            const people = line.category === "CASAL" ? 2 : Number(line.people) || 0;
            const cents = parseMoney(line.price);
            const remove = (
              <button
                type="button"
                className="icon-btn"
                disabled={locked || lines.length === 1}
                title={locked ? "Já tem pedidos: não dá para tirar" : "Tirar"}
                aria-label="Tirar este ingresso"
                onClick={() => setLines((list) => list.filter((other) => other.key !== line.key))}
              >
                ×
              </button>
            );
            const price = (
              <label className="line-price">
                {line.promo ? "Preço da promoção" : "Preço"}
                <span className="affix">
                  <i aria-hidden="true">R$</i>
                  <input name={field("price")} required inputMode="decimal" placeholder="0,00" value={line.price} onChange={(e) => change(line.key, { price: e.target.value })} />
                </span>
              </label>
            );
            const quantity = (
              <label className="line-quantity">
                {line.promo ? "Quantas promoções" : "Quantidade"}
                <input name={field("quantity")} required type="number" inputMode="numeric" min={line.id ? line.taken : 1} max={1000000} value={line.quantity} onChange={(e) => change(line.key, { quantity: e.target.value })} />
              </label>
            );
            const sold = locked && <small className="line-note">{line.taken} vendido(s) ou reservado(s)</small>;

            return (
              <div key={line.key} className={`line ${line.promo ? "promo" : ""}`}>
                <input type="hidden" name={`${prefix}line`} value={line.key} />
                <input type="hidden" name={field("id")} value={line.id} />
                {line.promo ? (
                  <>
                    <header><span className="badge brand">Promoção</span>{remove}</header>
                    <input type="hidden" name={field("promo")} value="1" />
                    <label>Nome<input name={field("name")} required maxLength={40} value={line.name} onChange={(e) => change(line.key, { name: e.target.value })} /></label>
                    <label>
                      Ingressos em cada
                      <input name={field("people")} required type="number" inputMode="numeric" min={2} max={10} readOnly={locked || line.category === "CASAL"} value={line.category === "CASAL" ? "2" : line.people} onChange={(e) => change(line.key, { people: e.target.value })} />
                    </label>
                    <div className="full" role="radiogroup" aria-label="Para quem">
                      <span className="field-label">Para quem</span>
                      <div className="seg">
                        {Object.entries(AUDIENCE_LABEL).map(([value, text]) => (
                          <label key={value}>
                            <input type="radio" name={field("category")} value={value} checked={line.category === value} disabled={locked && line.category !== value} onChange={() => change(line.key, { category: value })} />
                            <span>{text}</span>
                          </label>
                        ))}
                      </div>
                    </div>
                    {price}
                    {quantity}
                    <p className="line-note full">
                      Quem compra 1 leva {people} ingressos{cents && people > 1 ? ` (${money(Math.round(cents / people))} cada)` : ""}.
                      {line.category === "CASAL" && " Um masculino e um feminino."}
                    </p>
                  </>
                ) : (
                  <>
                    <label className="line-type">
                      Tipo
                      {locked && <input type="hidden" name={field("category")} value={line.category} />}
                      <select name={locked ? undefined : field("category")} disabled={locked} value={line.category} onChange={(e) => change(line.key, { category: e.target.value })}>
                        {PRICE_CATEGORIES.map((category) => (
                          <option key={category} value={category} disabled={category !== line.category && used.has(category)}>{CATEGORY_LABEL[category]}</option>
                        ))}
                      </select>
                    </label>
                    {price}
                    {quantity}
                    {remove}
                  </>
                )}
                {sold}
              </div>
            );
          })}
        </div>
        <div className="line-add">
          <button type="button" disabled={!unused} onClick={() => unused && setLines([...lines, blankLine(nextKey(), unused)])}>+ Ingresso</button>
          <button type="button" onClick={() => setLines([...lines, { ...blankLine(nextKey(), "UNISSEX"), promo: true, name: "Lote Duplo" }])}>+ Promoção</button>
        </div>
      </div>

      <More title="Período de venda" open={Boolean(initial.startsAt || initial.endsAt)}>
        <div className="form-grid">
          <label>Vender a partir de<input type="datetime-local" name={`${prefix}startsAt`} defaultValue={initial.startsAt} /></label>
          <label>Vender até<input type="datetime-local" name={`${prefix}endsAt`} defaultValue={initial.endsAt} /></label>
        </div>
        <span className="field-hint">Vazio: vende já e sem prazo. “Vender até” vale na virada por quantidade ou data.</span>
      </More>
    </div>
  );
}
