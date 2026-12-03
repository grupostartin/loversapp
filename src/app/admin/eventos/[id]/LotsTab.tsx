import { ActionForm } from "@/components/ActionForm";
import { Modal } from "@/components/Modal";
import type { Lot, LotPrice, Sector } from "@/generated/prisma/client";
import { CATEGORY_LABEL, dateTime, LOT_MODE_LABEL, money } from "@/lib/format";
import { lotStatus, type LotStatus } from "@/lib/rules";
import { deleteSector, lotCommand, saveLot, saveSector } from "../actions";
import { LotFields } from "../LotFields";

type FullLot = Lot & { prices: LotPrice[] };
type FullSector = Sector & { lots: FullLot[] };

const STATUS: Record<LotStatus, [string, string]> = {
  ACTIVE: ["À venda", "ok"],
  WAITING: ["Na fila", ""],
  SCHEDULED: ["Programado", "warn"],
  SOLD_OUT: ["Esgotado", "brand"],
  HELD: ["Tudo reservado", "warn"],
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

const period = (lot: FullLot) =>
  [lot.startsAt && `de ${dateTime(lot.startsAt)}`, lot.endsAt && `até ${dateTime(lot.endsAt)}`].filter(Boolean).join(" ") ||
  "sem datas definidas";

export function LotsTab({ eventId, sectors }: { eventId: string; sectors: FullSector[] }) {
  return (
    <>
      <div className="toolbar">
        <p className="muted">{sectors.length === 0 ? "Crie o primeiro setor para vender ingressos." : "Setores, lotes e preços do evento."}</p>
        <Modal label="+ Novo setor" title="Novo setor">
          <ActionForm action={saveSector.bind(null, eventId, null)} resetOnSuccess>
            <SectorFields />
            <button className="btn block" style={{ marginTop: 14 }}>Criar setor</button>
          </ActionForm>
        </Modal>
      </div>
      {sectors.map((sector) => (
        <section className="card" key={sector.id}>
          <div className="sector-head">
            <div>
              <h2>{sector.name}</h2>
              <span className="badge">{LOT_MODE_LABEL[sector.lotMode]}</span>
            </div>
            <div className="row">
              <Modal label="Editar setor" title={`Editar ${sector.name}`} className="btn secondary small">
                <ActionForm action={saveSector.bind(null, eventId, sector.id)}>
                  <SectorFields sector={sector} />
                  <button className="btn block" style={{ marginTop: 14 }}>Salvar setor</button>
                </ActionForm>
                <ActionForm action={deleteSector.bind(null, eventId, sector.id)} confirm={`Excluir o setor ${sector.name}?`}>
                  <button className="btn secondary block" style={{ marginTop: 10 }}>Excluir setor</button>
                </ActionForm>
              </Modal>
              <Modal label="+ Lote" title={`Novo lote em ${sector.name}`} className="btn small">
                <ActionForm action={saveLot.bind(null, sector.id, null)} resetOnSuccess>
                  <LotFields />
                  <button className="btn block" style={{ marginTop: 14 }}>Adicionar lote</button>
                </ActionForm>
              </Modal>
            </div>
          </div>

          {sector.lots.length === 0 && <p className="muted">Nenhum lote neste setor.</p>}
          <div className="lot-list">
            {sector.lots.map((lot) => {
              const status = lotStatus(lot, sector.lots, sector.lotMode);
              const [label, tone] = STATUS[status];
              return (
                <div key={lot.id} className={`lot ${status === "ACTIVE" ? "active" : ""}`}>
                  <div className="row between">
                    <strong>{lot.name}</strong>
                    <span className={`badge ${tone}`}>{label}</span>
                  </div>
                  <div className="meter" role="img" aria-label={`${lot.sold} de ${lot.quantity} vendidos`}>
                    <i style={{ width: `${Math.min(100, (lot.sold / lot.quantity) * 100)}%` }} />
                  </div>
                  <p className="muted small-text">
                    {lot.sold} de {lot.quantity} vendidos{lot.reserved > 0 && ` · ${lot.reserved} reservado${lot.reserved > 1 ? "s" : ""}`} · {period(lot)}
                  </p>
                  <ul className="price-chips">
                    {lot.prices.map((p) => (
                      <li key={p.id}>{CATEGORY_LABEL[p.category]} <b>{money(p.priceCents)}</b></li>
                    ))}
                  </ul>
                  <div className="row">
                    <Modal label="Editar lote" title={`Editar ${lot.name}`} className="btn secondary small">
                      <ActionForm action={saveLot.bind(null, sector.id, lot.id)}>
                        <LotFields lot={lot} />
                        <button className="btn block" style={{ marginTop: 14 }}>Salvar lote</button>
                      </ActionForm>
                    </Modal>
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
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      ))}
    </>
  );
}
