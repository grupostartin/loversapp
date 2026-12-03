// Pix de ponta a ponta no ambiente de testes (sandbox) do Asaas, com banco descartável e dados fictícios.
// Rodar: npm run test:asaas  (usa a chave de sandbox do .env; cria cobranças de mentira na conta de testes)
import { parse } from "dotenv";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, test } from "node:test";
import { asaasSandboxReady } from "../../src/lib/asaas";
import { db } from "../../src/lib/db";
import { createReservedOrder, releaseExpired } from "../../src/lib/orders";
import { providerNamed } from "../../src/lib/payment-providers";
import { cancelAndRefund, reconcile, runRefund, startPayment, syncPayment } from "../../src/lib/payments";

const url = new URL(process.env.DATABASE_URL ?? "");
if (url.hostname !== "127.0.0.1" || url.pathname !== "/teste") throw new Error("Use npm run test:asaas (banco descartável).");
process.env.ASAAS_API_KEY = parse(readFileSync(".env")).ASAAS_API_KEY ?? "";
if (!asaasSandboxReady()) throw new Error("Coloque a chave de sandbox do Asaas em ASAAS_API_KEY no .env.");

after(() => db.$disconnect());

const PRICE = 5000;
let serial = 0;

async function order() {
  const n = ++serial;
  const event = await db.event.create({
    data: {
      slug: `sandbox-${n}`,
      title: `Evento de teste ${n}`,
      startsAt: new Date(Date.now() + 30 * 86_400_000),
      published: true,
      sectors: { create: { name: "Pista", lots: { create: { name: "1º lote", position: 1, prices: { create: { category: "UNISSEX", priceCents: PRICE, quantity: 10 } } } } } },
    },
    include: { sectors: { include: { lots: { include: { prices: true } } } } },
  });
  return createReservedOrder(
    { eventId: event.id, buyerName: "Comprador Teste", buyerCpf: "52998224725", buyerEmail: "comprador@example.com", buyerPhone: "31999998888" },
    [{ lotId: event.sectors[0].lots[0].id, priceId: event.sectors[0].lots[0].prices[0].id, category: "UNISSEX", quantity: 1, unitPriceCents: PRICE }],
  );
}

const orderOf = (id: string) => db.order.findUniqueOrThrow({ where: { id }, include: { tickets: true } });
const paymentOf = (id: string) => db.payment.findUniqueOrThrow({ where: { id } });
const providerState = async (id: string) => {
  const p = await paymentOf(id);
  return providerNamed(p.provider)!.check({ reference: p.id, externalId: p.externalId, transactionId: p.transactionId, amountCents: p.baseCents + p.feeCents });
};

async function simulate(id: string) {
  const p = await paymentOf(id);
  await providerNamed(p.provider)!.simulate!({ reference: p.id, externalId: p.externalId, transactionId: p.transactionId, amountCents: p.baseCents + p.feeCents });
}

/** O sandbox pode levar alguns segundos para refletir uma mudança. */
async function until(what: string, check: () => Promise<boolean>) {
  for (let attempt = 0; attempt < 15; attempt++) {
    if (await check()) return;
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
  assert.fail(`O sandbox não chegou a: ${what}`);
}

async function paidOrder() {
  const created = await order();
  const id = await startPayment(created.id, "PIX", "http://localhost/pedido");
  await simulate(id);
  await until("pedido pago", async () => {
    await syncPayment(id);
    return (await orderOf(created.id)).status === "PAID";
  });
  return { orderId: created.id, id };
}

test("gera o Pix, ainda sem pagamento", async () => {
  const created = await order();
  const id = await startPayment(created.id, "PIX", "http://localhost/pedido");
  const payment = await paymentOf(id);
  assert.equal(payment.provider, "asaas-pix");
  assert.ok(payment.externalId);
  assert.match(payment.pixPayload ?? "", /^000201/); // início padrão do "copia e cola"
  assert.deepEqual([payment.baseCents, payment.feeCents], [PRICE, 159]);
  assert.deepEqual(await providerState(id), { status: "PENDING" });
});

test("pagamento confirmado libera o ingresso, uma vez só", async () => {
  const { orderId, id } = await paidOrder();
  await Promise.all([syncPayment(id), syncPayment(id)]);
  assert.equal((await orderOf(orderId)).tickets.length, 1);
  const state = await providerState(id);
  assert.equal(state.status === "PAID" && state.amountCents, PRICE + 159);
});

test("cancelar um pedido pago devolve o Pix", async () => {
  await paidOrder(); // saldo na conta de testes para cobrir a taxa que o provedor retém
  const { orderId, id } = await paidOrder();
  const results = await cancelAndRefund(orderId);
  assert.ok(["DONE", "PROCESSING", "LATER"].includes(results[0]), (await paymentOf(id)).refundError);
  // Logo após o pagamento o Asaas costuma recusar por alguns segundos: a rotina insiste.
  await until("estorno aceito", async () => {
    await reconcile();
    const payment = await paymentOf(id);
    return payment.status === "REFUNDED" || payment.refundStarted !== null;
  });
  const payment = await paymentOf(id);
  assert.equal(payment.refundError, "");
  assert.equal((await orderOf(orderId)).status, "CANCELLED");
  assert.equal(await runRefund(id), "SKIPPED");
  // Pedir de novo direto ao provedor também não cria um segundo estorno.
  const again = await providerNamed(payment.provider)!.refund!({
    reference: id,
    externalId: payment.externalId,
    transactionId: payment.transactionId,
    amountCents: payment.baseCents + payment.feeCents,
  });
  // Com autorização de ação crítica ligada na conta, o dinheiro só volta depois de aprovado no painel.
  console.log("estorno no sandbox:", payment.status === "REFUNDED" ? "concluído" : `pedido, aguardando (${again})`);
  assert.ok(again === "DONE" || again === "PROCESSING");
});

test("cobrança de reserva vencida é encerrada no Asaas", async () => {
  const created = await order();
  const id = await startPayment(created.id, "PIX", "http://localhost/pedido");
  const past = new Date(Date.now() - 10 * 60_000);
  await db.order.update({ where: { id: created.id }, data: { reservedUntil: past } });
  await db.payment.update({ where: { id }, data: { expiresAt: past } });
  await releaseExpired();
  await reconcile();
  assert.notEqual((await paymentOf(id)).closedAt, null);
  assert.deepEqual(await providerState(id), { status: "CLOSED" });
});
