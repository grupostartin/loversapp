import Link from "next/link";
import { PurgeDoorData } from "@/components/DoorData";
import { requireRole } from "@/lib/auth";
import { db } from "@/lib/db";
import { eventDate } from "@/lib/format";

export const metadata = { title: "Portaria" };

export default async function Door() {
  const user = await requireRole("ADMIN", "DOOR");
  const events = await db.event.findMany({
    where: { status: { not: "CANCELLED" }, startsAt: { gte: new Date(Date.now() - 36 * 3600_000) } },
    orderBy: { startsAt: "asc" },
  });
  return (
    <div className="container medium">
      {user.role === "ADMIN" && (
        <Link href="/admin" className="btn secondary back-link">← Voltar ao painel admin</Link>
      )}
      <PurgeDoorData keep={events.map((event) => event.id)} />
      <h1>Portaria</h1>
      <p className="muted">Abra o evento com internet antes de começar, para o celular baixar os dados do modo offline.</p>
      {events.length === 0 && <p className="card muted">Nenhum evento próximo.</p>}
      <div className="stack">
        {events.map((event) => (
          // <a> comum: a navegação completa permite que o modo offline guarde a página.
          <a key={event.id} href={`/portaria/${event.id}`} className="card row between">
            <span>
              <strong>{event.title}</strong>
              <br />
              <span className="muted small-text">{eventDate(event)}</span>
            </span>
            <span className="btn">Abrir portaria</span>
          </a>
        ))}
      </div>
    </div>
  );
}
