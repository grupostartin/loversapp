import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { db } from "@/lib/db";
import { dateTime } from "@/lib/format";

export default async function AdminEvents() {
  await requireRole("ADMIN");
  const events = await db.event.findMany({
    orderBy: { startsAt: "desc" },
    include: { _count: { select: { tickets: { where: { status: "VALID" } } } } },
  });
  return (
    <>
      <div className="row between">
        <h1>Eventos</h1>
        <Link className="btn" href="/admin/eventos/novo">Novo evento</Link>
      </div>
      <section className="card table-wrap">
        {events.length === 0 ? (
          <p className="muted">Nenhum evento cadastrado.</p>
        ) : (
          <table>
            <thead><tr><th>Evento</th><th>Data</th><th>Situação</th><th className="num">Ingressos</th><th /></tr></thead>
            <tbody>
              {events.map((event) => (
                <tr key={event.id}>
                  <td><strong>{event.title}</strong></td>
                  <td>{dateTime(event.startsAt)}</td>
                  <td>
                    <span className={`badge ${event.published ? "ok" : ""}`}>{event.published ? "Publicado" : "Rascunho"}</span>
                  </td>
                  <td className="num">{event._count.tickets}</td>
                  <td className="num"><Link className="btn secondary small" href={`/admin/eventos/${event.id}`}>Configurar</Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}
