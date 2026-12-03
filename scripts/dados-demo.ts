// Dados de demonstração para ver o sistema cheio.
// No computador: os comandos abaixo. No site no ar (Terminal do app no Coolify):
//   DEMO_ONLINE=sim npx tsx scripts/dados-demo.ts criar   (ou apagar)
//   npm run demo:criar    (apaga a demonstração anterior e cria de novo)
//   npm run demo:apagar
// Serve para apresentar o sistema a um cliente. Tudo é fictício e reconhecível: eventos com
// endereço "demo-" no local "Espaço Demonstração", vendas marcadas como teste e promotores
// com e-mail "@demo.local", sem acesso. Os eventos futuros aparecem no site local.
import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import type { TicketCategory } from "../src/generated/prisma/client";
import { searchableName } from "../src/lib/rules";
import { openDb } from "./local-db";

// No banco online é preciso escrever DEMO_ONLINE=sim no comando, para nunca ser sem querer.
const db = openDb(process.env.DEMO_ONLINE === "sim");
const DAY = 86_400_000;

async function remove() {
  const events = await db.event.findMany({ where: { slug: { startsWith: "demo-" } }, select: { id: true, bannerId: true } });
  const eventId = { in: events.map((e) => e.id) };
  const banners = events.flatMap((e) => (e.bannerId ? [e.bannerId] : []));
  await db.$transaction([
    db.cashEntry.deleteMany({ where: { eventId } }),
    db.ticket.deleteMany({ where: { eventId } }),
    db.order.deleteMany({ where: { eventId } }),
    // Setores, lotes, lista e registros da portaria saem junto com o evento.
    db.event.deleteMany({ where: { id: eventId } }),
    db.image.deleteMany({ where: { id: { in: banners } } }),
    db.user.deleteMany({ where: { email: { endsWith: "@demo.local" } } }),
  ]);
  return events.length;
}

// Sorteio com semente fixa: os números são os mesmos a cada criação no mesmo dia.
let seed = 20261127;
const random = () => {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return seed / 4294967296;
};
const between = (min: number, max: number) => Math.floor(min + random() * (max - min + 1));
const pick = <T>(list: T[]) => list[between(0, list.length - 1)];
const id = () => `demo${randomBytes(10).toString("hex")}`;

const FIRST = ["Ana", "Bruno", "Carla", "Diego", "Elisa", "Felipe", "Giovana", "Heitor", "Isabela", "João", "Larissa", "Mateus", "Natália", "Otávio", "Paula", "Rafael", "Sofia", "Thiago", "Vitória", "Yuri"];
const LAST = ["Almeida", "Barbosa", "Cardoso", "Dias", "Esteves", "Ferreira", "Gomes", "Henriques", "Lima", "Moreira", "Nogueira", "Oliveira", "Pereira", "Ribeiro", "Souza", "Teixeira"];
const person = () => `${pick(FIRST)} ${pick(LAST)}`;

/** Dias em relação a hoje, ingressos vendidos e capacidade. */
const SHOWS = [
  { slug: "verao", title: "Noite de Verão", day: -300, sold: 220, capacity: 300 },
  { slug: "carnaval", title: "Bloco do Cupido", day: -245, sold: 390, capacity: 450 },
  { slug: "namorados", title: "Festa dos Namorados", day: -165, sold: 340, capacity: 400 },
  { slug: "neon", title: "Neon Party", day: -95, sold: 260, capacity: 400 },
  { slug: "primavera", title: "Primavera Open Air", day: -38, sold: 470, capacity: 500 },
  { slug: "sunset", title: "Sunset do Cupido", day: 12, sold: 285, capacity: 350 },
  { slug: "reveillon", title: "Réveillon LoversApp", day: 34, sold: 410, capacity: 600 },
  { slug: "aquece", title: "Aquece de Janeiro", day: 62, sold: 120, capacity: 400 },
];

/** Capas prontas em scripts/demo-capas (o servidor pode não ter fontes para desenhá-las). */
async function banner(slug: string) {
  const data = await readFile(new URL(`./demo-capas/${slug}.jpg`, import.meta.url));
  const image = await db.image.create({ data: { mime: "image/jpeg", data: new Uint8Array(data) }, select: { id: true } });
  return image.id;
}

