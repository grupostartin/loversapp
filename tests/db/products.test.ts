// Produtos à parte: estoque, quem pode comprar, caixa, cancelamento e entrega na portaria.
// Rodar: npm run test:db
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { checkIn, qrContent } from "../../src/lib/checkin";
import { db } from "../../src/lib/db";
import { applyCoupon, cancelOrder, createReservedOrder, releaseExpired, resolveProducts } from "../../src/lib/orders";
import { providerFor, simulatePayment } from "../../src/lib/payment-providers";
import { startPayment, syncPayment } from "../../src/lib/payments";

const url = new URL(process.env.DATABASE_URL ?? "");
if (url.hostname !== "127.0.0.1" || url.pathname !== "/teste") throw new Error("Use npm run test:db (banco descartável).");

after(() => db.$disconnect());

let serial = 0;

async function event(stock: number) {
  const n = ++serial;
  const created = await db.event.create({
    data: {
      slug: `produtos-${n}`,
      title: `Festa ${n}`,
      startsAt: new Date(Date.now() + 30 * 86_400_000),
      published: true,
      sectors: {
        create: {
          name: "Pista",
          lots: { create: { name: "1º lote", position: 1, prices: { create: { category: "UNISSEX", priceCents: 5000, quantity: 100 } } } },
        },
      },
      products: { create: { name: "Copo", priceCents: 2000, quantity: stock } },
    },
    include: { products: true, sectors: { include: { lots: { include: { prices: true } } } } },
  });
  return { id: created.id, product: created.products[0], lot: created.sectors[0].lots[0] };
}

type Party = Awaited<ReturnType<typeof event>>;

const person = () => db.user.create({ data: { name: "Caio", email: `produto${++serial}-${Date.now()}@example.com`, passwordHash: "x" } });

async function order(at: Party, userId: string, tickets: number, products: number) {
  return createReservedOrder(
    { eventId: at.id, userId, buyerName: "Caio Teste", buyerCpf: "52998224725", buyerEmail: "caio@example.com", buyerPhone: "31999998888" },
    tickets ? [{ lotId: at.lot.id, priceId: at.lot.prices[0].id, category: "UNISSEX", quantity: tickets, unitPriceCents: 5000 }] : [],
    products ? await resolveProducts(at.id, [{ productId: at.product.id, quantity: products }]) : [],
  );
}

async function pay(orderId: string) {
  const id = await startPayment(orderId, "PIX", "http://localhost/pedido");
  const payment = await db.payment.findUniqueOrThrow({ where: { id } });
  simulatePayment(providerFor("PIX")!, id, payment.baseCents + payment.feeCents);
  await syncPayment(id);
  return id;
}

const productOf = (at: Party) => db.product.findUniqueOrThrow({ where: { id: at.product.id } });
const stock = async (at: Party) => {
  const { sold, reserved } = await productOf(at);
  return [sold, reserved];
};
const cashOf = async (orderId: string) =>
  (await db.cashEntry.findMany({ where: { orderId } })).map((e) => `${e.type} ${e.category} ${e.amountCents}`).sort();

async function expire(orderId: string) {
  const past = new Date(Date.now() - 1000);
  await db.order.update({ where: { id: orderId }, data: { reservedUntil: past } });
  await db.payment.updateMany({ where: { orderId }, data: { expiresAt: past } });
  await releaseExpired();
}

test("compras ao mesmo tempo não passam do estoque do produto", async () => {
  const at = await event(3);
  const people = await Promise.all(Array.from({ length: 6 }, person));
  const picked = await resolveProducts(at.id, [{ productId: at.product.id, quantity: 1 }]);
  const results = await Promise.allSettled(
    people.map((user) =>
      createReservedOrder(
        { eventId: at.id, userId: user.id, buyerName: "Caio", buyerCpf: "52998224725", buyerEmail: "c@example.com", buyerPhone: "31999998888" },
        [{ lotId: at.lot.id, priceId: at.lot.prices[0].id, category: "UNISSEX", quantity: 1, unitPriceCents: 5000 }],
        picked,
      ),
    ),
  );
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 3);
  assert.deepEqual(await stock(at), [0, 3]);
  // Quem ficou sem produto não pode ter deixado ingresso preso.
  assert.equal((await db.lotPrice.findUniqueOrThrow({ where: { id: at.lot.prices[0].id } })).reserved, 3);
});

