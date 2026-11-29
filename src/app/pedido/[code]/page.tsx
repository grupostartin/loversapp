import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/ActionForm";
import { TicketCard } from "@/components/TicketCard";
import { requireAccount } from "@/lib/auth";
import { db } from "@/lib/db";
import { CATEGORY_LABEL, money, ORDER_STATUS_LABEL } from "@/lib/format";
import { testMode } from "@/lib/orders";
import { canSeeOrder } from "@/lib/rules";
import { couponAction, payAction } from "./actions";

export const metadata: Metadata = { title: "Seu pedido", robots: { index: false } };

export default async function OrderPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const user = await requireAccount(`/pedido/${code}`);
  const order = await db.order.findUnique({
    where: { code },
    include: {
      event: true,
      coupon: true,
      items: { include: { lot: { include: { sector: true } } } },
      tickets: { include: { sector: true }, orderBy: { createdAt: "asc" } },
    },
  });
  if (!order || !canSeeOrder(user, order)) notFound();

  return (
    <div className="container medium">
      <section className="card">
        <div className="row between">
          <h1 style={{ margin: 0 }}>{order.event.title}</h1>
          <span className={`badge ${order.status === "PAID" ? "ok" : order.status === "PENDING" ? "warn" : "brand"}`}>
            {ORDER_STATUS_LABEL[order.status]}
          </span>
        </div>
        <p className="muted">{order.buyerName}</p>
        {order.items.map((item) => (
          <div className="total-line" key={item.id}>
            <span>
              {item.quantity}x {item.lot.sector.name} - {item.lot.name} ({CATEGORY_LABEL[item.category]})
            </span>
            <span>{money(item.quantity * item.unitPriceCents)}</span>
          </div>
        ))}
        {order.discountCents > 0 && (
          <div className="total-line">
            <span>Cupom {order.coupon?.code}</span>
            <span>- {money(order.discountCents)}</span>
          </div>
        )}
        <div className="total-line big">
          <span>Total</span>
          <span>{money(order.totalCents)}</span>
        </div>
      </section>

      {order.status === "PENDING" && (
        <>
          <section className="card">
            <h2>Cupom de desconto</h2>
            <ActionForm action={couponAction.bind(null, order.code)}>
              {order.coupon ? (
                <div className="row between">
                  <span>
                    Cupom <strong>{order.coupon.code}</strong> aplicado.
                  </span>
                  <button className="btn secondary small" name="intent" value="remove">Remover</button>
                </div>
              ) : (
                <div className="row end">
                  <label style={{ flex: 1 }}>Código<input name="coupon" required style={{ textTransform: "uppercase" }} /></label>
                  <button className="btn secondary">Aplicar</button>
                </div>
              )}
            </ActionForm>
          </section>
          <section className="card">
            <h2>Pagamento</h2>
            {order.totalCents === 0 || testMode() ? (
              <ActionForm action={payAction.bind(null, order.code)}>
                <button className="btn block">
                  {order.totalCents === 0 ? "Emitir ingressos" : "Simular pagamento aprovado (teste)"}
                </button>
              </ActionForm>
            ) : (
              <p className="alert warn">O pagamento online estará disponível em breve.</p>
            )}
          </section>
        </>
      )}

      {order.tickets.length > 0 && (
        <>
          <p className="alert success">Seus ingressos ficam em &quot;Meus ingressos&quot;, na sua conta.</p>
          <div className="stack" style={{ marginTop: 16 }}>
            {order.tickets.map((ticket) => (
              <TicketCard key={ticket.id} ticket={ticket} buyerName={order.buyerName} eventTitle={order.event.title} eventDate={order.event.startsAt} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
