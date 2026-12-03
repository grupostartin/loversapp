// Estoque por ingresso e promoções, no banco descartável. Rodar: npm run test:db
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { parseLot } from "../../src/app/admin/eventos/lot-form";
import { db } from "../../src/lib/db";
import { applyCoupon, cancelOrder, confirmFreeOrder, createReservedOrder, resolveSelection } from "../../src/lib/orders";
import { buildHolders } from "../../src/lib/rules";

const url = new URL(process.env.DATABASE_URL ?? "");
if (url.hostname !== "127.0.0.1" || url.pathname !== "/teste") throw new Error("Use npm run test:db (banco descartável).");

after(() => db.$disconnect());

let serial = 0;

/** Um lote com masculino, feminino e um "Lote Duplo" casal. */
async function event() {
  const created = await db.event.create({
    data: {
      slug: `promo-${++serial}`,
      title: "Evento com promoção",
      startsAt: new Date(Date.now() + 30 * 86_400_000),
      published: true,
      sectors: {
        create: {
          name: "Pista",
          lots: {
            create: {
              name: "1º lote",
              position: 1,
              prices: {
                create: [
                  { category: "MASCULINO", priceCents: 5000, quantity: 3, position: 0 },
                  { category: "FEMININO", priceCents: 4000, quantity: 20, position: 1 },
                  { category: "UNISSEX", priceCents: 8000, quantity: 2, position: 2, name: "Lote Duplo", people: 2, couple: true },
                ],
              },
            },
          },
        },
      },
    },
    include: { sectors: { include: { lots: { include: { prices: { orderBy: { position: "asc" } } } } } } },
  });
  const [male, female, duo] = created.sectors[0].lots[0].prices;
  return { id: created.id, male, female, duo };
}

const buyer = { name: "Ana Teste", cpf: "52998224725", birthDate: "1998-03-12" };

async function buy(eventId: string, priceId: string, quantity: number) {
  const items = await resolveSelection(eventId, [{ priceId, quantity }]);
  const people = buildHolders(
    items.map((item) => ({ priceId: item.priceId, quantity: item.quantity * item.people })),
    buyer,
    "",
    (field) => (field.endsWith("_name") ? "Acompanhante" : "2000-01-01"),
  );
  assert.ok("holders" in people);
  return createReservedOrder(
    { eventId, buyerName: buyer.name, buyerCpf: buyer.cpf, buyerEmail: "ana@example.com", buyerPhone: "31999998888" },
    items.map(({ label: _label, ...item }) => ({ ...item, holders: people.holders[item.priceId] })),
  );
}

const stock = async (id: string) => {
  const line = await db.lotPrice.findUniqueOrThrow({ where: { id } });
  return [line.quantity, line.sold, line.reserved];
};

test("cada ingresso tem a própria quantidade", async () => {
  const at = await event();
  await buy(at.id, at.male.id, 3);
  await assert.rejects(buy(at.id, at.male.id, 1), /lote mudou/);
  await buy(at.id, at.female.id, 2);
  assert.deepEqual(await stock(at.male.id), [3, 0, 3]);
  assert.deepEqual(await stock(at.female.id), [20, 0, 2]);
});

test("o Lote Duplo entrega dois ingressos, gasta uma promoção e volta no cancelamento", async () => {
  const at = await event();
  const order = await buy(at.id, at.duo.id, 1);
  assert.equal(order.totalCents, 8000);
  assert.deepEqual(await stock(at.duo.id), [2, 0, 1]);
  assert.deepEqual(await stock(at.male.id), [3, 0, 0]);
  const coupon = await db.coupon.create({ data: { code: `CEM${serial}`, type: "PERCENT", value: 100 } });
  await applyCoupon(order.code, coupon.code);
  await confirmFreeOrder(order.id);
  const tickets = await db.ticket.findMany({ where: { orderId: order.id }, orderBy: { category: "asc" } });
  assert.deepEqual(tickets.map((t) => t.category), ["MASCULINO", "FEMININO"]);
  assert.deepEqual(tickets.map((t) => t.holderName), ["Ana Teste", "Acompanhante"]);
  assert.deepEqual(await stock(at.duo.id), [2, 1, 0]);
  await cancelOrder(order.id);
  assert.deepEqual(await stock(at.duo.id), [2, 0, 0]);
});

test("promoções ao mesmo tempo não passam da quantidade, e o limite do pedido conta pessoas", async () => {
  const at = await event();
  const results = await Promise.allSettled(Array.from({ length: 6 }, () => buy(at.id, at.duo.id, 1)));
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 2);
  assert.deepEqual(await stock(at.duo.id), [2, 0, 2]);
  const other = await event();
  await db.lotPrice.update({ where: { id: other.duo.id }, data: { quantity: 20 } });
  await assert.rejects(resolveSelection(other.id, [{ priceId: other.duo.id, quantity: 6 }]), /Máximo de 10/);
});

function form(fields: Record<string, string>, rows: string[]) {
  const data = new FormData();
  data.set("name", "1º lote");
  for (const row of rows) data.append("line", row);
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

const row = (n: number, values: Record<string, string>) =>
  Object.fromEntries(Object.entries({ price: "50", quantity: "10", category: "UNISSEX", ...values }).map(([k, v]) => [`l${n}_${k}`, v]));

test("o formulário do lote confere ingressos e promoções", () => {
  const ok = parseLot(form({ ...row(0, { category: "MASCULINO" }), ...row(1, { promo: "1", name: "Lote Duplo", people: "2", category: "CASAL", price: "89,90" }) }, ["0", "1"]));
  assert.deepEqual(ok.lines.map((l) => [l.values.name, l.values.people, l.values.couple, l.values.priceCents]), [["", 1, false, 5000], ["Lote Duplo", 2, true, 8990]]);
  assert.throws(() => parseLot(form({}, [])), /pelo menos um ingresso/);
  assert.throws(() => parseLot(form({ ...row(0, {}), ...row(1, {}) }, ["0", "1"])), /duas vezes/);
  assert.throws(() => parseLot(form(row(0, { quantity: "0" }), ["0"])), /quantidade/);
  assert.throws(() => parseLot(form(row(0, { price: "" }), ["0"])), /preço/);
  assert.throws(() => parseLot(form(row(0, { promo: "1", name: "Trio", people: "3", category: "CASAL" }), ["0"])), /casal/);
  assert.throws(() => parseLot(form(row(0, { promo: "1", name: "Um", people: "1" }), ["0"])), /ingressos em cada/);
});
