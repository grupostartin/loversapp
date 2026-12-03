import { DownloadButton } from "@/components/ticket/DownloadButton";
import type { Event } from "@/generated/prisma/client";
import { CATEGORY_LABEL, dateTime } from "@/lib/format";
import { ticketArt, type PrintableTicket } from "@/lib/ticket-art";

export async function TicketCard({
  ticket,
  buyerName,
  event,
}: {
  ticket: PrintableTicket & { status: "VALID" | "CANCELLED"; checkedInAt: Date | null };
  buyerName?: string;
  event: Event;
}) {
  const art = await ticketArt(ticket, event, buyerName);
  return (
    <article className="card qr-ticket">
      <h3>{art.event}</h3>
      <p className="muted small-text">{art.when}</p>
      <p>
        <strong>{ticket.holderName}</strong>
        <br />
        {ticket.sector.name} · {CATEGORY_LABEL[ticket.category]}
        {art.boughtBy && (
          <>
            <br />
            <span className="muted small-text">Comprado por {art.boughtBy}</span>
          </>
        )}
      </p>
      {ticket.isTest && <span className="badge warn">Ingresso de teste</span>}
      {ticket.status === "CANCELLED" ? (
        <p className="alert error">Ingresso cancelado</p>
      ) : ticket.checkedInAt ? (
        <p className="alert warn">Utilizado em {dateTime(ticket.checkedInAt)}</p>
      ) : (
        <>
          <img src={art.qr} alt="QR Code do ingresso" />
          <p className="muted small-text">Mostre este QR Code na portaria. Ele vale para uma única entrada.</p>
          <DownloadButton tickets={[art]} label="Baixar ingresso (PDF)" />
        </>
      )}
    </article>
  );
}
