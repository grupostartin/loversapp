import { ActionForm } from "@/components/ActionForm";
import { Modal } from "@/components/Modal";
import type { Lot, LotPrice, Sector } from "@/generated/prisma/client";
import { centsToInput, dateTime, lineDetail, lineLabel, LOT_MODE_LABEL, money, toLocalInput } from "@/lib/format";
import { lineStatus, lotStatus, ticketTotals, type LineStatus, type LotStatus } from "@/lib/rules";
import { deleteSector, lotCommand, saveLot, saveSector } from "../actions";
import { emptyLot, type LotDraft } from "../lot-draft";
import { LotEditor } from "../LotEditor";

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

const LINE_STATUS: Record<LineStatus, [string, string]> = {
  ACTIVE: ["À venda", "ok"],
  WAITING: ["Aguardando", ""],
  SOLD_OUT: ["Esgotado", "brand"],
  HELD: ["Reservado", "warn"],
};

function SectorFields({ sector }: { sector?: Sector }) {
  return (
    <div className="form-stack">
      <label>Nome do setor<input name="name" required maxLength={60} defaultValue={sector?.name} placeholder="Pista, VIP, Camarote..." /></label>
      <label>
        Virada de lote
        <select name="lotMode" defaultValue={sector?.lotMode ?? "QUANTITY_OR_DATE"}>
          {Object.entries(LOT_MODE_LABEL).map(([value, label]) => (
            <option key={value} value={value}>{label}</option>
          ))}
        </select>
        <span className="field-hint">Cada ingresso vira sozinho quando acaba.</span>
      </label>
      <label>
        O que está incluso <small>opcional</small>
        <textarea name="description" rows={3} defaultValue={sector?.description} />
      </label>
    </div>
  );
}

const draft = (lot: FullLot): LotDraft => ({
  name: lot.name,
  startsAt: toLocalInput(lot.startsAt),
  endsAt: toLocalInput(lot.endsAt),
  lines: lot.prices.map((line, key) => ({
    key,
    id: line.id,
    promo: Boolean(line.name),
    category: line.couple ? "CASAL" : line.category,
    name: line.name,
    people: String(line.name ? line.people : 2),
    price: centsToInput(line.priceCents),
    quantity: String(line.quantity),
    taken: line.sold + line.reserved,
  })),
});

/** Muda quando o que foi salvo muda: o editor recomeça com os valores novos. */
const version = (lot: FullLot) =>
  [lot.name, lot.startsAt?.getTime(), lot.endsAt?.getTime(), ...lot.prices.map((p) => `${p.id}:${p.name}:${p.priceCents}:${p.quantity}`)].join("|");

const period = (lot: FullLot) =>
  [lot.startsAt && `de ${dateTime(lot.startsAt)}`, lot.endsAt && `até ${dateTime(lot.endsAt)}`].filter(Boolean).join(" ");

export function LotsTab({ eventId, sectors }: { eventId: string; sectors: FullSector[] }) {
  return (
    <>
      <div className="toolbar">
        <p className="muted">{sectors.length === 0 ? "Crie o primeiro setor para vender ingressos." : "Setores, lotes e preços do evento."}</p>
        <Modal label="+ Novo setor" title="Novo setor">
          <ActionForm action={saveSector.bind(null, eventId, null)} resetOnSuccess>
            <SectorFields />
            <div className="form-actions"><button className="btn">Criar setor</button></div>
          </ActionForm>
        </Modal>
      </div>
      {sectors.map((sector) => (
        <section className="card" key={sector.id}>
          <div className="sector-head">
            <div>
              <h2>{sector.name}</h2>
              <span className="muted small-text">Virada: {LOT_MODE_LABEL[sector.lotMode].toLowerCase()}</span>
            </div>
            <div className="row">
              <Modal label="Editar setor" title="Editar setor" className="btn secondary small">
                <ActionForm action={saveSector.bind(null, eventId, sector.id)}>
                  <SectorFields sector={sector} />
                  <div className="form-actions"><button className="btn">Salvar setor</button></div>
                </ActionForm>
                <ActionForm action={deleteSector.bind(null, eventId, sector.id)} confirm={`Excluir o setor ${sector.name}?`}>
                  <button className="text-btn danger">Excluir setor</button>
                </ActionForm>
              </Modal>
              <Modal label="+ Lote" title={`Novo lote em ${sector.name}`} className="btn small">
                <ActionForm action={saveLot.bind(null, sector.id, null)}>
                  <LotEditor key={sector.lots.length} initial={emptyLot(`${sector.lots.length + 1}º lote`)} />
                  <div className="form-actions"><button className="btn">Adicionar lote</button></div>
                </ActionForm>
              </Modal>
            </div>
          </div>

          {sector.lots.length === 0 && <p className="muted">Nenhum lote neste setor.</p>}
          <div className="lot-list">
            {sector.lots.map((lot) => {
              const status = lotStatus(lot, sector.lots, sector.lotMode);
              const [label, tone] = STATUS[status];
              const totals = ticketTotals([lot]);
              return (
                <div key={lot.id} className={`lot ${status === "ACTIVE" ? "active" : ""}`}>
                  <div className="row between">
                    <strong>{lot.name}</strong>
                    <span className={`badge ${tone}`}>{label}</span>
                  </div>
                  <p className="muted small-text">
                    {totals.sold} de {totals.capacity} ingressos{totals.reserved > 0 && ` · ${totals.reserved} reservado(s)`}
                    {period(lot) && ` · ${period(lot)}`}
                  </p>
                  <ul className="lot-lines">
                    {lot.prices.map((line) => {
                      const [text, color] = LINE_STATUS[lineStatus(line, sector.lots, sector.lotMode)];
                      return (
                        <li key={line.id}>
                          <div>
                            <strong>{lineLabel(line)}</strong>
                            {line.name && <small>{lineDetail(line)}</small>}
                          </div>
                          <b>{money(line.priceCents)}</b>
                          <div className="meter" role="img" aria-label={`${line.sold} de ${line.quantity} vendidos`}>
                            <i style={{ width: `${line.quantity ? Math.min(100, (line.sold / line.quantity) * 100) : 0}%` }} />
                          </div>
                          <small>{line.sold} de {line.quantity}{line.name ? " promoções" : ""}{line.reserved > 0 && ` · ${line.reserved} reserv.`}</small>
                          <span className={`badge ${color}`}>{text}</span>
                        </li>
                      );
                    })}
                  </ul>
                  <div className="row">
                    <Modal label="Editar lote" title={`Editar ${lot.name}`} className="btn secondary small">
                      <ActionForm action={saveLot.bind(null, sector.id, lot.id)}>
                        <LotEditor key={version(lot)} initial={draft(lot)} />
                        <div className="form-actions"><button className="btn">Salvar lote</button></div>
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
                        {totals.sold === 0 && (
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