test("só produto: recusa quem não tem ingresso e aceita quem tem", async () => {
  const at = await event(10);
  const user = await person();
  await assert.rejects(order(at, user.id, 0, 1), /junto com o ingresso/);
  await pay((await order(at, user.id, 1, 0)).id);
  const extra = await order(at, user.id, 0, 2);
  await assert.rejects(applyCoupon(extra.code, "QUALQUER"), /só para ingressos/);
  await pay(extra.id);
  assert.deepEqual(await stock(at), [2, 0]);
  assert.deepEqual(await cashOf(extra.id), ["INCOME Produtos 4000"]);
});

test("cupom desconta só o ingresso; o caixa separa e o cancelamento devolve o estoque", async () => {
  const at = await event(10);
  const user = await person();
  const created = await order(at, user.id, 1, 1);
  const coupon = await db.coupon.create({ data: { code: `PROD${Date.now()}`, type: "PERCENT", value: 50 } });
  await applyCoupon(created.code, coupon.code);
  const priced = await db.order.findUniqueOrThrow({ where: { id: created.id } });
  assert.deepEqual([priced.subtotalCents, priced.discountCents, priced.totalCents], [7000, 2500, 4500]);
  await pay(created.id);
  assert.deepEqual(await cashOf(created.id), ["INCOME Ingressos 2500", "INCOME Produtos 2000"]);
  await cancelOrder(created.id);
  assert.deepEqual(await stock(at), [0, 0]);
  assert.ok((await cashOf(created.id)).includes("EXPENSE Estorno 4500"));
});

test("reserva vencida devolve o produto; pagamento atrasado sem estoque é devolvido", async () => {
  const at = await event(1);
  const first = await person();
  const late = await order(at, first.id, 1, 1);
  const charge = await startPayment(late.id, "PIX", "http://localhost/pedido");
  await expire(late.id);
  assert.deepEqual(await stock(at), [0, 0]);

  const second = await person();
  await pay((await order(at, second.id, 1, 1)).id);

  const payment = await db.payment.findUniqueOrThrow({ where: { id: charge } });
  simulatePayment(providerFor("PIX")!, charge, payment.baseCents + payment.feeCents);
  await syncPayment(charge);
  const after = await db.order.findUniqueOrThrow({ where: { id: late.id }, include: { tickets: true, payments: true } });
  assert.equal(after.tickets.length, 0);
  assert.match(after.payments[0].status, /REFUND/);
  assert.deepEqual(await stock(at), [1, 0]);
});

test("portaria: a leitura mostra os produtos e cada um é entregue uma vez só", async () => {
  const at = await event(10);
  const user = await person();
  const door = await person();
  const main = await order(at, user.id, 1, 0);
  await pay(main.id);
  const extra = await order(at, user.id, 0, 2);
  await pay(extra.id);

  const ticket = await db.ticket.findFirstOrThrow({ where: { orderId: main.id } });
  const now = new Date().toISOString();
  const read = await checkIn(at.id, door.id, "teste", { clientId: `leitura-${ticket.id}`, kind: "TICKET", qr: qrContent(ticket.code), scannedAt: now });
  assert.equal(read.result, "OK");
  assert.deepEqual(read.products?.map((p) => [p.name, p.quantity, p.deliveredAt]), [["Copo", 2, null]]);

  const item = read.products![0].id;
  const give = (clientId: string) => checkIn(at.id, door.id, "teste", { clientId, kind: "PRODUCT", targetId: item, scannedAt: now });
  const results = await Promise.all([give(`entrega-a-${item}`), give(`entrega-b-${item}`)]);
  assert.deepEqual(results.map((r) => r.result).sort(), ["DUPLICATE", "OK"]);
  const again = results[0].result === "OK" ? `entrega-a-${item}` : `entrega-b-${item}`;
  assert.equal((await give(again)).result, "OK"); // reenvio da mesma leitura

  const other = await event(1);
  const wrong = await checkIn(other.id, door.id, "teste", { clientId: `errado-${item}`, kind: "PRODUCT", targetId: item, scannedAt: now });
  assert.equal(wrong.result, "INVALID");
});

test("portaria: produto de pedido cancelado não é entregue", async () => {
  const at = await event(10);
  const user = await person();
  const created = await order(at, user.id, 1, 1);
  await pay(created.id);
  const item = await db.orderProduct.findFirstOrThrow({ where: { orderId: created.id } });
  await cancelOrder(created.id);
  const result = await checkIn(at.id, user.id, "teste", { clientId: `cancelado-${item.id}`, kind: "PRODUCT", targetId: item.id, scannedAt: new Date().toISOString() });
  assert.equal(result.result, "INVALID");
});
