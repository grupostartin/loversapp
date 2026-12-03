// Fim das vendas, adiamento e cancelamento do evento inteiro. Rodar: npm run test:db
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { checkIn, qrContent } from "../../src/lib/checkin";
import { db } from "../../src/lib/db";
import { cancelEvent, postponeEvent, resumeEvent } from "../../src/lib/events";
import { createReservedOrder, releaseExpired, resolveSelection } from "../../src/lib/orders";
import { providerFor, simulatePayment } from "../../src/lib/payment-providers";
import { reconcile, startPayment, syncPayment } from "../../src/lib/payments";

const url = new URL(process.env.DATABASE_URL ?? "");
if (url.hostname !== "127.0.0.1" || url.pathname !== "/teste") throw new Error("Use npm run test:db (banco descartável).");

after(() => db.$disconnect());

const DAY = 86_400_000;
let serial = 0;

async function event(data: { startsAt?: Date; salesEndAt?: Date; listEnabled?: boolean } = {}) {
  const created = await db.event.create({
    data: {
      slug: `situacao-${++serial}`,
      title: "Evento de situação",
      startsAt: new Date(Date.now() + 30 * DAY),
      published: true,
      ...data,
      sectors: { create: { name: "Pista", lots: { create: { name: "1º lote", position: 1, prices: { create: { category: "UNISSEX", priceCents: 5000, quantity: 10 } } } } } },
    },
    include: { sectors: { include: { lots: { include: { prices: true } } } } },
  });
  return { id: created.id, sectorId: created.sectors[0].id, lot: created.sectors[0].lots[0] };
}

type TestEvent = Awaited<ReturnType<typeof event>>;

const buy = (at: TestEvent) =>
  createReservedOrder(
    { eventId: at.id, buyerName: "Ana Teste", buyerCpf: "52998224725", buyerEmail: "ana@example.com", buyerPhone: "31999998888" },
    [{ lotId: at.lot.id, priceId: at.lot.prices[0].id, category: "UNISSEX", quantity: 1, unitPriceCents: 5000 }],
  );
const select = (at: TestEvent) => resolveSelection(at.id, [{ priceId: at.lot.prices[0].id, quantity: 1 }]);
const charge = (orderId: string, method: "PIX" | "CARD") => startPayment(orderId, method, "http://localhost/pedido");
const paymentOf = (id: string) => db.payment.findUniqueOrThrow({ where: { id } });
const orderOf = (id: string) => db.order.findUniqueOrThrow({ where: { id }, include: { tickets: true } });
const lotOf = (at: TestEvent) => db.lotPrice.findUniqueOrThrow({ where: { id: at.lot.prices[0].id } });

async function pay(paymentId: string, sync = true) {
  const payment = await paymentOf(paymentId);
  simulatePayment(providerFor(payment.method)!, paymentId, payment.baseCents + payment.feeCents);
  if (sync) await syncPayment(paymentId);
}

test("evento que passou não vende, mesmo publicado e com lugar", async () => {
  const at = await event({ startsAt: new Date(Date.now() - 2 * DAY) });
  await assert.rejects(select(at), /já aconteceu/);
  await assert.rejects(buy(at), /já aconteceu/);
  assert.equal((await lotOf(at)).reserved, 0);
});

test("horário de fim das vendas escolhido no evento vale antes e depois do início", async () => {
  const early = await event({ salesEndAt: new Date(Date.now() - 1000) });
  await assert.rejects(buy(early), /encerraram/);
  const long = await event({ startsAt: new Date(Date.now() - 2 * DAY), salesEndAt: new Date(Date.now() + DAY) });
  await buy(long);
});

test("pagamento atrasado depois do fim das vendas é devolvido", async () => {
  const at = await event();
  const order = await buy(at);
  const payment = await charge(order.id, "PIX");
  const past = new Date(Date.now() - 1000);
  await db.order.update({ where: { id: order.id }, data: { reservedUntil: past } });
  await releaseExpired();
  await db.event.update({ where: { id: at.id }, data: { salesEndAt: past } });
  await pay(payment);
  assert.equal((await orderOf(order.id)).tickets.length, 0);
  assert.equal((await paymentOf(payment)).status, "REFUNDED");
});

