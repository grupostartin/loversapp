import Link from "next/link";
import { requireAccount } from "@/lib/auth";
import { db } from "@/lib/db";
import { eventDate, ORDER_STATUS_LABEL } from "@/lib/format";
import { SITUATION_LABEL } from "@/lib/rules";

export const metadata = { title: "Meus ingressos" };

export default async function MyTickets() {
  const user = await requireAccount("/meus-ingressos");
  // Só pedidos feitos com esta conta: ligar pedidos pelo e-mail sem verificá-lo
  // deixaria qualquer pessoa criar conta com o e-mail alheio e ver os ingressos.
  const orders = await db.order.findMany({
    where: { userId: user.id },
    include: { event: true, products: true },
    orderBy: { createdAt: "desc" },
  });

  return (
    <div className="container medium">
      <section className="card">
        <div className="row between">
          <h1>Meus ingressos</h1>
          <Link href="/minha-conta" className="btn secondary small">Minha conta</Link>
        </div>
        {orders.length === 0 && <p className="muted">Você ainda não fez compras com esta conta.</p>}
        {orders.map((order) => (
          <Link key={order.id} href={`/pedido/${order.code}`} className="ticket-line">
            <span>
              <strong>{order.event.title}</strong>
              <br />
              <span className="muted small-text">
                {eventDate(order.event)} · {ORDER_STATUS_LABEL[order.status]}
                {order.event.status !== "ACTIVE" && ` · Evento ${SITUATION_LABEL[order.event.status].toLowerCase()}`}
              </span>
              {order.products.length > 0 && (
                <>
                  <br />
                  <span className="muted small-text">
                    Produtos: {order.products.map((p) => `${p.quantity}x ${p.name}${p.deliveredAt ? " (retirado)" : ""}`).join(", ")}
                  </span>
                </>
              )}
            </span>
            <span className="btn small">Abrir</span>
          </Link>
        ))}
      </section>
    </div>
  );
}
