// Pedido, reserva, estoque e cupom.
//
// Enquanto um pedido aguarda pagamento, `reservedUntil` está preenchido: os ingressos contam em
// `Lot.reserved` e o cupom em `Coupon.held`. Toda mudança de situação trava a linha do pedido antes,
// e estoque e cupom só são tomados por UPDATE com a condição dentro dele.
import { randomBytes } from "node:crypto";
import type { Prisma, TicketCategory } from "@/generated/prisma/client";
import { db } from "./db";
import { activeLot, couponProblem, discountCents, lotFree, RESERVATION_MINUTES, type Holder } from "./rules";

export const MAX_TICKETS_PER_ORDER = 10;
export const testMode = () => process.env.PAYMENT_MODE === "test";

/** Erro com mensagem que pode ser mostrada ao usuário. */
export class UserError extends Error {}

/** Não há mais ingresso ou cupom para um pagamento que chegou depois da reserva. */
export class Unavailable extends UserError {}

export const newCode = (bytes = 18) => randomBytes(bytes).toString("base64url");

export type Tx = Prisma.TransactionClient;

export type Selection = { priceId: string; quantity: number };

/** Confere a escolha contra os lotes à venda agora e devolve os itens com preço do servidor. */
export async function resolveSelection(eventId: string, selection: Selection[]) {
  const wanted = selection.filter((item) => Number.isInteger(item.quantity) && item.quantity > 0);
  const total = wanted.reduce((sum, item) => sum + item.quantity, 0);
  if (total === 0) throw new UserError("Escolha pelo menos um ingresso.");
  if (total > MAX_TICKETS_PER_ORDER) throw new UserError(`Máximo de ${MAX_TICKETS_PER_ORDER} ingressos por pedido.`);

  await releaseExpired();
  const sectors = await db.sector.findMany({ where: { eventId }, include: { lots: { include: { prices: true } } } });
  const perSelectedLot = new Map<string, number>();

  return wanted.map(({ priceId, quantity }) => {
    for (const sector of sectors) {
      const lot = activeLot(sector.lots, sector.lotMode);
      const price = lot?.prices.find((p) => p.id === priceId);
      if (!lot || !price) continue;
      const requested = (perSelectedLot.get(lot.id) ?? 0) + quantity;
      perSelectedLot.set(lot.id, requested);
      if (requested > lotFree(lot)) {
        throw new UserError(`Restam só ${lotFree(lot)} ingressos em ${sector.name} - ${lot.name}.`);
      }
      return {
        priceId,
        lotId: lot.id,
        category: price.category as TicketCategory,
        quantity,
        unitPriceCents: price.priceCents,
        label: `${sector.name} - ${lot.name}`,
      };
    }
    throw new UserError("O lote mudou. Volte à página do evento e escolha novamente.");
  });
}

/** Quantidade por lote, sempre na mesma ordem: evita que duas compras travem uma à outra. */
function perLot(items: { lotId: string; quantity: number }[]): [string, number][] {
  const sums = new Map<string, number>();
  for (const { lotId, quantity } of items) sums.set(lotId, (sums.get(lotId) ?? 0) + quantity);
  return [...sums].sort(([a], [b]) => a.localeCompare(b));
}

/** Trava a linha do pedido até o fim da transação: quem chegar depois espera e lê o estado novo. */
export async function lockOrder(tx: Tx, orderId: string) {
  await tx.$queryRaw`SELECT 1 FROM "Order" WHERE "id" = ${orderId} FOR UPDATE`;
  return tx.order.findUniqueOrThrow({ where: { id: orderId }, include: { items: { include: { lot: true } }, coupon: true } });
}

export type LockedOrder = Awaited<ReturnType<typeof lockOrder>>;

export function assertReserved(order: { status: string; reservedUntil: Date | null }, now = new Date()) {
  if (order.status === "PAID" || order.status === "CANCELLED") throw new UserError("Pedido não está aguardando pagamento.");
  if (order.status !== "PENDING" || !order.reservedUntil || order.reservedUntil <= now) {
    throw new UserError(`A reserva de ${RESERVATION_MINUTES} minutos acabou. Escolha os ingressos novamente.`);
  }
}

export interface NewOrder {
  eventId: string;
  userId?: string;
  promoterId?: string;
  buyerName: string;
  buyerCpf: string;
  buyerEmail: string;
  buyerPhone: string;
}

export interface NewItem {
  lotId: string;
  category: TicketCategory;
  quantity: number;
  unitPriceCents: number;
  holders?: Holder[];
}

