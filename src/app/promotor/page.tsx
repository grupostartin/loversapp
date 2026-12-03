import { CopyLink } from "@/components/CopyButton";
import { Stat } from "@/components/PanelShell";
import { requirePromoter } from "@/lib/auth";
import { db } from "@/lib/db";
import { dateTime, money } from "@/lib/format";
import { eventSituation } from "@/lib/rules";
import { appUrl } from "@/lib/url";

export default async function PromoterHome() {
  const { user, promoter } = await requirePromoter();
  const [orders, events, base] = await Promise.all([
    db.order.findMany({
      where: { promoterId: promoter.id, status: "PAID" },
      include: { event: true, items: true },
      orderBy: { paidAt: "desc" },
    }),
    db.event
      .findMany({ where: { published: true, status: "ACTIVE" }, orderBy: { startsAt: "asc" } })
      .then((list) => list.filter((event) => eventSituation(event) === "OPEN")),
    appUrl(),
  ]);
  const count = (list: typeof orders) => list.reduce((s, o) => s + o.items.reduce((n, i) => n + i.quantity * i.people, 0), 0);
  const total = orders.reduce((s, o) => s + o.totalCents, 0);
  const link = `${base}/p/${promoter.slug}`;

  return (
    <>
      <h1>Olá, {user.name.split(" ")[0]}</h1>
      <div className="stats">
        <Stat label="Ingressos vendidos" value={count(orders)} />
        <Stat label="Pedidos pagos" value={orders.length} />
        <Stat label="Total vendido" value={money(total)} />
      </div>
      <section className="card">
        <h2>Seu link único</h2>
        <p className="muted small-text">
          Compras feitas depois de abrir seu link contam para você por 30 dias, no mesmo aparelho.
        </p>
        <CopyLink url={link} />
        {events.map((event) => {
          const mine = orders.filter((o) => o.eventId === event.id);
          return (
            <div key={event.id} style={{ marginTop: 18 }}>
              <p style={{ marginBottom: 6 }}>
                <strong>{event.title}</strong>{" "}
                <span className="muted small-text">{dateTime(event.startsAt)} · {count(mine)} ingresso(s) seu(s)</span>
              </p>
              <CopyLink url={`${link}?evento=${event.slug}`} />
            </div>
          );
        })}
      </section>
      <section className="card table-wrap">
        <h2>Vendas pelo seu link</h2>
        {orders.length === 0 ? (
          <p className="muted">Nenhuma venda ainda. Compartilhe seu link.</p>
        ) : (
          <table className="stack-table">
            <thead><tr><th>Data</th><th>Comprador</th><th>Evento</th><th className="num">Qtd</th><th className="num">Total</th></tr></thead>
            <tbody>
              {orders.map((order) => (
                <tr key={order.id}>
                  <td data-label="Data">{dateTime(order.paidAt!)}</td>
                  <td data-label="Comprador">{order.buyerName} {order.isTest && <span className="badge warn">teste</span>}</td>
                  <td data-label="Evento">{order.event.title}</td>
                  <td data-label="Qtd" className="num">{count([order])}</td>
                  <td data-label="Total" className="num">{money(order.totalCents)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}
