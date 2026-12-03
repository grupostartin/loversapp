// Vendas de cada promotor, para o administrador. Só pedidos pagos: o cancelado sai da conta.
import { db } from "./db";

export async function promoterReport(eventId?: string) {
  const [promoters, orders] = await Promise.all([
    db.promoter.findMany({ include: { user: { select: { name: true, active: true } } } }),
    db.order.findMany({
      where: { status: "PAID", promoterId: { not: null }, ...(eventId ? { eventId } : {}) },
      include: { event: { select: { title: true } }, items: { select: { quantity: true, people: true } } },
      orderBy: [{ paidAt: "desc" }, { createdAt: "desc" }],
    }),
  ]);

  const rows = promoters.map((promoter) => {
    const sales = orders
      .filter((order) => order.promoterId === promoter.id)
      .map((order) => ({
        id: order.id,
        code: order.code,
        buyer: order.buyerName,
        phone: order.buyerPhone,
        event: order.event.title,
        at: order.paidAt ?? order.createdAt,
        // Ingressos são pessoas: uma promoção de 2 conta 2.
        tickets: order.items.reduce((total, item) => total + item.quantity * item.people, 0),
        cents: order.totalCents,
        test: order.isTest,
      }));
    return {
      id: promoter.id,
      name: promoter.user.name,
      active: promoter.user.active,
      slug: promoter.slug,
      sales,
      tickets: sales.reduce((total, sale) => total + sale.tickets, 0),
      cents: sales.reduce((total, sale) => total + sale.cents, 0),
    };
  });
  rows.sort((a, b) => b.cents - a.cents || b.tickets - a.tickets || a.name.localeCompare(b.name, "pt-BR"));

  return {
    rows,
    tickets: rows.reduce((total, row) => total + row.tickets, 0),
    orders: orders.length,
    cents: rows.reduce((total, row) => total + row.cents, 0),
    tests: orders.filter((order) => order.isTest).length,
  };
}
