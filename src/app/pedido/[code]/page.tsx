import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/ActionForm";
import { EventNotice } from "@/components/EventNotice";
import { Celebration } from "@/components/ticket/Celebration";
import { DownloadButton } from "@/components/ticket/DownloadButton";
import { TicketCard } from "@/components/TicketCard";
import { requireAccount } from "@/lib/auth";
import { db } from "@/lib/db";
import { dateTime, lineTitle, money, ORDER_STATUS_LABEL } from "@/lib/format";
import { releaseExpired, testMode } from "@/lib/orders";
import { METHOD_LABEL } from "@/lib/payments";
import { canSeeOrder, canTestPayments, eventSituation, justPaid, RESERVATION_MINUTES } from "@/lib/rules";
import { ticketArt } from "@/lib/ticket-art";
import { checkAction, couponAction } from "./actions";
import { PaymentSection } from "./PaymentSection";
import { ReservationClock } from "./ReservationClock";

export const metadata: Metadata = { title: "Seu pedido", robots: { index: false } };

export default async function OrderPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const user = await requireAccount(`/pedido/${code}`);
  await releaseExpired();
  const order = await db.order.findUnique({
    where: { code },
    include: {
      event: true,
      coupon: true,
      items: { include: { lot: { include: { sector: true } } } },
      products: { orderBy: { name: "asc" } },
      tickets: { include: { sector: true, lot: true }, orderBy: { createdAt: "asc" } },
      payments: { orderBy: { createdAt: "desc" } },
    },
  });
  if (!order || !canSeeOrder(user, order)) notFound();

  const paid = order.payments.find((payment) => payment.status === "PAID");
  const productsOnly = order.items.length === 0;
  const moreProducts =
    order.status === "PAID" &&
    !productsOnly &&
    eventSituation(order.event) === "OPEN" &&
    (await db.product.count({ where: { eventId: order.eventId, active: true, priceCents: { gt: 0 } } })) > 0;
  const returned = order.payments.filter((payment) => payment.status === "REFUND_PENDING" || payment.status === "REFUNDED");
  const downloadable = await Promise.all(
    order.tickets
      .filter((ticket) => ticket.status === "VALID" && !ticket.checkedInAt)
      .map((ticket) => ticketArt(ticket, order.event, order.buyerName)),
  );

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
              {item.quantity}x {item.lot.sector.name} - {item.lot.name} · {lineTitle(item)}
            </span>
            <span>{money(item.quantity * item.unitPriceCents)}</span>
          </div>
        ))}
        {order.products.map((product) => (
          <div className="total-line" key={product.id}>
            <span>
              {product.quantity}x {product.name}
              {order.status === "PAID" && (
                <small className="muted">{product.deliveredAt ? ` · retirado em ${dateTime(product.deliveredAt)}` : " · a retirar"}</small>
              )}
            </span>
            <span>{money(product.quantity * product.unitPriceCents)}</span>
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
        {paid && (
          <p className="muted small-text">
            Pago no {METHOD_LABEL[paid.method]}: {money(paid.paidCents ?? paid.baseCents + paid.feeCents)} (com a taxa do pagamento).
          </p>
        )}
      </section>

      {returned.map((payment) => (
        <p className="alert warn" key={payment.id}>
          {payment.status === "REFUNDED"
            ? `${money(payment.paidCents ?? payment.baseCents + payment.feeCents)} foi devolvido em ${dateTime(payment.refundedAt!)}.`
            : `Recebemos ${money(payment.paidCents ?? payment.baseCents + payment.feeCents)} que será devolvido.`}{" "}
          Motivo: {payment.refundReason}.
        </p>
      ))}

      <EventNotice event={order.event} />

      {order.status === "PAID" && order.products.some((product) => !product.deliveredAt) && (
        <p className="alert success">
          {productsOnly ? "Pagamento confirmado. " : ""}Retire os produtos na portaria mostrando o QR Code de um ingresso seu
          deste evento. {productsOnly && <Link href="/meus-ingressos"><u>Ver meus ingressos</u></Link>}
        </p>
      )}
      {moreProducts && (
        <p><Link className="btn secondary block" href={`/evento/${order.event.slug}#produtos`}>Comprar produtos deste evento</Link></p>
      )}

      {order.status === "PENDING" && order.reservedUntil && order.event.status === "ACTIVE" && (
        <>
          <ReservationClock
            until={order.reservedUntil.toISOString()}
            watch={order.payments.some((payment) => payment.status === "PENDING")}
            label={productsOnly ? "Produtos reservados para você" : "Ingressos reservados para você"}
          />
          {!productsOnly && <section className="card">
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
          </section>}
          <PaymentSection
            code={order.code}
            totalCents={order.totalCents}
            payments={order.payments}
            allowed={!testMode() || canTestPayments(user.role, process.env.APP_URL)}
            held={productsOnly ? "os produtos" : "os ingressos"}
          />
        </>
      )}

      {order.status === "EXPIRED" && (
        <section className="card">
          <h2>A reserva acabou</h2>
          <p>
            Os {RESERVATION_MINUTES} minutos passaram: o código Pix deixou de valer e {productsOnly ? "os produtos" : "os ingressos"}{" "}
            voltaram para a venda.
          </p>
          <Link className="btn block" href={`/evento/${order.event.slug}${productsOnly ? "#produtos" : ""}`}>Escolher de novo</Link>
          {order.payments.some((payment) => payment.status === "EXPIRED") && (
            <ActionForm action={checkAction.bind(null, order.code)}>
              <p className="muted small-text" style={{ marginTop: 14 }}>
                Já pagou? Se o que você escolheu ainda estiver disponível, a compra é liberada. Se não, o valor é devolvido.
              </p>
              <button className="btn secondary block">Conferir meu pagamento</button>
            </ActionForm>
          )}
        </section>
      )}

      {downloadable.length > 0 && justPaid(order.status, order.paidAt) && (
        <Celebration orderCode={order.code} eventTitle={order.event.title} tickets={downloadable} />
      )}

      {order.tickets.length > 0 && (
        <>
          {order.status === "PAID" && <p className="alert success">Seus ingressos ficam em &quot;Meus ingressos&quot;, na sua conta.</p>}
          {downloadable.length > 1 && (
            <div className="download-all">
              <DownloadButton tickets={downloadable} label={`Baixar os ${downloadable.length} ingressos (PDF)`} />
            </div>
          )}
          <div className="stack" style={{ marginTop: 16 }}>
            {order.tickets.map((ticket) => (
              <TicketCard key={ticket.id} ticket={ticket} buyerName={order.buyerName} event={order.event} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
