// Cancelar, adiar e retomar um evento inteiro.
import { db } from "./db";
import { cancelOrder, UserError } from "./orders";

const REASON = "Evento cancelado";

async function find(eventId: string) {
  const event = await db.event.findUnique({ where: { id: eventId } });
  if (!event) throw new UserError("Evento não encontrado.");
  return event;
}

/** O que um cancelamento vai atingir, para o administrador ver antes de confirmar. */
export async function cancellationSummary(eventId: string) {
  const [paid, pending, courtesies, entered, door] = await Promise.all([
    db.order.aggregate({ where: { eventId, status: "PAID" }, _count: true, _sum: { totalCents: true } }),
    db.order.count({ where: { eventId, status: "PENDING" } }),
    db.ticket.count({ where: { eventId, status: "VALID", orderId: null } }),
    db.ticket.count({ where: { eventId, checkedInAt: { not: null } } }),
    db.guestListEntry.aggregate({ where: { eventId, paidCents: { gt: 0 } }, _count: true, _sum: { paidCents: true } }),
  ]);
  return {
    paidOrders: paid._count,
    paidCents: paid._sum.totalCents ?? 0,
    pendingOrders: pending,
    courtesies,
    entered,
    doorPeople: door._count,
    doorCents: door._sum.paidCents ?? 0,
  };
}

/**
 * Cancela o evento: para as vendas, invalida ingressos e cortesias e põe todo pagamento na fila de
 * devolução (a conferência de cada minuto pede o estorno do Pix; o cartão fica na lista para o admin).
 * Se parar no meio, chamar de novo termina o que faltou.
 */
export async function cancelEvent(eventId: string, note: string) {
  await find(eventId);
  // Primeiro a situação: a partir daqui ninguém compra nem recebe ingresso novo.
  await db.event.update({ where: { id: eventId }, data: { status: "CANCELLED", statusNote: note, dateTbd: false } });
  // Também as reservas vencidas: um pagamento atrasado de pedido cancelado volta para o comprador.
  const orders = await db.order.findMany({ where: { eventId, status: { not: "CANCELLED" } }, select: { id: true } });
  let refunds = 0;
  for (const { id } of orders) refunds += (await cancelOrder(id, REASON)).length;
  await db.ticket.updateMany({ where: { eventId, status: "VALID" }, data: { status: "CANCELLED" } });
  return { orders: orders.length, refunds };
}

/** Adia o evento e pausa as vendas. Os ingressos continuam valendo. `newDate` nula = ainda sem data. */
export async function postponeEvent(eventId: string, newDate: Date | null, note: string, now = new Date()) {
  const event = await find(eventId);
  if (event.status === "CANCELLED") throw new UserError("Este evento foi cancelado.");
  if (newDate && newDate <= now) throw new UserError("A nova data precisa ser no futuro.");
  // O horário limite da lista acompanha a mudança de data; o fim das vendas volta ao padrão.
  const shift = newDate ? newDate.getTime() - event.startsAt.getTime() : 0;
  await db.event.update({
    where: { id: eventId },
    data: {
      status: "POSTPONED",
      statusNote: note,
      dateTbd: !newDate,
      ...(newDate
        ? {
            startsAt: newDate,
            salesEndAt: null,
            listFreeUntil: event.listFreeUntil && new Date(event.listFreeUntil.getTime() + shift),
          }
        : {}),
    },
  });
}

/** Volta a vender um evento adiado. Sem data definida, é preciso informar uma. */
export async function resumeEvent(eventId: string, newDate: Date | null, now = new Date()) {
  const event = await find(eventId);
  if (event.status !== "POSTPONED") throw new UserError("Este evento não está adiado.");
  if (newDate) await postponeEvent(eventId, newDate, event.statusNote, now);
  else if (event.dateTbd) throw new UserError("Informe a nova data.");
  else if (event.startsAt <= now) throw new UserError("A data do evento já passou. Informe a nova data.");
  await db.event.update({ where: { id: eventId }, data: { status: "ACTIVE", statusNote: "", dateTbd: false } });
}
