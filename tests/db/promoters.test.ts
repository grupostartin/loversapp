// Relatório de vendas por promotor, no banco descartável. Rodar: npm run test:db
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { db } from "../../src/lib/db";
import { promoterReport } from "../../src/lib/promoter-report";

const url = new URL(process.env.DATABASE_URL ?? "");
if (url.hostname !== "127.0.0.1" || url.pathname !== "/teste") throw new Error("Use npm run test:db (banco descartável).");

after(() => db.$disconnect());

async function event(slug: string) {
  const created = await db.event.create({
    data: {
      slug,
      title: slug,
      startsAt: new Date(Date.now() + 30 * 86_400_000),
      sectors: { create: { name: "Pista", lots: { create: { name: "1º lote", position: 1, prices: { create: { category: "UNISSEX", priceCents: 5000, quantity: 50 } } } } } },
    },
    include: { sectors: { include: { lots: { include: { prices: true } } } } },
  });
  const lot = created.sectors[0].lots[0];
  return { id: created.id, lotId: lot.id, priceId: lot.prices[0].id };
}

const promoter = async (name: string) =>
  (await db.user.create({ data: { name, email: `${name}@relatorio.test`, passwordHash: "x", role: "PROMOTER", promoter: { create: { slug: `rel-${name}` } } }, include: { promoter: true } })).promoter!.id;

let serial = 0;
const order = (at: Awaited<ReturnType<typeof event>>, promoterId: string | null, quantity: number, people: number, totalCents: number, status: "PAID" | "PENDING" | "CANCELLED" = "PAID") =>
  db.order.create({
    data: {
      code: `relatorio-${++serial}`, eventId: at.id, promoterId, status, paidAt: status === "PAID" ? new Date() : null,
      buyerName: `Comprador ${serial}`, buyerCpf: "52998224725", buyerEmail: "c@example.com", buyerPhone: "31999998888",
      subtotalCents: totalCents, totalCents,
      items: { create: { lotId: at.lotId, priceId: at.priceId, category: "UNISSEX", quantity, people, unitPriceCents: 5000 } },
    },
  });

test("relatório soma só pedidos pagos de cada promotor e filtra por evento", async () => {
  const [first, second] = [await event("relatorio-um"), await event("relatorio-dois")];
  const [ana, bia, caio] = [await promoter("ana"), await promoter("bia"), await promoter("caio")];
  await order(first, ana, 2, 1, 10_000);
  await order(second, ana, 1, 1, 5000);
  await order(first, bia, 1, 2, 20_000); // uma promoção de 2 conta 2 ingressos
  await order(first, bia, 3, 1, 15_000, "CANCELLED");
  await order(first, ana, 3, 1, 15_000, "PENDING");
  await order(first, null, 4, 1, 20_000); // venda direta não é de ninguém

  const one = await promoterReport(first.id);
  const row = (id: string) => one.rows.find((item) => item.id === id)!;
  assert.deepEqual([row(bia).tickets, row(bia).sales.length, row(bia).cents], [2, 1, 20_000]);
  assert.deepEqual([row(ana).tickets, row(ana).sales.length, row(ana).cents], [2, 1, 10_000]);
  assert.equal(row(caio).sales.length, 0);
  assert.deepEqual([one.tickets, one.orders, one.cents], [4, 2, 30_000]);
  assert.ok(one.rows.indexOf(row(bia)) < one.rows.indexOf(row(ana)), "quem vendeu mais vem antes");

  const all = await promoterReport();
  const whole = all.rows.find((item) => item.id === ana)!;
  assert.deepEqual([whole.tickets, whole.sales.length, whole.cents], [3, 2, 15_000]);
});
