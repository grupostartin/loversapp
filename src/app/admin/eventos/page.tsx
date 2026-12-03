import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { db } from "@/lib/db";
import { dateParts, eventDate, money } from "@/lib/format";
import { SITUATION_LABEL, ticketTotals } from "@/lib/rules";

export default async function AdminEvents({ searchParams }: { searchParams: Promise<{ ver?: string }> }) {
  await requireRole("ADMIN");
  const past = (await searchParams).ver === "encerrados";
  // Um evento só vira "encerrado" 12 horas depois do início.
  // Adiado continua entre os próximos até ser retomado ou cancelado.
  const limit = new Date(Date.now() - 12 * 3600_000);
  const upcomingWhere = { OR: [{ status: "POSTPONED" as const }, { startsAt: { gte: limit } }] };
  const endedWhere = { status: { not: "POSTPONED" as const }, startsAt: { lt: limit } };
  const [events, upcomingCount, pastCount, revenue] = await Promise.all([
    db.event.findMany({
      where: past ? endedWhere : upcomingWhere,
      orderBy: { startsAt: past ? "desc" : "asc" },
      include: {
        sectors: { select: { lots: { select: { prices: true } } } },
        _count: { select: { tickets: { where: { status: "VALID" } } } },
      },
    }),
    db.event.count({ where: upcomingWhere }),
    db.event.count({ where: endedWhere }),
    db.order.groupBy({ by: ["eventId"], where: { status: "PAID" }, _sum: { totalCents: true } }),
  ]);

  return (
    <>
      <div className="toolbar">
        <h1>Eventos</h1>
        <Link className="btn" href="/admin/eventos/novo">+ Novo evento</Link>
      </div>
      <nav className="chips" aria-label="Filtrar eventos">
        <Link href="/admin/eventos" aria-current={!past ? "page" : undefined}>Próximos <b>{upcomingCount}</b></Link>
        <Link href="/admin/eventos?ver=encerrados" aria-current={past ? "page" : undefined}>Encerrados <b>{pastCount}</b></Link>
      </nav>
      {events.length === 0 ? (
        <p className="card muted">{past ? "Nenhum evento encerrado." : "Nenhum evento próximo. Crie o primeiro."}</p>
      ) : (
        <ul className="event-cards">
          {events.map((event) => {
            const lots = event.sectors.flatMap((sector) => sector.lots);
            const { sold, capacity } = ticketTotals(lots);
            const percent = capacity ? Math.min(100, Math.round((sold / capacity) * 100)) : 0;
            const { day, month } = dateParts(event.startsAt);
            const total = revenue.find((row) => row.eventId === event.id)?._sum.totalCents ?? 0;
            return (
              <li key={event.id} className="event-card">
                <Link href={`/admin/eventos/${event.id}`} className="event-cover">
                  {event.bannerId && <img src={`/api/img/${event.bannerId}`} alt="" loading="lazy" />}
                  <span className="event-date"><strong>{day}</strong>{month}</span>
                  <span className={`badge ${event.status !== "ACTIVE" ? "warn" : event.published ? "ok" : ""}`}>
                    {event.status !== "ACTIVE" ? SITUATION_LABEL[event.status] : past ? "Encerrado" : event.published ? "Publicado" : "Rascunho"}
                  </span>
                </Link>
                <div className="event-body">
                  <h2>{event.title}</h2>
                  <p className="muted small-text">{eventDate(event)}{event.venue && ` · ${event.venue}`}</p>
                  <div className="meter" role="img" aria-label={`${percent}% dos ingressos vendidos`}>
                    <i style={{ width: `${percent}%` }} />
                  </div>
                  <dl>
                    <div><dt>Vendidos</dt><dd>{sold}{capacity ? ` / ${capacity}` : ""}</dd></div>
                    <div><dt>Ingressos válidos</dt><dd>{event._count.tickets}</dd></div>
                    <div><dt>Receita</dt><dd>{money(total)}</dd></div>
                  </dl>
                  <div className="event-actions">
                    <Link className="btn small" href={`/admin/eventos/${event.id}`}>Ingressos vendidos</Link>
                    <Link className="btn secondary small" href={`/admin/eventos/${event.id}?aba=lotes`}>Lotes e preços</Link>
                    <Link className="btn secondary small" href={`/admin/eventos/${event.id}?aba=dados`}>Editar</Link>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
