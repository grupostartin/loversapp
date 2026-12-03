import { notFound } from "next/navigation";
import { CalendarIcon, PinIcon } from "@/components/Icons";
import { currentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { CATEGORY_LABEL, dateTime, longDate, money } from "@/lib/format";
import { MAX_TICKETS_PER_ORDER, releaseExpired } from "@/lib/orders";
import { activeLot, listAmountDue, lotFree } from "@/lib/rules";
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

  const sectors: PickerSector[] = event.sectors.map((sector) => {
    const lot = activeLot(sector.lots, sector.lotMode);
    return {
      id: sector.id,
      name: sector.name,
      description: sector.description,
      lotName: lot?.name ?? null,
      remaining: lot ? lotFree(lot) : 0,
      prices: (lot?.prices ?? [])
        .sort((a, b) => a.category.localeCompare(b.category))
        .map((p) => ({ id: p.id, label: CATEGORY_LABEL[p.category], priceCents: p.priceCents })),
    };
  });
  const hasHalf = sectors.some((s) => s.prices.some((p) => p.label === CATEGORY_LABEL.MEIA));
  const afterLimit = listAmountDue(event, new Date(8.64e15));

  return (
    <div className="container">
      {!event.published && <p className="alert warn">Rascunho: só administradores veem esta página.</p>}
      <header className="event-hero">
        {event.bannerId && <img src={`/api/img/${event.bannerId}`} alt="" />}
        <div className="event-hero-text">
          <h1>{event.title}</h1>
          <p className="meta"><CalendarIcon />{longDate(event.startsAt)}</p>
        </div>
      </header>
      <div className="event-layout">
        <div>
          <div className="facts">
            <div className="fact">
              <CalendarIcon />
              <div><strong>Quando</strong><span>{dateTime(event.startsAt)}</span></div>
            </div>
            <div className="fact">
              <PinIcon />
              <div><strong>Onde</strong><span>{[event.venue, event.city].filter(Boolean).join(" · ") || "Em breve"}</span></div>
            </div>
          </div>
          <section className="card">
            <h2>Sobre o evento</h2>
            {event.description && <p className="pre">{event.description}</p>}
            {hasHalf && (
              <p className="alert warn">Meia-entrada: apresente na portaria o documento que comprova o benefício.</p>
            )}
            {event.listEnabled && event.listFreeUntil && (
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
        <TicketPicker slug={event.slug} sectors={sectors} max={MAX_TICKETS_PER_ORDER} />
      </div>
    </div>
  );
}
