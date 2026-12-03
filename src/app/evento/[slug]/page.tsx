import { notFound } from "next/navigation";
import { EventNotice } from "@/components/EventNotice";
import { CalendarIcon, PinIcon } from "@/components/Icons";
import { currentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { dateTime, eventDate, lineDetail, lineLabel, longDate, money } from "@/lib/format";
import { MAX_TICKETS_PER_ORDER, releaseExpired } from "@/lib/orders";
import { eventSituation, lineFree, linesOnSale, listAmountDue, salesProblem, SITUATION_LABEL } from "@/lib/rules";
import { TicketPicker, type PickerSector } from "./TicketPicker";

export default async function EventPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  await releaseExpired();
  const event = await db.event.findUnique({
    where: { slug },
    include: {
      images: { orderBy: { position: "asc" } },
      sectors: { orderBy: { position: "asc" }, include: { lots: { include: { prices: true } } } },
    },
  });
  const user = await currentUser();
  if (!event || (!event.published && user?.role !== "ADMIN")) notFound();

  const sales = event.sectors.map((sector) => ({
    sector,
    // Ingressos comuns primeiro, promoções depois.
    onSale: linesOnSale(sector.lots, sector.lotMode).sort(
      (a, b) => Number(Boolean(a.line.name)) - Number(Boolean(b.line.name)) || a.line.position - b.line.position,
    ),
  }));
  const sectors: PickerSector[] = sales.map(({ sector, onSale }) => {
    const lots = [...new Set(onSale.map((sale) => sale.lot.name))];
    return {
      id: sector.id,
      name: sector.name,
      description: sector.description,
      // Quando cada ingresso está em um lote diferente, o nome do lote vai na linha.
      lotName: lots.length === 1 ? lots[0] : null,
      lines: onSale.map(({ lot, line }) => ({
        id: line.id,
        label: lineLabel(line),
        detail: [lineDetail(line), lots.length > 1 && lot.name].filter(Boolean).join(" · "),
        priceCents: line.priceCents,
        people: line.people,
        free: lineFree(line),
        promo: Boolean(line.name),
        half: line.category === "MEIA",
      })),
    };
  });
  const hasHalf = sectors.some((s) => s.lines.some((line) => line.half));
  const afterLimit = listAmountDue(event, new Date(8.64e15));
  const situation = eventSituation(event);

  return (
    <div className="container event-page">
      {!event.published && <p className="alert warn">Rascunho: só administradores veem esta página.</p>}
      <header className="event-hero">
        {event.bannerId && <img src={`/api/img/${event.bannerId}`} alt="" />}
        <div className="event-hero-text">
          <h1>{event.title}</h1>
          <p className="meta"><CalendarIcon />{event.dateTbd ? eventDate(event) : longDate(event.startsAt)}</p>
        </div>
      </header>
      <EventNotice event={event} />
      {/* Ordem da página: banner, dados do evento, ingressos e só depois as informações. */}
      <div className="event-layout">
        <div className="facts">
          <div className="fact">
            <CalendarIcon />
            <div><strong>Quando</strong><span>{eventDate(event)}</span></div>
          </div>
          <div className="fact">
            <PinIcon />
            <div><strong>Onde</strong><span>{[event.venue, event.city].filter(Boolean).join(" · ") || "Em breve"}</span></div>
          </div>
        </div>
        {situation === "OPEN" ? (
          <TicketPicker slug={event.slug} sectors={sectors} max={MAX_TICKETS_PER_ORDER} />
        ) : (
          <section className="card picker" id="ingressos">
            <h2>{SITUATION_LABEL[situation]}</h2>
            <p className="muted">{salesProblem(event)}</p>
          </section>
        )}
        <div>
          <section className="card">
            <h2>Sobre o evento</h2>
            {event.description && <p className="pre">{event.description}</p>}
            {hasHalf && (
              <p className="alert warn">Meia-entrada: apresente na portaria o documento que comprova o benefício.</p>
            )}
            {situation !== "CANCELLED" && event.listEnabled && event.listFreeUntil && (
              <p className="muted small-text">
                Nomes na lista entram grátis até {dateTime(event.listFreeUntil)}. Depois disso, pagam {money(afterLimit)} na
                portaria.
              </p>
            )}
          </section>
          {event.images.length > 0 && (
            <section className="card">
              <h2>Produtos do evento</h2>
              <div className="gallery">
                {event.images.map((image) => (
                  <figure key={image.id}>
                    <img src={`/api/img/${image.imageId}`} alt={image.caption || "Produto do evento"} />
                    {image.caption && <figcaption>{image.caption}</figcaption>}
                  </figure>
                ))}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
