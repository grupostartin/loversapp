// Reserva, cobrança, pagamento atrasado e estorno, com pagamentos simulados em um banco descartável.
// Rodar: npm run test:db
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { db } from "../../src/lib/db";
import {
  applyCoupon,
  confirmFreeOrder,
  createReservedOrder,
  releaseExpired,
  releaseUserReservations,
  removeCoupon,
  resolveSelection,
} from "../../src/lib/orders";
import { providerFor, simulatePayment, simulateRefundFailure, simulateRefundWait } from "../../src/lib/payment-providers";
import { cancelAndRefund, expireReservations, finishRefund, reconcile, runRefund, startPayment, syncPayment } from "../../src/lib/payments";
import { linesOnSale } from "../../src/lib/rules";

const url = new URL(process.env.DATABASE_URL ?? "");
if (url.hostname !== "127.0.0.1" || url.pathname !== "/teste") throw new Error("Use npm run test:db (banco descartável).");

after(() => db.$disconnect());

let serial = 0;

/** Evento próprio de cada teste, com um setor e os lotes pedidos. */
async function event(...quantities: number[]) {
  const n = ++serial;
  const created = await db.event.create({
    data: {
      slug: `evento-${n}`,
      title: `Evento ${n}`,
      startsAt: new Date(Date.now() + 30 * 86_400_000),
      published: true,
      sectors: {
        create: {
          name: "Pista",
          lots: {
            create: quantities.map((quantity, index) => ({
              name: `${index + 1}º lote`,
              position: index + 1,
              prices: { create: { category: "UNISSEX", priceCents: 5000 + index * 1000, quantity } },
            })),
          },
        },
      },
    },
    include: { sectors: { include: { lots: { orderBy: { position: "asc" }, include: { prices: true } } } } },
  });
  return { id: created.id, lots: created.sectors[0].lots, sectorId: created.sectors[0].id };
}

type TestEvent = Awaited<ReturnType<typeof event>>;

const order = (at: TestEvent, quantity = 1, extra: { userId?: string } = {}) =>
  createReservedOrder(
    { eventId: at.id, buyerName: "Ana Teste", buyerCpf: "52998224725", buyerEmail: "ana@example.com", buyerPhone: "31999998888", ...extra },
    [{ lotId: at.lots[0].id, priceId: at.lots[0].prices[0].id, category: "UNISSEX", quantity, unitPriceCents: 5000 }],
  );

const coupon = (data: { value: number; maxUses?: number }) =>
  db.coupon.create({ data: { code: `CUPOM${++serial}`, type: "PERCENT", ...data } });

/** Estoque do ingresso único de cada lote. */
const lotOf = (at: TestEvent, index = 0) => db.lotPrice.findUniqueOrThrow({ where: { id: at.lots[index].prices[0].id } });
const orderOf = (id: string) => db.order.findUniqueOrThrow({ where: { id }, include: { tickets: true, payments: true } });
const paymentOf = (id: string) => db.payment.findUniqueOrThrow({ where: { id } });
const cashOf = async (orderId: string) =>
  (await db.cashEntry.findMany({ where: { orderId } })).map((entry) => `${entry.type} ${entry.category} ${entry.amountCents}`).sort();

/** Faz o prazo da reserva (e da cobrança) vencer e roda a limpeza. */
async function expire(orderId: string) {
  const past = new Date(Date.now() - 1000);
  await db.order.update({ where: { id: orderId }, data: { reservedUntil: past } });
  await db.payment.updateMany({ where: { orderId }, data: { expiresAt: past } });
  await releaseExpired();
}

/** O comprador paga no provedor, sem o site ser avisado. */
async function payAtProvider(paymentId: string, amountCents?: number) {
  const payment = await paymentOf(paymentId);
  simulatePayment(providerFor(payment.method)!, paymentId, amountCents ?? payment.baseCents + payment.feeCents);
}

async function pay(paymentId: string, amountCents?: number) {
  await payAtProvider(paymentId, amountCents);
  await syncPayment(paymentId);
}

const start = (orderId: string, method: "PIX" | "CARD") => startPayment(orderId, method, "http://localhost/pedido");

test("compras ao mesmo tempo não passam da quantidade do lote", async () => {
  const at = await event(5);
  const results = await Promise.allSettled(Array.from({ length: 12 }, () => order(at)));
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 5);
  assert.deepEqual([(await lotOf(at)).reserved, (await lotOf(at)).sold], [5, 0]);
});

