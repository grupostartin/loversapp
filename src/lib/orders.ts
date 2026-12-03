// Pedido, reserva, estoque e cupom.
//
// Produtos (copo, abadá...) têm estoque próprio em `Product` e são vendidos junto com o ingresso ou depois,
// para quem já tem ingresso do evento. Cupom vale só para ingressos.
//
// Enquanto um pedido aguarda pagamento, `reservedUntil` está preenchido: os ingressos contam em
// `LotPrice.reserved` e o cupom em `Coupon.held`. Toda mudança de situação trava a linha do pedido antes,
// e estoque e cupom só são tomados por UPDATE com a condição dentro dele.
import { randomBytes } from "node:crypto";
import { Prisma, type TicketCategory } from "@/generated/prisma/client";
import { db } from "./db";
import { lineTitle } from "./format";
import {
  couponProblem, discountCents, eventSituation, lineFree, linesOnSale, MAX_PER_PRODUCT, productFree, RESERVATION_MINUTES,
  salesProblem, seatCategory, type Holder,
} from "./rules";

export const MAX_TICKETS_PER_ORDER = 10;
export const testMode = () => process.env.PAYMENT_MODE === "test";
/** Vendas de verdade. Valor diferente de "live" e "test" em `PAYMENT_MODE` não cobra ninguém. */
export const liveMode = () => process.env.PAYMENT_MODE === "live";

/** Erro com mensagem que pode ser mostrada ao usuário. */
export class UserError extends Error {}

/** Não há mais ingresso ou cupom para um pagamento que chegou depois da reserva. */
export class Unavailable extends UserError {}

export const newCode = (bytes = 18) => randomBytes(bytes).toString("base64url");

export type Tx = Prisma.TransactionClient;

export type Selection = { priceId: string; quantity: number };

/** Recusa a compra de evento encerrado, adiado ou cancelado. */
async function assertSelling(client: Tx | typeof db, eventId: string) {
  const event = await client.event.findUnique({ where: { id: eventId } });
  const problem = event ? salesProblem(event) : "Evento indisponível.";
  if (problem) throw new UserError(problem);
}

/** Cobrança ou emissão de um pedido já reservado: evento adiado ou cancelado não recebe mais. */
export async function assertNotSuspended(tx: Tx, eventId: string) {
  const event = await tx.event.findUniqueOrThrow({ where: { id: eventId } });
  if (event.status !== "ACTIVE") throw new UserError(salesProblem(event)!);
}

/** Confere a escolha contra o que está à venda agora e devolve os itens com preço do servidor. */
export async function resolveSelection(eventId: string, selection: Selection[]) {
  const wanted = selection.filter((item) => Number.isInteger(item.quantity) && item.quantity > 0);
  if (wanted.length === 0) throw new UserError("Escolha pelo menos um ingresso.");
  const tooMany = () => new UserError(`Máximo de ${MAX_TICKETS_PER_ORDER} ingressos por pedido.`);
  if (wanted.reduce((sum, item) => sum + item.quantity, 0) > MAX_TICKETS_PER_ORDER) throw tooMany();

  await assertSelling(db, eventId);
  await releaseExpired();
  const sectors = await db.sector.findMany({ where: { eventId }, include: { lots: { include: { prices: true } } } });
  const onSale = sectors.flatMap((sector) => linesOnSale(sector.lots, sector.lotMode).map((sale) => ({ sector, ...sale })));
  const perSelected = new Map<string, number>();

  const items = wanted.map(({ priceId, quantity }) => {
    const found = onSale.find((sale) => sale.line.id === priceId);
    if (!found) throw new UserError("O lote mudou. Volte à página do evento e escolha novamente.");
    const { sector, lot, line } = found;
    const requested = (perSelected.get(priceId) ?? 0) + quantity;
    perSelected.set(priceId, requested);
    if (requested > lineFree(line)) {
      throw new UserError(`Restam só ${lineFree(line)} de ${lineTitle(line)} em ${sector.name} - ${lot.name}.`);
    }
    return {
      priceId,
      lotId: lot.id,
      category: line.category,
      name: line.name,
      people: line.people,
      couple: line.couple,
      quantity,
      unitPriceCents: line.priceCents,
      label: `${sector.name} - ${lot.name}`,
    };
  });
  if (items.reduce((sum, item) => sum + item.quantity * item.people, 0) > MAX_TICKETS_PER_ORDER) throw tooMany();
  return items;
}

