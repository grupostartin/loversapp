import QRCode from "qrcode";
import { qrContent } from "@/lib/checkin";
import { CATEGORY_LABEL, dateTime } from "@/lib/format";

export async function TicketCard({
  ticket,
  buyerName,
  eventTitle,
  eventDate,
}: {
  ticket: {
    code: string;
    holderName: string;
    category: keyof typeof CATEGORY_LABEL;
    status: "VALID" | "CANCELLED";
    checkedInAt: Date | null;
    isTest: boolean;
    sector: { name: string };
    holderBirthDate: Date | null;
    holderCpf: string | null;
  };
  buyerName?: string;
  eventTitle: string;
  eventDate: Date;
}) {
  const image = await QRCode.toDataURL(qrContent(ticket.code), { width: 520, margin: 1, errorCorrectionLevel: "M" });
  return (
    <article className="card qr-ticket">
      <h3>{eventTitle}</h3>
      <p className="muted small-text">{dateTime(eventDate)}</p>
      <p>
        <strong>{ticket.holderName}</strong>
        <br />
        {ticket.sector.name} · {CATEGORY_LABEL[ticket.category]}
        {ticket.holderBirthDate && !ticket.holderCpf && buyerName && (
          <>
            <br />
            <span className="muted small-text">Comprado por {buyerName}</span>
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
          <img src={image} alt="QR Code do ingresso" />
          <p className="muted small-text">Mostre este QR Code na portaria. Ele vale para uma única entrada.</p>
        </>
      )}
    </article>
  );
}