test("lote todo reservado abre o seguinte; a reserva vencida devolve o anterior", async () => {
  const at = await event(2, 10);
  const first = await order(at, 2);
  const selling = async () => linesOnSale(await db.lot.findMany({ where: { sectorId: at.sectorId }, include: { prices: true } }), "QUANTITY")[0]?.lot.id;
  assert.equal(await selling(), at.lots[1].id);
  await expire(first.id);
  assert.equal(await selling(), at.lots[0].id);
  assert.equal((await orderOf(first.id)).status, "EXPIRED");
  assert.equal((await lotOf(at)).reserved, 0);
  const selection = await resolveSelection(at.id, [{ priceId: at.lots[0].prices[0].id, quantity: 2 }]);
  assert.equal(selection[0].unitPriceCents, 5000);
});

test("nova compra da mesma pessoa solta a anterior", async () => {
  const at = await event(3);
  const user = await db.user.create({ data: { name: "Bia", email: `bia${++serial}@example.com`, passwordHash: "x" } });
  const first = await order(at, 3, { userId: user.id });
  await releaseUserReservations(user.id, at.id);
  await order(at, 3, { userId: user.id });
  assert.equal((await orderOf(first.id)).status, "EXPIRED");
  assert.equal((await lotOf(at)).reserved, 3);
});

test("cupom de um uso fica preso na reserva e volta quando ela vence", async () => {
  const at = await event(10);
  const unique = await coupon({ value: 10, maxUses: 1 });
  const [first, second] = [await order(at), await order(at)];
  const results = await Promise.allSettled([applyCoupon(first.code, unique.code), applyCoupon(second.code, unique.code)]);
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  const winner = results[0].status === "fulfilled" ? first : second;
  const loser = winner === first ? second : first;
  await applyCoupon(winner.code, unique.code); // aplicar de novo não prende outro uso
  assert.equal((await db.coupon.findUniqueOrThrow({ where: { id: unique.id } })).held, 1);
  await expire(winner.id);
  await applyCoupon(loser.code, unique.code);
  await removeCoupon(loser.code);
  assert.equal((await db.coupon.findUniqueOrThrow({ where: { id: unique.id } })).held, 0);
});

test("Pix: comprador paga a taxa, ingresso sai uma vez só e o caixa recebe o preço", async () => {
  const at = await event(10);
  const created = await order(at, 2);
  const discount = await coupon({ value: 10, maxUses: 5 });
  await applyCoupon(created.code, discount.code);

  const [one, two] = await Promise.allSettled([start(created.id, "PIX"), start(created.id, "PIX")]);
  assert.ok(one.status === "fulfilled" || two.status === "fulfilled");
  const payments = (await orderOf(created.id)).payments;
  assert.equal(payments.length, 1);
  assert.deepEqual([payments[0].baseCents, payments[0].feeCents], [9000, 159]);

  await payAtProvider(payments[0].id);
  await Promise.all(Array.from({ length: 5 }, () => syncPayment(payments[0].id)));
  const done = await orderOf(created.id);
  assert.equal(done.status, "PAID");
  assert.equal(done.tickets.length, 2);
  assert.equal(done.payments[0].status, "PAID");
  assert.deepEqual([(await lotOf(at)).sold, (await lotOf(at)).reserved], [2, 0]);
  const used = await db.coupon.findUniqueOrThrow({ where: { id: discount.id } });
  assert.deepEqual([used.uses, used.held], [1, 0]);
  assert.deepEqual(await cashOf(created.id), ["INCOME Ingressos 9000"]);
});

test("cartão: o site cobra só o preço; o provedor soma a taxa dele", async () => {
  const at = await event(10);
  const created = await order(at);
  const id = await start(created.id, "CARD");
  await pay(id);
  const payment = await paymentOf(id);
  assert.deepEqual([payment.baseCents, payment.feeCents, payment.paidCents], [5000, 0, 5210]);
  assert.equal((await orderOf(created.id)).status, "PAID");
});

test("trocar de forma reaproveita a cobrança em vez de criar várias", async () => {
  const at = await event(10);
  const created = await order(at);
  const pix = await start(created.id, "PIX");
  await start(created.id, "CARD");
  assert.equal(await start(created.id, "PIX"), pix);
  const payments = (await orderOf(created.id)).payments;
  assert.equal(payments.length, 2);
  assert.deepEqual(payments.filter((p) => p.status === "PENDING").map((p) => p.id), [pix]);
});