/** Cria o pedido já com os ingressos presos. Se não houver lugar em algum lote, nada é gravado. */
export async function createReservedOrder(data: NewOrder, items: NewItem[]) {
  const subtotal = items.reduce((sum, item) => sum + item.quantity * item.unitPriceCents, 0);
  return db.$transaction(async (tx) => {
    for (const [lotId, quantity] of perLot(items)) {
      const held = await tx.$executeRaw`
        UPDATE "Lot" SET "reserved" = "reserved" + ${quantity}
        WHERE "id" = ${lotId} AND "sold" + "reserved" + ${quantity} <= "quantity" AND "closed" = false`;
      if (held !== 1) throw new UserError("Estes ingressos acabaram de esgotar. Volte ao evento e escolha novamente.");
    }
    return tx.order.create({
      data: {
        ...data,
        code: newCode(),
        subtotalCents: subtotal,
        totalCents: subtotal,
        reservedUntil: new Date(Date.now() + RESERVATION_MINUTES * 60_000),
        items: { create: items.map((item) => ({ ...item, holders: item.holders ?? [] })) },
      },
    });
  });
}

/** Devolve o estoque e o cupom presos por um pedido já travado. */
async function releaseHold(tx: Tx, order: LockedOrder) {
  if (!order.reservedUntil) return;
  for (const [lotId, quantity] of perLot(order.items)) {
    await tx.lot.update({ where: { id: lotId }, data: { reserved: { decrement: quantity } } });
  }
  if (order.couponId) await tx.coupon.update({ where: { id: order.couponId }, data: { held: { decrement: 1 } } });
}

const expirePayments = (tx: Tx, orderId: string) =>
  tx.payment.updateMany({ where: { orderId, status: "PENDING" }, data: { status: "EXPIRED" } });

/** Encerra a reserva de um pedido não pago. Sem `force`, só se o prazo já passou. */
async function expireOrder(orderId: string, force: boolean) {
  await db.$transaction(async (tx) => {
    const order = await lockOrder(tx, orderId);
    if (order.status !== "PENDING") return;
    if (!force && order.reservedUntil && order.reservedUntil > new Date()) return;
    await releaseHold(tx, order);
    await expirePayments(tx, orderId);
    await tx.order.update({ where: { id: orderId }, data: { status: "EXPIRED", reservedUntil: null } });
  });
}

/** Devolve para a venda o que ficou preso em reservas vencidas. */
export async function releaseExpired(now = new Date()) {
  const late = await db.order.findMany({
    where: { status: "PENDING", OR: [{ reservedUntil: null }, { reservedUntil: { lte: now } }] },
    select: { id: true },
    take: 200,
  });
  for (const { id } of late) await expireOrder(id, false);
}

/** Uma reserva por pessoa e evento: ao recomeçar a compra, a anterior volta para a venda. */
export async function releaseUserReservations(userId: string, eventId: string) {
  const open = await db.order.findMany({ where: { userId, eventId, status: "PENDING" }, select: { id: true } });
  for (const { id } of open) await expireOrder(id, true);
}

/** Troca (ou tira) o cupom de um pedido reservado, prendendo o uso até o pagamento. */
async function changeCoupon(orderCode: string, couponCode: string | null) {
  const found = await db.order.findUnique({ where: { code: orderCode }, select: { id: true } });
  if (!found) throw new UserError("Pedido não encontrado.");
  await db.$transaction(async (tx) => {
    const order = await lockOrder(tx, found.id);
    assertReserved(order);

    let coupon: LockedOrder["coupon"] = null;
    if (couponCode !== null) {
      const code = couponCode.trim().toUpperCase();
      coupon = code ? await tx.coupon.findUnique({ where: { code } }) : null;
      if (coupon && coupon.id === order.couponId) return;
      const problem = couponProblem(coupon && { ...coupon, uses: coupon.uses + coupon.held }, order.eventId);
      if (!coupon || problem) throw new UserError(problem ?? "Cupom inválido.");
      const held = await tx.$executeRaw`
        UPDATE "Coupon" SET "held" = "held" + 1
        WHERE "id" = ${coupon.id} AND ("maxUses" IS NULL OR "uses" + "held" < "maxUses")`;
      if (held !== 1) throw new UserError("Cupom esgotado.");
    }
    if (order.couponId) await tx.coupon.update({ where: { id: order.couponId }, data: { held: { decrement: 1 } } });

    const discount = coupon ? discountCents(order.subtotalCents, coupon.type, coupon.value) : 0;
    await tx.order.update({
      where: { id: order.id },
      data: { couponId: coupon?.id ?? null, discountCents: discount, totalCents: order.subtotalCents - discount },
    });
    // As cobranças geradas tinham o valor antigo.
    await expirePayments(tx, order.id);
  });
}

export const applyCoupon = (orderCode: string, couponCode: string) => changeCoupon(orderCode, couponCode);
export const removeCoupon = (orderCode: string) => changeCoupon(orderCode, null);

/**
 * Marca como pago um pedido já travado e emite os ingressos. Com a reserva ativa, usa o que
 * estava preso. Sem ela (pagamento atrasado), só emite se ainda houver lugar e cupom;
 * caso contrário lança `Unavailable` e a transação inteira é desfeita.
 */
