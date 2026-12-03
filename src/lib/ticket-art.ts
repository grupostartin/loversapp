import QRCode from "qrcode";
import type { TicketArt } from "@/components/ticket/draw";
import type { Event, TicketCategory } from "@/generated/prisma/client";
import { qrContent } from "./checkin";
import { CATEGORY_LABEL, dateTime } from "./format";

export interface PrintableTicket {
  id: string;
  code: string;
  orderId: string | null;
  holderName: string;
  holderBirthDate: Date | null;
  holderCpf: string | null;
  category: TicketCategory;
  isTest: boolean;
  sector: { name: string };
  lot: { name: string } | null;
}

const fileSlug = (text: string) =>
  text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);

/** O que vai desenhado no ingresso. CPF e nascimento ficam de fora: o arquivo é repassado. */
export async function ticketArt(
  ticket: PrintableTicket,
  event: Pick<Event, "slug" | "title" | "startsAt" | "dateTbd" | "venue" | "city" | "bannerId">,
  buyerName?: string,
): Promise<TicketArt> {
  const companion = ticket.holderBirthDate && !ticket.holderCpf;
  return {
    number: ticket.id.slice(-6).toUpperCase(),
    event: event.title,
    when: event.dateTbd ? "Nova data a confirmar" : dateTime(event.startsAt),
    place: [event.venue, event.city].filter(Boolean).join(" · "),
    holder: ticket.holderName,
    boughtBy: companion && buyerName ? buyerName : "",
    sector: ticket.sector.name,
    type: CATEGORY_LABEL[ticket.category],
    lot: ticket.orderId ? (ticket.lot?.name ?? "-") : "Cortesia",
    qr: await QRCode.toDataURL(qrContent(ticket.code), { width: 640, margin: 1, errorCorrectionLevel: "M" }),
    banner: event.bannerId ? `/api/img/${event.bannerId}` : "",
    test: ticket.isTest,
    slug: event.slug,
    fileName: `ingresso-${event.slug}-${fileSlug(ticket.holderName)}.pdf`,
  };
}
