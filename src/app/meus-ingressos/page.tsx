import Link from "next/link";
import { currentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { dateTime, ORDER_STATUS_LABEL } from "@/lib/format";
import { SearchForm } from "./SearchForm";

export const metadata = { title: "Meus ingressos" };

export default async function MyTickets() {
  const user = await currentUser();
  // Só mostramos pedidos feitos com o login ativo: ligar pedidos pelo e-mail sem verificá-lo
  // deixaria qualquer pessoa criar conta com o e-mail alheio e ver os ingressos.
  const orders =
    user?.role === "CUSTOMER"
      ? await db.order.findMany({ where: { userId: user.id }, include: { event: true }, orderBy: { createdAt: "desc" } })
      : null;

  return (
    <div className="container medium">
      {orders && (
        <section className="card">
          <h1>Meus ingressos</h1>
          {orders.length === 0 && <p className="muted">Você ainda não fez compras com esta conta.</p>}
          {orders.map((order) => (
            <Link key={order.id} href={`/pedido/${order.code}`} className="ticket-line">
              <span>
                <strong>{order.event.title}</strong>
                <br />
                <span className="muted small-text">
                  {dateTime(order.event.startsAt)} · {ORDER_STATUS_LABEL[order.status]}
                </span>
              </span>
              <span className="btn small">Abrir</span>
            </Link>
          ))}
        </section>
      )}
      <section className="card">
        <h2>Consultar compra sem conta</h2>
        <SearchForm />
      </section>
    </div>
  );
}
