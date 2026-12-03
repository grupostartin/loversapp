import Link from "next/link";
import { ActionForm } from "@/components/ActionForm";
import { db } from "@/lib/db";
import { birthDay, dateTime, lineTitle, money, ORDER_STATUS_LABEL, whatsappLink } from "@/lib/format";
import { canWithdraw } from "@/lib/rules";
import { cancelOrderAction } from "../actions";

const PAGE = 100;

/** Quem comprou ingresso deste evento. Só o administrador chega aqui. */
export async function SoldTab({ eventId, query }: { eventId: string; query: string }) {
  const digits = query.replace(/\D/g, "");
  const where = {
    eventId,
    ...(query
      ? {
          OR: [
            { buyerName: { contains: query, mode: "insensitive" as const } },
            { buyerEmail: { contains: query, mode: "insensitive" as const } },
            ...(digits.length >= 4 ? [{ buyerPhone: { contains: digits } }] : []),
          ],
        }
      : {}),
  };
  const event = await db.event.findUniqueOrThrow({ where: { id: eventId }, select: { startsAt: true, status: true } });
  const [orders, found, paid, sold] = await Promise.all([
    db.order.findMany({
      where,
      include: {
        items: { include: { lot: { include: { sector: true } } } },
        tickets: { select: { id: true, holderName: true, holderBirthDate: true } },
        products: { orderBy: { name: "asc" } },
        promoter: { include: { user: { select: { name: true } } } },
      },
      orderBy: { createdAt: "desc" },
      take: PAGE,
    }),
    db.order.count({ where }),
    db.order.aggregate({ where: { eventId, status: "PAID" }, _sum: { totalCents: true }, _count: true }),
    db.ticket.count({ where: { eventId, status: "VALID", order: { status: "PAID" } } }),
  ]);

  return (
    <>
      <div className="sold-stats">
        <div><span>Ingressos vendidos</span><strong>{sold}</strong></div>
        <div><span>Pedidos pagos</span><strong>{paid._count}</strong></div>
        <div><span>Receita</span><strong>{money(paid._sum.totalCents ?? 0)}</strong></div>
      </div>
      <form className="search" role="search">
        <input type="hidden" name="aba" value="vendidos" />
        <input type="search" name="q" defaultValue={query} placeholder="Buscar por nome, e-mail ou telefone" aria-label="Buscar comprador" />
        <button className="btn">Buscar</button>
      </form>
      {orders.length === 0 ? (
        <p className="card muted">{query ? "Ninguém encontrado." : "Nenhuma venda ainda."}</p>
      ) : (
        <ul className="buyers">
          {orders.map((order) => (
            <li key={order.id}>
              <div className="buyer-top">
                <span className="avatar" aria-hidden="true">{order.buyerName.charAt(0).toUpperCase()}</span>
                <div>
                  <strong>{order.buyerName}</strong>
                  <small>{dateTime(order.createdAt)}{order.promoter && ` · via ${order.promoter.user.name}`}</small>
                </div>
                <span className={`status ${order.status}`}>
                  {ORDER_STATUS_LABEL[order.status]}{order.isTest && order.status === "PAID" ? " (teste)" : ""}
                </span>
              </div>
              <dl className="buyer-contact">
                <div><dt>E-mail</dt><dd><a href={`mailto:${order.buyerEmail}`}>{order.buyerEmail}</a></dd></div>
                <div>
                  <dt>WhatsApp</dt>
                  <dd><a className="btn secondary small" href={whatsappLink(order.buyerPhone)} target="_blank" rel="noreferrer">Abrir conversa</a></dd>
                </div>
              </dl>
              <p className="buyer-items">
                {[
                  ...order.items.map((item) => `${item.quantity}x ${item.lot.sector.name} · ${item.lot.name} · ${lineTitle(item)}`),
                  ...order.products.map((p) => `${p.quantity}x ${p.name}${p.deliveredAt ? " (entregue)" : ""}`),
                ].join(", ")}
              </p>
              {order.status === "PAID" && order.paidAt && event.status === "ACTIVE" && (
                <p className="muted small-text">
                  {canWithdraw(order.paidAt, event.startsAt)
                    ? "Dentro do prazo de desistência: se o comprador pedir, o reembolso é devido."
                    : "Fora do prazo de desistência da política de reembolso."}
                </p>
              )}
              {order.tickets.some((t) => t.holderBirthDate) && (
                <ul className="buyer-people">
                  {order.tickets.map((t) => (
                    <li key={t.id}>
                      {t.holderName}
                      {t.holderBirthDate && ` · nasc. ${birthDay(t.holderBirthDate)}`}
                    </li>
                  ))}
                </ul>
              )}
              <div className="buyer-bottom">
                <b>{money(order.totalCents)}</b>
                <div className="row">
                  <Link className="btn secondary small" href={`/pedido/${order.code}`}>Ver ingressos</Link>
                  {(order.status === "PAID" || order.status === "PENDING") && (
                    <ActionForm
                      action={cancelOrderAction.bind(null, eventId)}
                      confirm="Cancelar este pedido? Os ingressos deixam de valer. O Pix é devolvido pelo sistema; o cartão fica em Caixa > Pagamentos para você estornar."
                    >
                      <button className="btn secondary small" name="orderId" value={order.id}>Cancelar</button>
                    </ActionForm>
                  )}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
      {found > PAGE && <p className="muted small-text">Mostrando os {PAGE} mais recentes de {found}. Use a busca para achar os demais.</p>}
    </>
  );
}
