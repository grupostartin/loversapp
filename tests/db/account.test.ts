// Um CPF por conta, dados lembrados para a próxima compra e exclusão da conta.
// Rodar: npm run test:db
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { assertCpfFree, buyerDefaults, claimCpf, deleteAccount, deletionProblem } from "../../src/lib/account";
import { db } from "../../src/lib/db";
import { cancelOrder, confirmFreeOrder, createReservedOrder } from "../../src/lib/orders";

const url = new URL(process.env.DATABASE_URL ?? "");
if (url.hostname !== "127.0.0.1" || url.pathname !== "/teste") throw new Error("Use npm run test:db (banco descartável).");

after(() => db.$disconnect());

let serial = 0;
const person = () => db.user.create({ data: { name: "Dora", email: `conta${++serial}-${Date.now()}@example.com`, passwordHash: "x" } });

test("um CPF só entra em uma conta, mesmo com duas tentando juntas", async () => {
  const [one, two] = [await person(), await person()];
  const results = await Promise.allSettled([claimCpf(one.id, "111.444.777-35"), claimCpf(two.id, "11144477735")]);
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  const winner = results[0].status === "fulfilled" ? one : two;
  const loser = winner === one ? two : one;
  await assert.rejects(assertCpfFree("11144477735", loser.id), /já tem uma conta/);
  await assertCpfFree("11144477735", winner.id);
  // Quem já tem CPF continua com o seu, digite o que digitar.
  assert.equal(await claimCpf(winner.id, "52998224725"), "11144477735");
});

test("lembra a última compra; excluir a conta libera o CPF, mas não com ingresso por usar", async () => {
  const user = await person();
  const cpf = await claimCpf(user.id, "39053344705");
  const event = await db.event.create({
    data: {
      slug: `conta-${Date.now()}`,
      title: "Noite",
      startsAt: new Date(Date.now() + 30 * 86_400_000),
      published: true,
      sectors: { create: { name: "Pista", lots: { create: { name: "1", position: 1, prices: { create: { category: "UNISSEX", priceCents: 0, quantity: 10 } } } } } },
    },
    include: { sectors: { include: { lots: { include: { prices: true } } } } },
  });
  const lot = event.sectors[0].lots[0];
  const holders = [{ name: "Dora", cpf, birthDate: "1995-04-02" }, { name: "Edu", birthDate: "1993-01-20" }];
  const created = await createReservedOrder(
    { eventId: event.id, userId: user.id, buyerName: "Dora", buyerCpf: cpf, buyerEmail: user.email, buyerPhone: "31988887777" },
    [{ lotId: lot.id, priceId: lot.prices[0].id, category: "UNISSEX", quantity: 2, unitPriceCents: 0, holders }],
  );
  await confirmFreeOrder(created.id);

  const saved = await db.user.findUniqueOrThrow({ where: { id: user.id } });
  const defaults = await buyerDefaults(saved);
  assert.deepEqual(
    [defaults.cpfLocked, defaults.birthDate, defaults.phone, defaults.companions],
    [true, "1995-04-02", "31988887777", [{ name: "Edu", birthDate: "1993-01-20" }]],
  );

  assert.match((await deletionProblem(user.id))!, /ingressos/);
  await assert.rejects(deleteAccount(user.id));
  await cancelOrder(created.id);
  await deleteAccount(user.id);
  assert.equal(await db.user.findUnique({ where: { cpf } }), null);
  assert.equal((await db.order.findUniqueOrThrow({ where: { id: created.id } })).userId, null);
});
