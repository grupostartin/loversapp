import { randomBytes } from "node:crypto";
import type { TicketCategory } from "@/generated/prisma/client";
import { db } from "./db";
import { activeLot, couponProblem, discountCents, type Holder } from "./rules";

export const MAX_TICKETS_PER_ORDER = 10;
export const testMode = () => process.env.PAYMENT_MODE === "test";

/** Erro com mensagem que pode ser mostrada ao usuário. */
export class UserError extends Error {}

export const newCode = (bytes = 18) => randomBytes(bytes).toString("base64url");

export type Selection = { priceId: string; quantity: number };

/** Confere a escolha contra os lotes à venda agora e devolve os itens com preço do servidor. */
export async function resolveSelection(eventId: string, selection: Selection[]) {
  const wanted = selection.filter((item) => Number.isInteger(item.quantity) && item.quantity > 0);
  const total = wanted.reduce((sum, item) => sum + item.quantity, 0);
  if (total === 0) throw new UserError("Escolha pelo menos um ingresso.");
  if (total > MAX_TICKETS_PER_ORDER) throw new UserError(`Máximo de ${MAX_TICKETS_PER_ORDER} ingressos por pedido.`);

  const sectors = await db.sector.findMany({ where: { eventId }, include: { lots: { include: { prices: true } } } });
  const perLot = new Map<string, number>();

  return wanted.map(({ priceId, quantity }) => {
    for (const sector of sectors) {
      const lot = activeLot(sector.lots, sector.lotMode);
      const price = lot?.prices.find((p) => p.id === priceId);
      if (!lot || !price) continue;
      const requested = (perLot.get(lot.id) ?? 0) + quantity;
      perLot.set(lot.id, requested);
      if (requested > lot.quantity - lot.sold) {
        throw new UserError(`Restam só ${lot.quantity - lot.sold} ingressos em ${sector.name} - ${lot.name}.`);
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

export async function applyCoupon(orderCode: string, couponCode: string) {
  const order = await db.order.findUnique({ where: { code: orderCode } });
  if (!order || order.status !== "PENDING") throw new UserError("Pedido não está aguardando pagamento.");
  const code = couponCode.trim().toUpperCase();
  const coupon = code ? await db.coupon.findUnique({ where: { code } }) : null;
  const problem = couponProblem(coupon, order.eventId);
  if (!coupon || problem) throw new UserError(problem ?? "Cupom inválido.");
  const discount = discountCents(order.subtotalCents, coupon.type, coupon.value);
  await db.order.update({
    where: { id: order.id },
    data: { couponId: coupon.id, discountCents: discount, totalCents: order.subtotalCents - discount },
  });
}

export async function removeCoupon(orderCode: string) {
  const order = await db.order.findUnique({ where: { code: orderCode } });
  if (!order || order.status !== "PENDING") return;
  await db.order.update({
    where: { id: order.id },
    data: { couponId: null, discountCents: 0, totalCents: order.subtotalCents },
  });
}

/**
 * Marca o pedido como pago e emite os ingressos, tudo na mesma transação.
 * O gateway de pagamento deve chamar esta função quando for integrado.
 */
export async function confirmPayment(orderId: string, method: string, isTest: boolean) {
  await db.$transaction(async (tx) => {
    // Trava contra confirmação em duplicidade: só um chamador consegue sair de PENDING.
    const claimed = await tx.order.updateMany({
      where: { id: orderId, status: "PENDING" },
      data: { status: "PAID", paidAt: new Date(), isTest },
    });
    if (claimed.count !== 1) throw new UserError("Pedido já foi processado.");

    const order = await tx.order.findUniqueOrThrow({
      where: { id: orderId },
      include: { items: { include: { lot: true } }, coupon: true, event: true },
    });

    for (const item of order.items) {
      const sector = await tx.sector.findUniqueOrThrow({
        where: { id: item.lot.sectorId },
        include: { lots: true },
      });
      if (activeLot(sector.lots, sector.lotMode)?.id !== item.lotId) {
        throw new UserError("O lote virou antes do pagamento. Faça um novo pedido.");
      }
      // Condição dentro do UPDATE impede vender além da quantidade em compras simultâneas.
      const updated = await tx.$executeRaw`
        UPDATE "Lot" SET "sold" = "sold" + ${item.quantity}
        WHERE "id" = ${item.lotId} AND "sold" + ${item.quantity} <= "quantity" AND "closed" = false`;
      if (updated !== 1) throw new UserError("Ingressos esgotados neste lote. Faça um novo pedido.");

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

    if (order.coupon) {
      const problem = couponProblem({ ...order.coupon, uses: 0 }, order.eventId);
      const used = await tx.$executeRaw`
        UPDATE "Coupon" SET "uses" = "uses" + 1
        WHERE "id" = ${order.coupon.id} AND ("maxUses" IS NULL OR "uses" < "maxUses")`;
      if (problem || used !== 1) throw new UserError(problem ?? "Cupom esgotado. Remova o cupom.");
    }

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
  });
}

/** Cancela o pedido; se estava pago, invalida os ingressos, devolve o estoque e lança o estorno. */
export async function cancelOrder(orderId: string) {
  await db.$transaction(async (tx) => {
    const order = await tx.order.findUniqueOrThrow({ where: { id: orderId }, include: { items: true } });
    const claimed = await tx.order.updateMany({
      where: { id: orderId, status: order.status === "CANCELLED" ? "PENDING" : order.status },
      data: { status: "CANCELLED" },
    });
    if (claimed.count !== 1 || order.status !== "PAID") return;

    await tx.ticket.updateMany({ where: { orderId }, data: { status: "CANCELLED" } });
    for (const item of order.items) {
      await tx.lot.update({ where: { id: item.lotId }, data: { sold: { decrement: item.quantity } } });
    }
    if (order.couponId) {
      await tx.coupon.update({ where: { id: order.couponId }, data: { uses: { decrement: 1 } } });
    }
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
  });
}
