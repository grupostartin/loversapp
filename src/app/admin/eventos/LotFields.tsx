import { CATEGORY_LABEL, centsToInput, toLocalInput } from "@/lib/format";

export const PRICE_CATEGORIES = ["UNISSEX", "MASCULINO", "FEMININO", "MEIA"] as const;

export interface LotValues {
  name: string;
  quantity: number;
  startsAt: Date | null;
  endsAt: Date | null;
  prices: { category: string; priceCents: number }[];
}

/** Campos de um lote: nome, quantidade, período de venda e um preço por tipo de ingresso. */
export function LotFields({ lot, prefix = "" }: { lot?: LotValues; prefix?: string }) {
  return (
    <div className="lot-fields">
      <div className="form-grid">
        <label>Nome do lote<input name={`${prefix}name`} required defaultValue={lot?.name} placeholder="1º lote" /></label>
        <label>Quantidade de ingressos<input name={`${prefix}quantity`} type="number" inputMode="numeric" min={1} required defaultValue={lot?.quantity} /></label>
        <label>Vender a partir de<input type="datetime-local" name={`${prefix}startsAt`} defaultValue={toLocalInput(lot?.startsAt)} /></label>
        <label>Vender até<input type="datetime-local" name={`${prefix}endsAt`} defaultValue={toLocalInput(lot?.endsAt)} /></label>
      </div>
      <p className="hint">Datas vazias: começa a vender já e não tem prazo. “Vender até” vale na virada por quantidade ou data.</p>
      <fieldset className="prices">
        <legend>Preços (R$). Deixe vazio o tipo que não for vender.</legend>
        {PRICE_CATEGORIES.map((category) => {
          const price = lot?.prices.find((p) => p.category === category);
          return (
            <label key={category}>
              {CATEGORY_LABEL[category]}
              <input name={`${prefix}price_${category}`} inputMode="decimal" placeholder="não vender" defaultValue={price ? centsToInput(price.priceCents) : ""} />
            </label>
          );
        })}
      </fieldset>
    </div>
  );
}