export type ProductSelection = { productId: string; quantity: number };

export interface NewProduct {
  productId: string;
  name: string;
  quantity: number;
  unitPriceCents: number;
}

/** Confere os produtos escolhidos e devolve os itens com nome e preço do servidor. */
export async function resolveProducts(eventId: string, selection: ProductSelection[]): Promise<NewProduct[]> {
  const sums = new Map<string, number>();
  for (const { productId, quantity } of selection) {
    if (Number.isInteger(quantity) && quantity > 0) sums.set(productId, (sums.get(productId) ?? 0) + quantity);
  }
  if (sums.size === 0) return [];

  await assertSelling(db, eventId);
  await releaseExpired();
  const products = await db.product.findMany({
    where: { eventId, id: { in: [...sums.keys()] }, active: true, priceCents: { gt: 0 } },
    orderBy: [{ position: "asc" }, { id: "asc" }],
  });
  if (products.length !== sums.size) throw new UserError("Um produto saiu da venda. Volte à página do evento e escolha novamente.");
  return products.map((product) => {
    const quantity = sums.get(product.id)!;
    if (quantity > MAX_PER_PRODUCT) throw new UserError(`Máximo de ${MAX_PER_PRODUCT} unidades de ${product.name} por pedido.`);
    const free = productFree(product);
    if (quantity > free) {
      throw new UserError(free === 0 ? `${product.name} esgotou.` : `Restam só ${free} de ${product.name}.`);
    }
    return { productId: product.id, name: product.name, quantity, unitPriceCents: product.priceCents };
  });
}

/** A pessoa tem ingresso pago e válido deste evento? É o que libera comprar produto sem ingresso novo. */
export async function hasValidTicket(client: Tx | typeof db, userId: string, eventId: string) {
  return (await client.ticket.count({ where: { eventId, status: "VALID", order: { userId, status: "PAID" } } })) > 0;
}

const NEEDS_TICKET = "Os produtos são vendidos junto com o ingresso, ou depois para quem já tem ingresso deste evento.";

/** Quantidade por produto, sempre na mesma ordem. */
function perProduct(items: { productId: string; quantity: number }[]): [string, number][] {
  const sums = new Map<string, number>();
  for (const { productId, quantity } of items) sums.set(productId, (sums.get(productId) ?? 0) + quantity);
  return [...sums].sort(([a], [b]) => a.localeCompare(b));
}

/** Prende ou vende do estoque livre do produto, se ele continua à venda neste evento. */
function takeProduct(tx: Tx, eventId: string, productId: string, quantity: number, into: "sold" | "reserved") {
  const column = Prisma.raw(`"${into}"`);
  return tx.$executeRaw`
    UPDATE "Product" SET ${column} = ${column} + ${quantity}
    WHERE "id" = ${productId} AND "eventId" = ${eventId} AND "active" = true AND "priceCents" > 0
      AND "sold" + "reserved" + ${quantity} <= "quantity"`;
}

/** Quantidade por ingresso, sempre na mesma ordem: evita que duas compras travem uma à outra. */
function perPrice(items: { priceId: string; quantity: number }[]): [string, number][] {
  const sums = new Map<string, number>();
  for (const { priceId, quantity } of items) sums.set(priceId, (sums.get(priceId) ?? 0) + quantity);
  return [...sums].sort(([a], [b]) => a.localeCompare(b));
}

/** Prende ou vende direto do estoque livre, se couber e o lote não estiver encerrado. */
function takeStock(tx: Tx, priceId: string, quantity: number, into: "sold" | "reserved") {
  const column = Prisma.raw(`"${into}"`);
  return tx.$executeRaw`
    UPDATE "LotPrice" p SET ${column} = ${column} + ${quantity}
    FROM "Lot" l
    WHERE p."id" = ${priceId} AND l."id" = p."lotId" AND l."closed" = false
      AND p."sold" + p."reserved" + ${quantity} <= p."quantity"`;
}