test("pago duas vezes: o segundo dinheiro volta", async () => {
  const at = await event(10);
  const created = await order(at);
  const card = await start(created.id, "CARD");
  const pix = await start(created.id, "PIX");
  await pay(card);
  await pay(pix);
  assert.equal((await orderOf(created.id)).tickets.length, 1);
  const second = await paymentOf(pix);
  assert.deepEqual([second.status, second.refundReason], ["REFUNDED", "Pedido pago duas vezes"]);
  assert.deepEqual(await cashOf(created.id), ["EXPENSE Taxa de pagamento 159", "INCOME Ingressos 5000"]);
});

test("pagamento atrasado com lugar sobrando libera o ingresso", async () => {
  const at = await event(10);
  const created = await order(at);
  const id = await start(created.id, "PIX");
  await expire(created.id);
  await pay(id);
  assert.equal((await orderOf(created.id)).status, "PAID");
  assert.deepEqual([(await lotOf(at)).sold, (await lotOf(at)).reserved], [1, 0]);
});

test("pagamento atrasado sem lugar: nenhum ingresso e o Pix volta sozinho", async () => {
  const at = await event(1);
  const late = await order(at);
  const id = await start(late.id, "PIX");
  await expire(late.id);
  await order(at); // outra pessoa pega o último
  await pay(id);
  const result = await orderOf(late.id);
  assert.deepEqual([result.status, result.tickets.length, result.payments[0].status], ["EXPIRED", 0, "REFUNDED"]);
  assert.deepEqual([(await lotOf(at)).sold, (await lotOf(at)).reserved], [0, 1]);
  assert.deepEqual(await cashOf(late.id), ["EXPENSE Taxa de pagamento 159"]);
});

test("pagamento atrasado no cartão sem lugar vai para a lista de estornos", async () => {
  const at = await event(1);
  const late = await order(at);
  const id = await start(late.id, "CARD");
  await expire(late.id);
  await order(at);
  await pay(id);
  assert.equal((await paymentOf(id)).status, "REFUND_PENDING");
  assert.equal(await runRefund(id), "MANUAL");
  await finishRefund(id);
  assert.equal((await paymentOf(id)).status, "REFUNDED");
  assert.deepEqual(await cashOf(late.id), []);
});

test("cupom trocado depois de gerar a cobrança: o valor antigo é devolvido", async () => {
  const at = await event(10);
  const created = await order(at);
  const id = await start(created.id, "PIX");
  await applyCoupon(created.code, (await coupon({ value: 50 })).code);
  await pay(id);
  assert.equal((await orderOf(created.id)).status, "PENDING");
  assert.equal((await paymentOf(id)).status, "REFUNDED");
  const again = await start(created.id, "PIX");
  await pay(again);
  assert.equal((await orderOf(created.id)).status, "PAID");
});

test("valor pago menor que o cobrado não libera ingresso", async () => {
  const at = await event(10);
  const created = await order(at);
  const id = await start(created.id, "PIX");
  await pay(id, 100);
  assert.equal((await orderOf(created.id)).tickets.length, 0);
  assert.equal((await paymentOf(id)).refundReason, "Valor pago menor que o da cobrança");
});

test("cancelar pedido pago: ingresso inválido, estoque de volta e Pix devolvido", async () => {
  const at = await event(10);
  const created = await order(at);
  const id = await start(created.id, "PIX");
  await pay(id);
  assert.deepEqual(await cancelAndRefund(created.id), ["DONE"]);
  assert.deepEqual(await cancelAndRefund(created.id), []);
  const result = await orderOf(created.id);
  assert.deepEqual([result.status, result.tickets[0].status], ["CANCELLED", "CANCELLED"]);
  assert.equal((await lotOf(at)).sold, 0);
  assert.deepEqual(await cashOf(created.id), ["EXPENSE Estorno 5000", "EXPENSE Taxa de pagamento 159", "INCOME Ingressos 5000"]);
});

test("estorno recusado fica pendente e pode ser tentado de novo", async () => {
  const at = await event(10);
  const created = await order(at);
  const id = await start(created.id, "PIX");
  await pay(id);
  simulateRefundFailure(id);
  assert.deepEqual(await cancelAndRefund(created.id), ["FAILED"]);
  const pending = await paymentOf(id);
  assert.equal(pending.status, "REFUND_PENDING");
  assert.match(pending.refundError, /Saldo insuficiente/);
  await reconcile(); // a rotina não insiste sozinha em um estorno recusado
  assert.equal((await paymentOf(id)).status, "REFUND_PENDING");
  simulateRefundFailure(id, false);
  assert.equal(await runRefund(id), "DONE");
});

