import Link from "next/link";
import { ActionForm } from "@/components/ActionForm";
import { Modal } from "@/components/Modal";
import type { Event } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { cancellationSummary } from "@/lib/events";
import { eventDate, money, phone, toLocalInput } from "@/lib/format";
import { eventSituation, SITUATION_LABEL } from "@/lib/rules";
import { cancelEventAction, postponeEventAction, publishEvent, resumeEventAction } from "../actions";

/** Situação do evento e os botões de adiar, retomar, cancelar e avisar compradores. */
export async function EventStatusBar({ event }: { event: Event }) {
  const situation = eventSituation(event);
  const summary = await cancellationSummary(event.id);
  const cancelled = event.status === "CANCELLED";
  const draft = !event.published;
  // Pedido que sobrou de um cancelamento interrompido.
  const unfinished = cancelled && summary.paidOrders + summary.pendingOrders > 0;

  return (
    <section className="card" style={{ marginBottom: 14 }}>
      <div className="row between">
        <span className={`badge ${situation === "CANCELLED" ? "brand" : situation === "OPEN" && !draft ? "ok" : "warn"}`}>
          {draft && situation === "OPEN" ? "Rascunho" : SITUATION_LABEL[situation]}
        </span>
        <div className="row">
          {event.status !== "ACTIVE" && (
            <Modal label="Avisar compradores" title="Avisar compradores" className="btn secondary small">
              <Notify event={event} />
            </Modal>
          )}
          {event.status === "POSTPONED" && (
            <Modal label="Retomar vendas" title="Retomar vendas" className="btn small">
              <ActionForm action={resumeEventAction.bind(null, event.id)}>
                <label>
                  Nova data e horário {!event.dateTbd && <small>opcional</small>}
                  <input type="datetime-local" name="newDate" required={event.dateTbd} />
                  {!event.dateTbd && <span className="field-hint">Vazio: mantém a data atual.</span>}
                </label>
                <div className="form-actions"><button className="btn">Retomar vendas</button></div>
              </ActionForm>
            </Modal>
          )}
          {!cancelled && (
            <Modal label={event.status === "POSTPONED" ? "Mudar adiamento" : "Adiar"} title="Adiar evento" className="btn secondary small">
              <ActionForm action={postponeEventAction.bind(null, event.id)}>
                <div className="form-stack">
                  <p className="muted small-text">As vendas pausam e os ingressos continuam valendo. Depois, revise as datas dos lotes e da lista.</p>
                  <label>
                    Nova data <small>opcional</small>
                    <input type="datetime-local" name="newDate" defaultValue={event.status === "POSTPONED" && !event.dateTbd ? toLocalInput(event.startsAt) : ""} />
                    <span className="field-hint">Vazio: data a confirmar.</span>
                  </label>
                  <label>Recado aos compradores <small>opcional</small><textarea name="note" rows={3} maxLength={500} defaultValue={event.statusNote} /></label>
                </div>
                <div className="form-actions"><button className="btn">Adiar evento</button></div>
              </ActionForm>
            </Modal>
          )}
          {(!cancelled || unfinished) && (
            <Modal label={unfinished ? "Concluir cancelamento" : "Cancelar evento"} title="Cancelar evento" className="btn small">
              <ActionForm action={cancelEventAction.bind(null, event.id)}>
                <dl className="summary">
                  <div><dt>Pedidos pagos</dt><dd>{summary.paidOrders} · {money(summary.paidCents)}</dd></div>
                  <div><dt>Reservas em aberto</dt><dd>{summary.pendingOrders}</dd></div>
                  <div><dt>Cortesias válidas</dt><dd>{summary.courtesies}</dd></div>
                  <div><dt>Já entraram</dt><dd>{summary.entered}</dd></div>
                </dl>
                <p className="alert warn">
                  Não dá para desfazer. Todos os ingressos deixam de valer. O Pix é devolvido pelo sistema em alguns
                  minutos; o cartão fica em Caixa &gt; Pagamentos para você estornar.
                </p>
                {summary.doorPeople > 0 && (
                  <p className="alert warn">
                    {summary.doorPeople} pessoa(s) da lista pagaram {money(summary.doorCents)} na portaria. Essa devolução é
                    feita por você, fora do site.
                  </p>
                )}
                <div className="form-stack" style={{ marginTop: 16 }}>
                  <label>Recado aos compradores <small>opcional</small><textarea name="note" rows={3} maxLength={500} defaultValue={event.statusNote} /></label>
                  <label>Digite CANCELAR para confirmar<input name="confirm" required autoComplete="off" autoCapitalize="characters" /></label>
                </div>
                <div className="form-actions"><button className="btn">Cancelar o evento inteiro</button></div>
              </ActionForm>
            </Modal>
          )}
        </div>
      </div>
      {draft && !cancelled && (
        <div className="alert warn">
          <ActionForm action={publishEvent.bind(null, event.id)} className="row between">
            <span><strong>Rascunho:</strong> este evento não aparece no site.</span>
            <button className="btn small">Publicar no site</button>
          </ActionForm>
        </div>
      )}
      {event.status !== "ACTIVE" && (
        <p className="muted small-text" style={{ marginTop: 12, marginBottom: 0 }}>
          {cancelled ? "Os compradores veem o aviso no site e no pedido." : `Data mostrada no site: ${eventDate(event)}.`}{" "}
          <Link href="/admin/caixa/pagamentos"><u>Ver devoluções</u></Link>
        </p>
      )}
    </section>
  );
}

/** Quem comprou, com a mensagem de WhatsApp já escrita. O envio é feito um a um pelo administrador. */
async function Notify({ event }: { event: Event }) {
  const orders = await db.order.findMany({
    where: { eventId: event.id, paidAt: { not: null } },
    distinct: ["buyerPhone"],
    orderBy: { createdAt: "desc" },
    select: { id: true, buyerName: true, buyerPhone: true },
    take: 500,
  });
  const news =
    event.status === "CANCELLED"
      ? `o evento "${event.title}" foi cancelado. O valor que você pagou será devolvido.`
      : `o evento "${event.title}" foi adiado. ${event.dateTbd ? "A nova data ainda será confirmada." : `Nova data: ${eventDate(event)}.`} Seu ingresso continua valendo.`;

  if (orders.length === 0) return <p className="muted">Nenhum comprador para avisar.</p>;
  return (
    <ul className="door-list">
      {orders.map((order) => {
        const text = `Olá, ${order.buyerName.split(" ")[0]}! Aviso da LoversApp: ${news}${event.statusNote ? ` ${event.statusNote}` : ""}`;
        const to = order.buyerPhone.length > 11 ? order.buyerPhone : `55${order.buyerPhone}`;
        return (
          <li key={order.id}>
            <span>
              <strong>{order.buyerName}</strong>
              <br />
              <span className="muted small-text">{phone(order.buyerPhone)}</span>
            </span>
            <a className="btn small" href={`https://wa.me/${to}?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer">WhatsApp</a>
          </li>
        );
      })}
    </ul>
  );
}
