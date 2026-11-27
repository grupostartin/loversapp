import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { TicketCard } from "@/components/TicketCard";
import { db } from "@/lib/db";

export const metadata: Metadata = { title: "Ingresso", robots: { index: false } };

export default async function SingleTicket({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const ticket = await db.ticket.findUnique({ where: { code }, include: { sector: true, event: true } });
  if (!ticket) notFound();
  return (
    <div className="container narrow">
      <TicketCard ticket={ticket} eventTitle={ticket.event.title} eventDate={ticket.event.startsAt} />
    </div>
  );
}