export async function issueOrder(tx: Tx, order: LockedOrder, method: string, isTest: boolean) {
  if (order.status !== "PENDING" && order.status !== "EXPIRED") throw new UserError("Pedido já foi processado.");
  const held = order.reservedUntil !== null;

  for (const [lotId, quantity] of perLot(order.items)) {
    const updated = held
      ? await tx.$executeRaw`
          UPDATE "Lot" SET "sold" = "sold" + ${quantity}, "reserved" = "reserved" - ${quantity} WHERE "id" = ${lotId}`
      : await tx.$executeRaw`
          UPDATE "Lot" SET "sold" = "sold" + ${quantity}
          WHERE "id" = ${lotId} AND "sold" + "reserved" + ${quantity} <= "quantity" AND "closed" = false`;
    if (updated !== 1) throw new Unavailable("Os ingressos esgotaram antes de o pagamento chegar.");
  }

  if (order.coupon) {
    if (held) {
      await tx.coupon.update({ where: { id: order.coupon.id }, data: { uses: { increment: 1 }, held: { decrement: 1 } } });
    } else {
      const problem = couponProblem({ ...order.coupon, uses: 0 }, order.eventId);
      const used = await tx.$executeRaw`
        UPDATE "Coupon" SET "uses" = "uses" + 1
        WHERE "id" = ${order.coupon.id} AND ("maxUses" IS NULL OR "uses" + "held" < "maxUses")`;
      if (problem || used !== 1) throw new Unavailable("O cupom acabou antes de o pagamento chegar.");
    }
  }

  for (const item of order.items) {
    // Pedidos antigos não têm participantes: o ingresso sai no nome do comprador.
    const holders = item.holders as unknown as Holder[];
    await tx.ticket.createMany({
      data: Array.from({ length: item.quantity }, (_, n) => ({
        code: newCode(),
        eventId: order.eventId,
        sectorId: item.lot.sectorId,
        lotId: item.lotId,
        orderId: order.id,
        category: item.category,
        holderName: holders[n]?.name ?? order.buyerName,
        holderBirthDate: holders[n] ? new Date(`${holders[n].birthDate}T00:00:00Z`) : null,
        holderCpf: holders[n]?.cpf ?? null,
        isTest,
      })),
    });
  }

  await tx.order.update({ where: { id: order.id }, data: { status: "PAID", paidAt: new Date(), isTest, reservedUntil: null } });
  await expirePayments(tx, order.id);

  if (order.totalCents > 0) {
    await tx.cashEntry.create({
      data: {
        eventId: order.eventId,
        type: "INCOME",
        source: "ORDER",
        category: "Ingressos",
        description: `Pedido de ${order.buyerName}`,
        amountCents: order.totalCents,
        method,
        isTest,
        orderId: order.id,
      },
    });
  }
}

/** Pedido sem valor a pagar (cupom de 100%): emite direto, sem cobrança. */
export async function confirmFreeOrder(orderId: string) {
  await db.$transaction(async (tx) => {
    const order = await lockOrder(tx, orderId);
    assertReserved(order);
    if (order.totalCents !== 0) throw new UserError("Este pedido precisa de pagamento.");
    await issueOrder(tx, order, "Gratuito", testMode());
  });
}

/**
 * Cancela o pedido. Se estava pago, invalida os ingressos, devolve o estoque, lança o estorno no caixa
 * e põe as cobranças pagas na fila de devolução. Retorna os ids dessas cobranças.
 */
export async function cancelOrder(orderId: string): Promise<string[]> {
  return db.$transaction(async (tx) => {
    const order = await lockOrder(tx, orderId);
    if (order.status === "CANCELLED") return [];

    await releaseHold(tx, order);
    await expirePayments(tx, orderId);
    await tx.order.update({ where: { id: orderId }, data: { status: "CANCELLED", reservedUntil: null } });
    if (order.status !== "PAID") return [];

    await tx.ticket.updateMany({ where: { orderId }, data: { status: "CANCELLED" } });
    for (const [lotId, quantity] of perLot(order.items)) {
      await tx.lot.update({ where: { id: lotId }, data: { sold: { decrement: quantity } } });
    }
    if (order.couponId) await tx.coupon.update({ where: { id: order.couponId }, data: { uses: { decrement: 1 } } });
    if (order.totalCents > 0) {
      await tx.cashEntry.create({
        data: {
          eventId: order.eventId,
          type: "EXPENSE",
          source: "ORDER",
          category: "Estorno",
          description: `Cancelamento do pedido de ${order.buyerName}`,
          amountCents: order.totalCents,
          isTest: order.isTest,
          orderId: order.id,
        },
      });
    }

    const paid = await tx.payment.findMany({ where: { orderId, status: "PAID" }, select: { id: true } });
    const ids = paid.map((payment) => payment.id);
    await tx.payment.updateMany({ where: { id: { in: ids } }, data: { status: "REFUND_PENDING", refundReason: "Pedido cancelado" } });
    return ids;
  });
}