/** Trava a linha do pedido até o fim da transação: quem chegar depois espera e lê o estado novo. */
export async function lockOrder(tx: Tx, orderId: string) {
  await tx.$queryRaw`SELECT 1 FROM "Order" WHERE "id" = ${orderId} FOR UPDATE`;
  return tx.order.findUniqueOrThrow({
    where: { id: orderId },
    include: { items: { include: { lot: true } }, products: true, coupon: true },
  });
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
  priceId: string;
  category: TicketCategory;
  name?: string;
  people?: number;
  couple?: boolean;
  quantity: number; // em unidades
  unitPriceCents: number;
  holders?: Holder[];
}

/** Cria o pedido já com os ingressos presos. Se não houver lugar em algum lote, nada é gravado. */
export async function createReservedOrder(data: NewOrder, items: NewItem[], products: NewProduct[] = []) {
  if (items.length + products.length === 0) throw new UserError("Escolha pelo menos um ingresso ou produto.");
  const subtotal = [...items, ...products].reduce((sum, item) => sum + item.quantity * item.unitPriceCents, 0);
  return db.$transaction(async (tx) => {
    // Evento travado para leitura: um cancelamento ao mesmo tempo espera este pedido, ou barra ele.
    await tx.$queryRaw`SELECT 1 FROM "Event" WHERE "id" = ${data.eventId} FOR SHARE`;
    await assertSelling(tx, data.eventId);
    if (items.length === 0 && !(data.userId && (await hasValidTicket(tx, data.userId, data.eventId)))) {
      throw new UserError(NEEDS_TICKET);
    }
    for (const [priceId, quantity] of perPrice(items)) {
      const held = await takeStock(tx, priceId, quantity, "reserved");
      if (held !== 1) throw new UserError("Estes ingressos acabaram de esgotar. Volte ao evento e escolha novamente.");
    }
    for (const [productId, quantity] of perProduct(products)) {
      const held = await takeProduct(tx, data.eventId, productId, quantity, "reserved");
      if (held !== 1) throw new UserError("Um dos produtos acabou de esgotar. Volte ao evento e escolha novamente.");
    }
    return tx.order.create({
      data: {
        ...data,
        code: newCode(),
        subtotalCents: subtotal,
        totalCents: subtotal,
        reservedUntil: new Date(Date.now() + RESERVATION_MINUTES * 60_000),
        items: { create: items.map((item) => ({ ...item, holders: item.holders ?? [] })) },
        products: { create: products },
      },
    });
  });
}

