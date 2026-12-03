import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { EventNotice } from "@/components/EventNotice";
import { TicketCard } from "@/components/TicketCard";
import { requireAccount } from "@/lib/auth";
import { db } from "@/lib/db";
import { canSeeOrder } from "@/lib/rules";

export const metadata: Metadata = { title: "Ingresso", robots: { index: false } };

export default async function SingleTicket({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const ticket = await db.ticket.findUnique({
    where: { code },
    include: { sector: true, lot: true, event: true, order: { select: { buyerName: true, userId: true } } },
  });
  if (!ticket) notFound();
  // Ingresso comprado exige a conta. Cortesia não tem conta: abre pelo link que o admin envia.
  if (ticket.order && !canSeeOrder(await requireAccount(`/ingresso/${code}`), ticket.order)) notFound();
  return (
    <div className="container narrow">
      <EventNotice event={ticket.event} />
      <TicketCard ticket={ticket} buyerName={ticket.order?.buyerName} event={ticket.event} />
    </div>
  );
}
