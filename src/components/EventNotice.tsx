import Link from "next/link";
import type { Event } from "@/generated/prisma/client";
import { eventDate } from "@/lib/format";

/** Aviso ao comprador quando o evento foi adiado ou cancelado. */
export function EventNotice({ event }: { event: Pick<Event, "status" | "statusNote" | "startsAt" | "dateTbd"> }) {
  if (event.status === "ACTIVE") return null;
  const cancelled = event.status === "CANCELLED";
  return (
    <div className={`alert ${cancelled ? "error" : "warn"}`} role="status">
      <strong>{cancelled ? "Evento cancelado." : "Evento adiado."}</strong>{" "}
      {cancelled
        ? "Quem comprou recebe de volta o valor pago, com a taxa do pagamento."
        : `${event.dateTbd ? "A nova data ainda será confirmada." : `Nova data: ${eventDate(event)}.`} Os ingressos continuam valendo.`}
      {event.statusNote && <p className="pre" style={{ margin: "8px 0 0" }}>{event.statusNote}</p>}
      <p style={{ margin: "8px 0 0" }}>
        <Link href="/reembolso"><u>Ver a política de reembolso</u></Link>
      </p>
    </div>
  );
}