/** Devolve o estoque e o cupom presos por um pedido já travado. */
async function releaseHold(tx: Tx, order: LockedOrder) {
  if (!order.reservedUntil) return;
  for (const [priceId, quantity] of perPrice(order.items)) {
    await tx.lotPrice.update({ where: { id: priceId }, data: { reserved: { decrement: quantity } } });
  }
  for (const [productId, quantity] of perProduct(order.products)) {
    await tx.product.update({ where: { id: productId }, data: { reserved: { decrement: quantity } } });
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

/** Valor só dos ingressos do pedido, antes do desconto. */
const ticketsCents = (order: { items: { quantity: number; unitPriceCents: number }[] }) =>
  order.items.reduce((sum, item) => sum + item.quantity * item.unitPriceCents, 0);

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
      if (order.items.length === 0) throw new UserError("Cupons valem só para ingressos.");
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

    const discount = coupon ? discountCents(ticketsCents(order), coupon.type, coupon.value) : 0;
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

  // Pagamento atrasado só vira ingresso com as vendas abertas; evento cancelado nunca.
  const situation = eventSituation(await tx.event.findUniqueOrThrow({ where: { id: order.eventId } }));
  if (situation === "CANCELLED") throw new Unavailable("O evento foi cancelado.");
  if (!held && situation !== "OPEN") throw new Unavailable("As vendas deste evento já tinham encerrado quando o pagamento chegou.");

  for (const [priceId, quantity] of perPrice(order.items)) {
    const updated = held
      ? await tx.$executeRaw`
          UPDATE "LotPrice" SET "sold" = "sold" + ${quantity}, "reserved" = "reserved" - ${quantity} WHERE "id" = ${priceId}`
      : await takeStock(tx, priceId, quantity, "sold");
    if (updated !== 1) throw new Unavailable("Os ingressos esgotaram antes de o pagamento chegar.");
  }

  // Produto comprado sozinho depende do ingresso que a pessoa já tinha: ele pode ter sido cancelado no meio.
  if (order.items.length === 0 && !(order.userId && (await hasValidTicket(tx, order.userId, order.eventId)))) {
    throw new Unavailable("O ingresso deste evento não está mais válido.");
  }
  for (const [productId, quantity] of perProduct(order.products)) {
    const updated = held
      ? await tx.$executeRaw`
          UPDATE "Product" SET "sold" = "sold" + ${quantity}, "reserved" = "reserved" - ${quantity} WHERE "id" = ${productId}`
      : await takeProduct(tx, order.eventId, productId, quantity, "sold");
    if (updated !== 1) throw new Unavailable("O produto esgotou antes de o pagamento chegar.");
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
      data: Array.from({ length: item.quantity * item.people }, (_, n) => ({
        code: newCode(),
        eventId: order.eventId,
        sectorId: item.lot.sectorId,
        lotId: item.lotId,
        orderId: order.id,
        category: seatCategory(item, n),
        holderName: holders[n]?.name ?? order.buyerName,
        holderBirthDate: holders[n] ? new Date(`${holders[n].birthDate}T00:00:00Z`) : null,
        holderCpf: holders[n]?.cpf ?? null,
        isTest,
      })),
    });
  }

  await tx.order.update({ where: { id: order.id }, data: { status: "PAID", paidAt: new Date(), isTest, reservedUntil: null } });
  await expirePayments(tx, order.id);

  // No caixa, ingressos e produtos entram separados. O desconto é todo dos ingressos.
  const tickets = ticketsCents(order) - order.discountCents;
  for (const [category, amountCents] of [["Ingressos", tickets], ["Produtos", order.totalCents - tickets]] as const) {
    if (amountCents <= 0) continue;
    await tx.cashEntry.create({
      data: {
        eventId: order.eventId,
        type: "INCOME",
        source: "ORDER",
        category,
        description: `Pedido de ${order.buyerName}`,
        amountCents,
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
    await assertNotSuspended(tx, order.eventId);
    if (order.totalCents !== 0) throw new UserError("Este pedido precisa de pagamento.");
    await issueOrder(tx, order, "Gratuito", testMode());
  });
}

/**
 * Cancela o pedido. Se estava pago, invalida os ingressos, devolve o estoque, lança o estorno no caixa
 * e põe as cobranças pagas na fila de devolução. Retorna os ids dessas cobranças.
 */
export async function cancelOrder(orderId: string, reason = "Pedido cancelado"): Promise<string[]> {
  return db.$transaction(async (tx) => {
    const order = await lockOrder(tx, orderId);
    if (order.status === "CANCELLED") return [];

    await releaseHold(tx, order);
    await expirePayments(tx, orderId);
    await tx.order.update({ where: { id: orderId }, data: { status: "CANCELLED", reservedUntil: null } });
    if (order.status !== "PAID") return [];

    await tx.ticket.updateMany({ where: { orderId }, data: { status: "CANCELLED" } });
    for (const [priceId, quantity] of perPrice(order.items)) {
      await tx.lotPrice.update({ where: { id: priceId }, data: { sold: { decrement: quantity } } });
    }
    for (const [productId, quantity] of perProduct(order.products)) {
      await tx.product.update({ where: { id: productId }, data: { sold: { decrement: quantity } } });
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
    await tx.payment.updateMany({ where: { id: { in: ids } }, data: { status: "REFUND_PENDING", refundReason: reason } });
    return ids;
  });
}
