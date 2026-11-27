import { ActionForm } from "@/components/ActionForm";
import type { Lot, LotPrice, Sector } from "@/generated/prisma/client";
import { CATEGORY_LABEL, centsToInput, LOT_MODE_LABEL, money, toLocalInput } from "@/lib/format";
import { lotStatus, type LotStatus } from "@/lib/rules";
import { deleteSector, lotCommand, saveLot, saveSector } from "../actions";

type FullLot = Lot & { prices: LotPrice[] };
type FullSector = Sector & { lots: FullLot[] };

const STATUS: Record<LotStatus, [string, string]> = {
  ACTIVE: ["À venda", "ok"],
  WAITING: ["Na fila", ""],
  SOLD_OUT: ["Esgotado", "brand"],
  EXPIRED: ["Prazo encerrado", "warn"],
  CLOSED: ["Encerrado", "brand"],
};

function SectorFields({ sector }: { sector?: Sector }) {
  return (
    <div className="form-grid">
      <label>Nome do setor<input name="name" required defaultValue={sector?.name} placeholder="Pista, VIP, Camarote..." /></label>
      <label>
        Virada de lote
        <select name="lotMode" defaultValue={sector?.lotMode ?? "QUANTITY_OR_DATE"}>
          {Object.entries(LOT_MODE_LABEL).map(([value, label]) => (
            <option key={value} value={value}>{label}</option>
          ))}
        </select>
      </label>
      <label className="full">
        Descrição / o que está incluso
        <textarea name="description" rows={2} defaultValue={sector?.description} />
      </label>
    </div>
  );
}

function LotFields({ lot }: { lot?: FullLot }) {
  return (
    <div className="form-grid">
      <label>Nome do lote<input name="name" required defaultValue={lot?.name} placeholder="1º lote" /></label>
      <label>Quantidade<input name="quantity" type="number" min={1} required defaultValue={lot?.quantity} /></label>
      <label>Vender até (opcional)<input type="datetime-local" name="endsAt" defaultValue={toLocalInput(lot?.endsAt)} /></label>
      {(["UNISSEX", "MASCULINO", "FEMININO", "MEIA"] as const).map((category) => {
        const price = lot?.prices.find((p) => p.category === category);
        return (
          <label key={category}>
            {CATEGORY_LABEL[category]} (R$)
            <input name={`price_${category}`} inputMode="decimal" defaultValue={price ? centsToInput(price.priceCents) : ""} placeholder="não vender" />
          </label>
        );
      })}
    </div>
  );
}

export function LotsTab({ eventId, sectors }: { eventId: string; sectors: FullSector[] }) {
  return (
    <>
      {sectors.map((sector) => (
        <section className="card" key={sector.id}>
          <div className="row between">
            <h2 style={{ margin: 0 }}>{sector.name}</h2>
            <span className="badge">{LOT_MODE_LABEL[sector.lotMode]}</span>
          </div>
          <details style={{ marginTop: 12 }}>
            <summary>Editar setor</summary>
            <ActionForm action={saveSector.bind(null, eventId, sector.id)}>
              <SectorFields sector={sector} />
              <button className="btn small" style={{ marginTop: 10 }}>Salvar setor</button>
            </ActionForm>
            <ActionForm action={deleteSector.bind(null, eventId, sector.id)} confirm={`Excluir o setor ${sector.name}?`}>
              <button className="btn secondary small" style={{ marginTop: 10 }}>Excluir setor</button>
            </ActionForm>
          </details>

          {sector.lots.map((lot) => {
            const status = lotStatus(lot, sector.lots, sector.lotMode);
            const [label, tone] = STATUS[status];
            return (
              <div key={lot.id} className={`lot ${status === "ACTIVE" ? "active" : ""}`}>
                <div className="row between">
                  <strong>{lot.name}</strong>
                  <span className={`badge ${tone}`}>{label}</span>
                </div>
                <p className="muted small-text">
                  Vendidos {lot.sold} de {lot.quantity} ·{" "}
                  {lot.prices.map((p) => `${CATEGORY_LABEL[p.category]}: ${money(p.priceCents)}`).join(" · ")}
                </p>
                <ActionForm action={lotCommand.bind(null, lot.id)}>
                  <div className="row">
                    {sector.lotMode === "MANUAL" && status !== "ACTIVE" && (
                      <button className="btn small" name="command" value="open">Abrir para venda</button>
                    )}
                    {lot.closed ? (
                      <button className="btn secondary small" name="command" value="reopen">Reabrir</button>
                    ) : (
                      <button className="btn secondary small" name="command" value="close">
                        {status === "ACTIVE" ? "Encerrar e virar lote" : "Encerrar"}
                      </button>
                    )}
                    {lot.sold === 0 && (
                      <button className="btn secondary small" name="command" value="delete">Excluir</button>
                    )}
                  </div>
                </ActionForm>
                <details style={{ marginTop: 10 }}>
                  <summary>Editar lote</summary>
                  <ActionForm action={saveLot.bind(null, sector.id, lot.id)}>
                    <LotFields lot={lot} />
                    <button className="btn small" style={{ marginTop: 10 }}>Salvar lote</button>
                  </ActionForm>
                </details>
              </div>
            );
          })}

          <details className="lot" open={sector.lots.length === 0}>
            <summary>Adicionar lote</summary>
            <ActionForm action={saveLot.bind(null, sector.id, null)} resetOnSuccess>
              <LotFields />
              <button className="btn small" style={{ marginTop: 10 }}>Adicionar lote</button>
            </ActionForm>
          </details>
        </section>
      ))}
      <section className="card">
        <h2>Novo setor</h2>
        <ActionForm action={saveSector.bind(null, eventId, null)} resetOnSuccess>
          <SectorFields />
          <button className="btn" style={{ marginTop: 12 }}>Criar setor</button>
        </ActionForm>
      </section>
    </>
  );
}
