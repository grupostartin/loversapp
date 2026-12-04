// Vendas de verdade (PAYMENT_MODE=live) com um Asaas de mentira no lugar da rede: nada sai do computador.
// Rodar: npm run test:db
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { POST } from "../../src/app/api/webhooks/asaas/route";
import { db } from "../../src/lib/db";
import { createReservedOrder } from "../../src/lib/orders";
import { providerFor, providerNamed } from "../../src/lib/payment-providers";
import { startPayment, syncPayment } from "../../src/lib/payments";

const url = new URL(process.env.DATABASE_URL ?? "");
if (url.hostname !== "127.0.0.1" || url.pathname !== "/teste") throw new Error("Use npm run test:db (banco descartável).");

const LIVE_KEY = "$aact_prod_chave-de-mentira";
const TOKEN = "token-de-aviso-de-mentira-com-mais-de-32";

type Charge = { id: string; status: string; value: number; externalReference: string };
const charges = new Map<string, Charge>();
const called: string[] = [];

const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
  const target = new URL(String(input));
  called.push(`${init?.method} ${target.origin}${target.pathname}`);
  const path = target.pathname.replace("/v3", "");
  if (path === "/customers") return Response.json({ data: [{ id: "cus_1" }] });
  if (path === "/payments") {
    const body = JSON.parse(String(init?.body));
    if (body.value < 10) {
      const description = `O valor da cobrança (R$ ${body.value}) menos o valor do desconto (R$ 0,00) não pode ser menor que R$ 10,00.`;
      return Response.json({ errors: [{ description }] }, { status: 400 });
    }
    const created = { id: `pay_live_${charges.size + 1}`, status: "PENDING", value: body.value, externalReference: body.externalReference };
    charges.set(created.id, created);
    return Response.json(created);
  }
  if (path.endsWith("/pixQrCode")) return Response.json({ payload: "000201-de-mentira" });
  return Response.json(charges.get(path.split("/")[2]));
}) as typeof fetch;

after(async () => {
  globalThis.fetch = realFetch;
  await db.$disconnect();
});

function mode(payment: string, key: string) {
  process.env.PAYMENT_MODE = payment;
  process.env.ASAAS_API_KEY = key;
}

let serial = 0;

async function charge(priceCents = 5000) {
  const n = ++serial;
  const event = await db.event.create({
    data: {
      slug: `no-ar-${n}`,
      title: `Evento no ar ${n}`,
      startsAt: new Date(Date.now() + 30 * 86_400_000),
      published: true,
      sectors: { create: { name: "Pista", lots: { create: { name: "1º lote", position: 1, prices: { create: { category: "UNISSEX", priceCents, quantity: 10 } } } } } },
    },
    include: { sectors: { include: { lots: { include: { prices: true } } } } },
  });
  const lot = event.sectors[0].lots[0];
  const order = await createReservedOrder(
    { eventId: event.id, buyerName: "Ana Teste", buyerCpf: "52998224725", buyerEmail: "ana@example.com", buyerPhone: "31999998888" },
    [{ lotId: lot.id, priceId: lot.prices[0].id, category: "UNISSEX", quantity: 1, unitPriceCents: priceCents }],
  );
  const id = await startPayment(order.id, "PIX", "http://localhost/pedido");
  return { orderId: order.id, id, payment: await db.payment.findUniqueOrThrow({ where: { id } }) };
}

const orderOf = (id: string) => db.order.findUniqueOrThrow({ where: { id }, include: { tickets: true } });

const notify = (externalId: string, token: string | null) =>
  POST(
    new Request("http://localhost/api/webhooks/asaas", {
      method: "POST",
      headers: token === null ? {} : { "asaas-access-token": token },
      body: JSON.stringify({ event: "PAYMENT_RECEIVED", payment: { id: externalId, status: "RECEIVED", value: 51.59 } }),
    }),
  );

test("cada modo só aceita a chave do próprio ambiente", () => {
  mode("live", "$aact_hmlg_teste");
  assert.equal(providerFor("PIX"), null);
  mode("live", "");
  assert.equal(providerFor("PIX"), null);
  mode("live", `\\${LIVE_KEY}`);
  assert.equal(providerFor("PIX")?.name, "asaas-pix-producao");
  assert.equal(providerFor("PIX")?.isTest, false);
  assert.equal(providerFor("PIX")?.simulate, undefined);
  assert.equal(providerFor("CARD"), null);
  mode("test", LIVE_KEY);
  assert.equal(providerFor("PIX")?.name, "simulado-pix");
  mode("off", LIVE_KEY);
  assert.equal(providerFor("PIX"), null);
  assert.ok(providerNamed("asaas-pix-producao"));
  assert.equal(providerNamed("asaas-pix"), null);
});

test("venda de verdade: o aviso só libera o que o Asaas confirmar", async () => {
  mode("live", LIVE_KEY);
  process.env.ASAAS_WEBHOOK_TOKEN = TOKEN;
  called.length = 0;
  const { orderId, payment } = await charge();
  assert.ok(called.every((line) => line.includes("https://api.asaas.com/v3/")), called.join("\n"));
  assert.equal(payment.isTest, false);
  const external = payment.externalId!;

  assert.equal((await notify(external, null)).status, 401);
  assert.equal((await notify(external, "outro-token-qualquer-com-mais-de-32-letras")).status, 401);

  // O corpo diz "recebido", mas o Asaas ainda não confirma.
  assert.equal((await notify(external, TOKEN)).status, 200);
  assert.equal((await orderOf(orderId)).status, "PENDING");

  charges.get(external)!.status = "RECEIVED";
  assert.equal((await notify(external, TOKEN)).status, 200);
  assert.equal((await notify(external, TOKEN)).status, 200);
  const paid = await orderOf(orderId);
  assert.equal(paid.status, "PAID");
  assert.equal(paid.isTest, false);
  assert.equal(paid.tickets.length, 1);
  assert.equal(paid.tickets[0].isTest, false);
});

test("abaixo do mínimo do Asaas, o comprador vê o motivo", async () => {
  mode("live", LIVE_KEY);
  await assert.rejects(charge(1), { message: "O valor mínimo para pagar no Pix é R$ 10,00." });
});

test("sem token configurado, ou curto, todo aviso é recusado", async () => {
  delete process.env.ASAAS_WEBHOOK_TOKEN;
  assert.equal((await notify("pay_live_1", "")).status, 401);
  process.env.ASAAS_WEBHOOK_TOKEN = "curto";
  assert.equal((await notify("pay_live_1", "curto")).status, 401);
});

test("com o pagamento desligado depois, o Pix já gerado ainda é confirmado", async () => {
  mode("live", LIVE_KEY);
  const { orderId, id, payment } = await charge();
  mode("off", LIVE_KEY);
  charges.get(payment.externalId!)!.status = "RECEIVED";
  await syncPayment(id);
  assert.equal((await orderOf(orderId)).status, "PAID");
});