async function create() {
  await remove();
  const now = Date.now();

  const promoters: string[] = [];
  for (const name of ["Marina Rocha (demo)", "Lucas Prado (demo)", "Bia Nunes (demo)"]) {
    const slug = `demo-${searchableName(name).split(" ")[0]}`;
    const user = await db.user.create({
      // active: false e senha impossível: servem só para o ranking.
      data: { name, email: `${slug}@demo.local`, passwordHash: "sem-acesso", role: "PROMOTER", active: false, promoter: { create: { slug } } },
      include: { promoter: true },
    });
    promoters.push(user.promoter!.id);
  }

  for (const show of SHOWS) {
    const startsAt = new Date(now + show.day * DAY);
    const half = Math.round(show.capacity * 0.4);
    const event = await db.event.create({
      data: {
        slug: `demo-${show.slug}`,
        title: show.title,
        description: "Evento fictício, criado para apresentar o sistema.\nOpen format, estrutura completa e entrada com QR Code no celular.",
        venue: "Espaço Demonstração",
        city: "Belo Horizonte - MG",
        startsAt,
        // Só os futuros vão para o site; os passados alimentam o histórico do dashboard.
        published: show.day > 0,
        bannerId: await banner(show.slug),
        listEnabled: true,
        sectors: {
          create: {
            name: "Pista",
            lots: {
              create: [
                { name: "1º lote", position: 0, prices: { create: { category: "UNISSEX", priceCents: 5000, quantity: half } } },
                { name: "2º lote", position: 1, prices: { create: { category: "UNISSEX", priceCents: 7000, quantity: show.capacity - half } } },
              ],
            },
          },
        },
      },
      include: { sectors: { include: { lots: { orderBy: { position: "asc" }, include: { prices: true } } } } },
    });
    const sector = event.sectors[0];
    const [first, second] = sector.lots;

    // As vendas se concentram perto da data do evento.
    const end = Math.min(now - 3600_000, startsAt.getTime() - 3600_000);
    const open = startsAt.getTime() - 70 * DAY;
    const orders = [];
    const items = [];
    const tickets = [];
    const cash = [];
    const sold = { [first.id]: 0, [second.id]: 0 };
    let remaining = show.sold;
    while (remaining > 0) {
      const room = first.prices[0].quantity - sold[first.id];
      const quantity = Math.min(remaining, between(1, 4), room > 0 ? room : remaining);
      const lot = room > 0 ? first : second;
      const price = lot === first ? 5000 : 7000;
      const progress = sold[first.id] + sold[second.id];
      const at = new Date(open + (end - open) * Math.min(1, Math.sqrt((progress + random() * 12) / show.sold)));
      const orderId = id();
      const buyer = person();
      const category: TicketCategory = "UNISSEX";
      orders.push({
        id: orderId, code: id(), eventId: event.id, promoterId: random() < 0.45 ? pick(promoters) : null,
        buyerName: buyer, buyerCpf: "00000000000",
        buyerEmail: `${searchableName(buyer).replace(/ /g, ".")}@example.com`,
        buyerPhone: `3190000${String(between(0, 9999)).padStart(4, "0")}`,
        subtotalCents: price * quantity, totalCents: price * quantity, status: "PAID" as const, isTest: true, paidAt: at, createdAt: at,
      });
      items.push({ orderId, lotId: lot.id, priceId: lot.prices[0].id, category, quantity, unitPriceCents: price });
      for (let i = 0; i < quantity; i++) {
        const entered = show.day < 0 && random() < 0.86;
        tickets.push({
          code: id(), eventId: event.id, sectorId: sector.id, lotId: lot.id, orderId, category, holderName: buyer, isTest: true,
          createdAt: at, checkedInAt: entered ? new Date(startsAt.getTime() + between(0, 180) * 60_000) : null,
        });
      }
      cash.push({ eventId: event.id, type: "INCOME" as const, source: "ORDER" as const, category: "Ingressos", description: `Pedido de ${buyer}`, amountCents: price * quantity, method: "Teste", date: at, createdAt: at, isTest: true, orderId });
      sold[lot.id] += quantity;
      remaining -= quantity;
    }

    for (const [category, description, share] of [["Estrutura", "Som, luz e palco", 0.16], ["Segurança", "Equipe de segurança", 0.07], ["Atrações", "Cachê dos DJs", 0.2]] as const) {
      const date = new Date(Math.min(now - 7200_000, startsAt.getTime() - between(1, 12) * DAY));
      cash.push({ eventId: event.id, type: "EXPENSE" as const, source: "MANUAL" as const, category, description, amountCents: Math.round(show.sold * 6000 * share), method: "Pix", date, createdAt: date, isTest: true, orderId: null });
    }

    const used = new Set<string>();
    const guests = [];
    for (let i = 0; i < between(30, 80); i++) {
      const name = `${person()} ${i + 1}`;
      if (used.has(name)) continue;
      used.add(name);
      const createdAt = new Date(Math.min(now - 3600_000, startsAt.getTime() - between(1, 25) * DAY));
      guests.push({
        eventId: event.id, name, searchName: searchableName(name), promoterId: pick(promoters), createdAt,
        checkedInAt: show.day < 0 && random() < 0.6 ? new Date(startsAt.getTime() + between(0, 120) * 60_000) : null,
      });
    }

    await db.order.createMany({ data: orders });
    await db.orderItem.createMany({ data: items });
    await db.ticket.createMany({ data: tickets });
    await db.cashEntry.createMany({ data: cash });
    await db.guestListEntry.createMany({ data: guests });
    for (const lot of sector.lots) await db.lotPrice.update({ where: { id: lot.prices[0].id }, data: { sold: sold[lot.id] } });
  }
}

const action = process.argv[2];
if (action === "criar") {
  await create();
  console.log(`Demonstração criada: ${SHOWS.length} eventos fictícios no banco local.`);
} else if (action === "apagar") {
  console.log(`Demonstração apagada (${await remove()} eventos).`);
} else {
  console.log("Use: npm run demo:criar  ou  npm run demo:apagar");
}
await db.$disconnect();
