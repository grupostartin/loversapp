// Reúne tudo o que o dashboard do admin mostra. Só leitura.
// As somas e contagens são feitas pelo banco: o tempo não cresce com o número de ingressos.
import { change, dailySeries, yearSeries } from "./dashboard-math";
import { db } from "./db";

const DAY = 86_400_000;

interface Counts {
  total: number;
  current: number;
  previous: number;
  entered: number;
  enteredCurrent: number;
  enteredPrevious: number;
}

export async function dashboardData(now = new Date()) {
  // Datas em texto UTC com "::timestamp": as colunas guardam UTC sem fuso, e assim o fuso
  // do servidor não interfere.
  const end = now.toISOString();
  const d30 = new Date(now.getTime() - 30 * DAY).toISOString();
  const d60 = new Date(now.getTime() - 60 * DAY).toISOString();
  const since = new Date(now.getTime() - 400 * DAY).toISOString();

  const [salesByDay, paid, paidCurrent, paidPrevious, testOrder, cashByType, incomeCurrent, incomePrevious, [tickets], [guests], recent, upcoming, published, pending, byPromoter, refunds] =
    await Promise.all([
      // Um total por dia de Brasília (UTC-3); o meio-dia mantém a venda no mesmo dia nas contas.
      db.$queryRaw<{ at: Date; cents: number }[]>`
        SELECT date_trunc('day', COALESCE("paidAt", "createdAt") - interval '3 hours') + interval '15 hours' AS at,
               SUM("totalCents")::float8 AS cents
        FROM "Order"
        WHERE "status" = 'PAID' AND COALESCE("paidAt", "createdAt") >= ${since}::timestamp
        GROUP BY 1`,
      db.order.aggregate({ where: { status: "PAID" }, _sum: { totalCents: true }, _count: true }),
      db.order.count({ where: { status: "PAID", paidAt: { gt: new Date(d30), lte: now } } }),
      db.order.count({ where: { status: "PAID", paidAt: { gt: new Date(d60), lte: new Date(d30) } } }),
      db.order.findFirst({ where: { status: "PAID", isTest: true }, select: { id: true } }),
      db.cashEntry.groupBy({ by: ["type"], _sum: { amountCents: true } }),
      db.cashEntry.aggregate({ where: { type: "INCOME", date: { gt: new Date(d30), lte: now } }, _sum: { amountCents: true } }),
      db.cashEntry.aggregate({ where: { type: "INCOME", date: { gt: new Date(d60), lte: new Date(d30) } }, _sum: { amountCents: true } }),
      db.$queryRaw<Counts[]>`
        SELECT COUNT(*)::int AS total,
               COUNT(*) FILTER (WHERE "createdAt" > ${d30}::timestamp AND "createdAt" <= ${end}::timestamp)::int AS current,
               COUNT(*) FILTER (WHERE "createdAt" > ${d60}::timestamp AND "createdAt" <= ${d30}::timestamp)::int AS previous,
               COUNT("checkedInAt")::int AS entered,
               COUNT(*) FILTER (WHERE "checkedInAt" > ${d30}::timestamp AND "checkedInAt" <= ${end}::timestamp)::int AS "enteredCurrent",
               COUNT(*) FILTER (WHERE "checkedInAt" > ${d60}::timestamp AND "checkedInAt" <= ${d30}::timestamp)::int AS "enteredPrevious"
        FROM "Ticket" WHERE "status" = 'VALID'`,
      db.$queryRaw<Counts[]>`
        SELECT COUNT(*)::int AS total,
               COUNT(*) FILTER (WHERE "createdAt" > ${d30}::timestamp AND "createdAt" <= ${end}::timestamp)::int AS current,
               COUNT(*) FILTER (WHERE "createdAt" > ${d60}::timestamp AND "createdAt" <= ${d30}::timestamp)::int AS previous,
               COUNT("checkedInAt")::int AS entered,
               COUNT(*) FILTER (WHERE "checkedInAt" > ${d30}::timestamp AND "checkedInAt" <= ${end}::timestamp)::int AS "enteredCurrent",
               COUNT(*) FILTER (WHERE "checkedInAt" > ${d60}::timestamp AND "checkedInAt" <= ${d30}::timestamp)::int AS "enteredPrevious"
        FROM "GuestListEntry"`,
      db.order.findMany({
        orderBy: { createdAt: "desc" },
        take: 6,
        select: { id: true, buyerName: true, createdAt: true, status: true, totalCents: true, event: { select: { title: true } } },
      }),
      db.event.findMany({
        where: { startsAt: { gte: new Date(now.getTime() - 12 * 3600_000) } },
        orderBy: { startsAt: "asc" },
        take: 4,
        select: { id: true, title: true, startsAt: true, published: true, sectors: { select: { lots: { select: { sold: true, quantity: true } } } } },
      }),
      db.event.count({ where: { published: true } }),
      db.order.count({ where: { status: "PENDING" } }),
      db.order.groupBy({ by: ["promoterId"], where: { status: "PAID", promoterId: { not: null } }, _sum: { totalCents: true }, _count: true }),
      db.payment.count({ where: { status: "REFUND_PENDING" } }),
    ]);

  const top = byPromoter.sort((a, b) => (b._sum.totalCents ?? 0) - (a._sum.totalCents ?? 0)).slice(0, 6);
  const promoters = await db.promoter.findMany({
    where: { id: { in: top.map((row) => row.promoterId!) } },
    select: { id: true, user: { select: { name: true } } },
  });

  const sumOf = (type: "INCOME" | "EXPENSE") => cashByType.find((row) => row.type === type)?._sum.amountCents ?? 0;
  const income = sumOf("INCOME");
  const expense = sumOf("EXPENSE");
  const metric = (current: number, previous: number, total: number) => ({ value: current, change: change(current, previous), total });

  return {
    hasTest: Boolean(testOrder),
    cash: {
      income,
      expense,
      balance: income - expense,
      incomeChange: change(incomeCurrent._sum.amountCents ?? 0, incomePrevious._sum.amountCents ?? 0),
    },
    series: { week: dailySeries(salesByDay, 7, now), month: dailySeries(salesByDay, 30, now), year: yearSeries(salesByDay, now) },
    salesTotal: paid._sum.totalCents ?? 0,
    metrics: {
      tickets: metric(tickets.current, tickets.previous, tickets.total),
      orders: metric(paidCurrent, paidPrevious, paid._count),
      entries: metric(
        tickets.enteredCurrent + guests.enteredCurrent,
        tickets.enteredPrevious + guests.enteredPrevious,
        tickets.entered + guests.entered,
      ),
      guests: metric(guests.current, guests.previous, guests.total),
    },
    published,
    pending,
    refunds,
    recent: recent.map((order) => ({
      id: order.id,
      buyer: order.buyerName,
      event: order.event.title,
      at: order.createdAt,
      status: order.status,
      cents: order.totalCents,
    })),
    upcoming: upcoming.map((event) => {
      const lots = event.sectors.flatMap((sector) => sector.lots);
      return {
        id: event.id,
        title: event.title,
        startsAt: event.startsAt,
        published: event.published,
        sold: lots.reduce((sum, lot) => sum + lot.sold, 0),
        capacity: lots.reduce((sum, lot) => sum + lot.quantity, 0),
        daysLeft: Math.max(0, Math.ceil((event.startsAt.getTime() - now.getTime()) / DAY)),
      };
    }),
    ranking: top.map((row) => ({
      id: row.promoterId!,
      name: promoters.find((p) => p.id === row.promoterId)?.user.name ?? "Promotor",
      orders: row._count,
      cents: row._sum.totalCents ?? 0,
    })),
  };
}