test("cancelar o evento: para as vendas, invalida tudo e devolve o dinheiro", async () => {
  const at = await event({ listEnabled: true });
  const paidPix = await buy(at);
  const pix = await charge(paidPix.id, "PIX");
  await pay(pix);
  const paidCard = await buy(at);
  const card = await charge(paidCard.id, "CARD");
  await pay(card);
  const waiting = await buy(at);
  const lateOrder = await buy(at);
  const late = await charge(lateOrder.id, "PIX");
  await db.order.update({ where: { id: lateOrder.id }, data: { reservedUntil: new Date(Date.now() - 1000) } });
  await releaseExpired();
  const courtesy = await db.ticket.create({ data: { code: "cortesia-teste", eventId: at.id, sectorId: at.sectorId, category: "CORTESIA", holderName: "Convidado" } });
  const guest = await db.guestListEntry.create({ data: { eventId: at.id, name: "Da Lista", searchName: "da lista" } });

  const done = await cancelEvent(at.id, "Choveu.");
  assert.deepEqual(done, { orders: 4, refunds: 2 });
  assert.deepEqual([(await lotOf(at)).sold, (await lotOf(at)).reserved], [0, 0]);
  for (const id of [paidPix.id, paidCard.id, waiting.id, lateOrder.id]) assert.equal((await orderOf(id)).status, "CANCELLED");
  assert.equal(await db.ticket.count({ where: { eventId: at.id, status: "VALID" } }), 0);
  assert.equal((await db.ticket.findUniqueOrThrow({ where: { id: courtesy.id } })).status, "CANCELLED");
  await assert.rejects(select(at), /cancelado/);
  await assert.rejects(buy(at), /cancelado/);
  const entry = await checkIn(at.id, "porteiro", "teste", { clientId: "cancelado-lista", kind: "LIST", targetId: guest.id, scannedAt: new Date().toISOString() });
  assert.equal(entry.result, "INVALID");

  await pay(late, false); // pagou o Pix antigo depois do cancelamento
  await reconcile();
  assert.equal((await paymentOf(pix)).status, "REFUNDED");
  assert.equal((await paymentOf(late)).status, "REFUNDED");
  assert.equal((await paymentOf(card)).status, "REFUND_PENDING"); // cartão é estornado à mão
  assert.equal((await paymentOf(card)).refundReason, "Evento cancelado");
  assert.deepEqual(await cancelEvent(at.id, "Choveu."), { orders: 0, refunds: 0 });
  await assert.rejects(postponeEvent(at.id, null, ""), /cancelado/);
});

test("muitos estornos manuais pendentes não seguram os do Pix", async () => {
  const at = await event();
  const model = await buy(at);
  await db.payment.createMany({
    data: Array.from({ length: 60 }, () => ({ orderId: model.id, method: "CARD" as const, provider: "simulado-cartao", baseCents: 5000, status: "REFUND_PENDING" as const, expiresAt: new Date() })),
  });
  const order = await buy(at);
  const pix = await charge(order.id, "PIX");
  await pay(pix);
  await db.payment.update({ where: { id: pix }, data: { status: "REFUND_PENDING" } });
  await reconcile();
  assert.equal((await paymentOf(pix)).status, "REFUNDED");
});

test("adiar pausa vendas e cobranças; retomar com nova data volta a vender", async () => {
  const at = await event();
  const reserved = await buy(at);
  await postponeEvent(at.id, null, "Em breve, nova data.");
  await assert.rejects(buy(at), /adiado/);
  await assert.rejects(charge(reserved.id, "PIX"), /adiado/);
  await assert.rejects(resumeEvent(at.id, null), /nova data/i);
  const next = new Date(Date.now() + 60 * DAY);
  await resumeEvent(at.id, next);
  const after = await db.event.findUniqueOrThrow({ where: { id: at.id } });
  assert.deepEqual([after.status, after.dateTbd, after.startsAt.getTime()], ["ACTIVE", false, next.getTime()]);
  await buy(at);
});

test("entrada sem QR Code: libera uma vez, fica registrada e o QR apresentado depois avisa", async () => {
  const at = await event();
  const order = await buy(at);
  await pay(await charge(order.id, "PIX"));
  const [ticket] = (await orderOf(order.id)).tickets;
  const door = (clientId: string, extra: { qr?: string; targetId?: string; manual?: boolean }) =>
    checkIn(at.id, "porteiro", "Aparelho 1", { clientId, kind: "TICKET", scannedAt: new Date().toISOString(), ...extra });

  const first = await door("busca-0001", { targetId: ticket.id, manual: true });
  assert.equal(first.result, "OK");
  assert.match(first.message, /sem QR Code/);
  const log = await db.checkInLog.findUniqueOrThrow({ where: { clientId: "busca-0001" } });
  assert.equal(log.manual, true);
  assert.equal(log.userId, "porteiro");

  const again = await door("qr-0000002", { qr: qrContent(ticket.code) });
  assert.equal(again.result, "DUPLICATE");
  assert.match(again.message, /liberado sem QR Code/);
});