test("estorno adiado pelo provedor é pedido de novo pela rotina", async () => {
  const at = await event(10);
  const created = await order(at);
  const id = await start(created.id, "PIX");
  await pay(id);
  simulateRefundWait(id);
  assert.deepEqual(await cancelAndRefund(created.id), ["LATER"]);
  assert.deepEqual([(await paymentOf(id)).status, (await paymentOf(id)).refundStarted], ["REFUND_PENDING", null]);
  await reconcile();
  assert.equal((await paymentOf(id)).status, "REFUNDED");
});

test("cancelar pedido não pago solta a reserva; pagar depois devolve o dinheiro", async () => {
  const at = await event(10);
  const created = await order(at, 3);
  const id = await start(created.id, "PIX");
  await cancelAndRefund(created.id);
  assert.equal((await lotOf(at)).reserved, 0);
  await pay(id);
  assert.equal((await orderOf(created.id)).tickets.length, 0);
  assert.equal((await paymentOf(id)).refundReason, "Pagamento de um pedido cancelado");
});

test("aviso perdido: a rotina de conferência libera o ingresso", async () => {
  const at = await event(10);
  const created = await order(at);
  const id = await start(created.id, "PIX");
  await payAtProvider(id);
  await reconcile();
  assert.equal((await orderOf(created.id)).status, "PAID");
});

test("reserva vencida não gera cobrança nem ingresso grátis", async () => {
  const at = await event(10);
  const created = await order(at);
  await expire(created.id);
  await assert.rejects(start(created.id, "PIX"), /reserva/);
  await assert.rejects(confirmFreeOrder(created.id), /reserva/);
});

test("cupom de 100% emite sem cobrança; pedido com valor não sai de graça", async () => {
  const at = await event(10);
  const created = await order(at);
  await assert.rejects(confirmFreeOrder(created.id), /precisa de pagamento/);
  await applyCoupon(created.code, (await coupon({ value: 100 })).code);
  await confirmFreeOrder(created.id);
  assert.equal((await orderOf(created.id)).tickets.length, 1);
});

test("com o pagamento desligado não há cobrança", async () => {
  const at = await event(10);
  const created = await order(at);
  process.env.PAYMENT_MODE = "off";
  try {
    await assert.rejects(start(created.id, "PIX"), /não está disponível/);
  } finally {
    process.env.PAYMENT_MODE = "test";
  }
});

test("reserva vencida: o ingresso volta para o lote e o Pix deixa de valer na hora", async () => {
  const at = await event(10);
  const created = await order(at);
  const id = await start(created.id, "PIX");
  const past = new Date(Date.now() - 1000);
  await db.order.update({ where: { id: created.id }, data: { reservedUntil: past } });
  await db.payment.update({ where: { id }, data: { expiresAt: past } });
  await expireReservations();
  assert.equal((await orderOf(created.id)).status, "EXPIRED");
  assert.equal((await lotOf(at)).reserved, 0);
  const closed = await paymentOf(id);
  assert.equal(closed.status, "EXPIRED");
  assert.notEqual(closed.closedAt, null);
});

test("recomeçar a compra também invalida o Pix da reserva anterior", async () => {
  const at = await event(10);
  const user = await db.user.create({ data: { name: "Caio", email: `caio${++serial}@example.com`, passwordHash: "x" } });
  const first = await order(at, 1, { userId: user.id });
  const id = await start(first.id, "PIX");
  await releaseUserReservations(user.id, at.id);
  await expireReservations();
  assert.notEqual((await paymentOf(id)).closedAt, null);
});

test("pago antes de encerrar a cobrança: vale o pagamento", async () => {
  const at = await event(10);
  const created = await order(at);
  const id = await start(created.id, "PIX");
  await expire(created.id);
  await payAtProvider(id);
  await reconcile();
  assert.equal((await orderOf(created.id)).status, "PAID");
  assert.equal((await paymentOf(id)).closedAt, null);
});

test("o Pix deixado de lado só é encerrado quando o pedido não aceita mais pagamento", async () => {
  const at = await event(10);
  const created = await order(at);
  const pix = await start(created.id, "PIX");
  const card = await start(created.id, "CARD");
  await reconcile();
  assert.equal((await paymentOf(pix)).closedAt, null);
  await pay(card);
  await reconcile();
  assert.notEqual((await paymentOf(pix)).closedAt, null);
});
