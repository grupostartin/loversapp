import Link from "next/link";
import { HeroScene } from "@/components/home/HeroScene";
import { HomeMotion } from "@/components/home/HomeMotion";
import { CalendarIcon, PinIcon } from "@/components/Icons";
import { db } from "@/lib/db";
import { dateParts, dateTime, eventDate, money } from "@/lib/format";
import { EVENT_HOURS, eventSituation, linesOnSale, SITUATION_LABEL } from "@/lib/rules";
import "./home.css";

/** Por quanto tempo um evento que passou continua aparecendo em "Eventos anteriores". */
const PAST_DAYS = 90;

async function siteEvents() {
  const now = new Date();
  const since = new Date(now.getTime() - PAST_DAYS * 86_400_000);
  const events = await db.event.findMany({
    where: { published: true, OR: [{ status: "POSTPONED" }, { startsAt: { gte: since } }, { salesEndAt: { gte: now } }] },
    orderBy: { startsAt: "asc" },
    include: { sectors: { include: { lots: { include: { prices: true } } } } },
  });
  const cards = events.map((event) => {
    const situation = eventSituation(event, now);
    // "A partir de": menor preço à venda agora, sem meia-entrada nem promoção (se só houver promoção, ela).
    const lines = event.sectors
      .flatMap((sector) => linesOnSale(sector.lots, sector.lotMode).map((sale) => sale.line))
      .filter((line) => line.category !== "MEIA");
    const single = lines.filter((line) => !line.name);
    const prices = (single.length ? single : lines).map((line) => line.priceCents);
    // Cancelado fica entre os próximos até a data que teria; depois vai para os anteriores.
    const over =
      situation === "FINISHED" ||
      (situation === "CANCELLED" && event.startsAt.getTime() + EVENT_HOURS * 3600_000 < now.getTime());
    return { ...event, situation, over, fromCents: prices.length ? Math.min(...prices) : null };
  });
  return {
    upcoming: cards.filter((event) => !event.over).sort((a, b) => Number(a.dateTbd) - Number(b.dateTbd)),
    past: cards.filter((event) => event.over).reverse().slice(0, 6),
  };
}

type EventCard = Awaited<ReturnType<typeof siteEvents>>["upcoming"][number];

function Show({ event }: { event: EventCard }) {
  const { day, month } = dateParts(event.startsAt);
  const open = event.situation === "OPEN";
  return (
    <Link href={`/evento/${event.slug}`} className={`show ${event.over ? "over" : ""}`}>
      <div className="show-cover">
        {event.bannerId && <img src={`/api/img/${event.bannerId}`} alt="" />}
        <div className="show-date">
          <strong>{event.dateTbd ? "?" : day}</strong>
          <span>{event.dateTbd ? "data" : month}</span>
        </div>
        {!open && <span className={`show-flag ${event.situation}`}>{SITUATION_LABEL[event.situation]}</span>}
      </div>
      <div className="show-body">
        <h3>{event.title}</h3>
        <p className="meta"><CalendarIcon />{eventDate(event)}</p>
        {(event.venue || event.city) && (
          <p className="meta"><PinIcon />{[event.venue, event.city].filter(Boolean).join(" · ")}</p>
        )}
        <div className="show-foot">
          <div className="show-price">
            {!open ? (
              <strong>{SITUATION_LABEL[event.situation]}</strong>
            ) : event.fromCents === null ? (
              <strong>Em breve</strong>
            ) : (
              <>
                <span>A partir de</span>
                <strong>{money(event.fromCents)}</strong>
              </>
            )}
          </div>
          <span className={`btn pill ${open ? "" : "quiet"}`}>{open ? "Comprar" : "Ver evento"}</span>
        </div>
      </div>
    </Link>
  );
}

/** Título em que cada palavra sobe de dentro de uma máscara. */
const Title = ({ plain, accent }: { plain: string; accent: string }) => {
  const words = [
    ...plain.split(" ").map((word) => ({ word, accent: false })),
    ...accent.split(" ").map((word) => ({ word, accent: true })),
  ];
  return (
    <h2 className="section-title" data-reveal="words">
      {words.map((item, index) => (
        <span key={index}>
          <span className="word">
            <span style={{ "--i": index } as React.CSSProperties}>
              {item.accent ? <em>{item.word}</em> : item.word}
            </span>
          </span>{" "}
        </span>
      ))}
    </h2>
  );
};

const stagger = (index: number) => ({ "--i": index }) as React.CSSProperties;

const MARQUEE = ["LoversApp", "Ingresso no celular", "Entrada com QR Code", "Sua noite começa aqui"];

export default async function Home() {
  const { upcoming, past } = await siteEvents();
  // A hero anuncia o próximo evento que dá para comprar.
  const next = upcoming.find((event) => event.situation === "OPEN");
  const target = next ? `/evento/${next.slug}` : "#eventos";

  return (
    <HomeMotion>
      <section className="hero">
        <HeroScene />
        <div className="hero-art">
          <div className="hero-art-in">
            {/* Quadro 0 do vídeo; a rolagem troca pelos demais quadros no canvas. */}
            <div className="hero-film">
              <picture>
                <source media="(max-width: 860px)" type="image/avif" srcSet="/hero/cupido-m.avif" />
                <source media="(max-width: 860px)" srcSet="/hero/cupido-m.webp" />
                <source type="image/avif" srcSet="/hero/cupido.avif" />
                <img
                  src="/hero/cupido.webp"
                  width={1600}
                  height={900}
                  alt="Cupido da LoversApp mirando uma flecha com um coração na ponta"
                  fetchPriority="high"
                />
              </picture>
              <canvas aria-hidden="true" />
            </div>
          </div>
        </div>
        <div className="hero-zoom">
          <p className="hero-eyebrow hero-fade">
            {next ? `${next.title} · ${dateTime(next.startsAt)}` : "Ingressos online"}
          </p>
          <h1 className="hero-title">
            <span className="hero-line soft"><span>Sinta a flechada,</span></span>
            <span className="hero-line"><span>viva a noite.</span></span>
          </h1>
          <p className="hero-text hero-fade">
            Garanta seu ingresso online em poucos cliques e entre só mostrando o QR Code no celular.
          </p>
          <div className="hero-action hero-fade">
            <Link href={target} className="hero-button">Garantir ingresso</Link>
          </div>
        </div>
      </section>
      {/* Rolagem em que a hero fica parada enquanto o cupido mira e atira. */}
      <div className="hero-runway" aria-hidden="true" />

      <div className="after-hero">
        {/* Caminho desenhado pela flecha; fica atrás dos cartões. */}
        <svg className="flight-line" aria-hidden="true">
          <path className="flight-ghost" />
          <path className="flight-drawn" />
        </svg>
        <img className="flight-arrow" alt="" aria-hidden="true" />

        <div className="marquee" aria-hidden="true">
          <div className="marquee-track">
            {[...MARQUEE, ...MARQUEE, ...MARQUEE, ...MARQUEE].map((text, index) => (
              <span key={index}>{text} ♥</span>
            ))}
          </div>
        </div>

        <section className="container section" id="eventos" data-flight="0.95">
          <Title plain="Próximos" accent="eventos" />
          {upcoming.length === 0 ? (
            <p className="card muted" data-reveal="up">Em breve, novos eventos por aqui.</p>
          ) : (
            <div className={`shows ${upcoming.length === 1 ? "single" : ""}`}>
              {upcoming.map((event, index) => (
                <div data-reveal="up" style={stagger(index % 3)} key={event.id}>
                  <Show event={event} />
                </div>
              ))}
            </div>
          )}
          {past.length > 0 && (
            <>
              <h3 className="past-title">Eventos anteriores</h3>
              <div className="shows">
                {past.map((event, index) => (
                  <div data-reveal="up" style={stagger(index % 3)} key={event.id}>
                    <Show event={event} />
                  </div>
                ))}
              </div>
            </>
          )}
        </section>

        <section className="showcase" data-flight="0.07">
          <p className="showcase-line one">Garanta o seu</p>
          <div className="showcase-ticket" aria-hidden="true">
            <div className="ticket-spin">
              <div className="ticket-3d">
                <small>LoversApp ♥</small>
                <div>
                  <b>{next?.title ?? "Sua próxima noite"}</b>
                  <small>{next ? dateTime(next.startsAt) : "Em breve"}</small>
                </div>
                <hr />
                <div>
                  <small>Ingresso</small>
                  <div className="barcode" />
                </div>
              </div>
            </div>
          </div>
          <p className="showcase-line two">A noite te espera</p>
        </section>

        <section className="container section" data-flight="0.94">
          <Title plain="Do clique" accent="à pista" />
          <div className="steps">
            {[
              ["1", "Escolha", "Selecione o evento, o setor e a quantidade de ingressos."],
              ["2", "Pague", "Informe seus dados, aplique o cupom e conclua o pedido."],
              ["3", "Entre", "Mostre o QR Code do seu ingresso na portaria."],
            ].map(([number, title, text], index) => (
              <div className="step" data-reveal="up" style={stagger(index)} key={number}>
                <b>{number}</b>
                <h3>{title}</h3>
                <p className="muted">{text}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="container finale">
          <div data-reveal="up">
            <Link href={target} className="finale-button" data-flight-target>
              Comprar ingresso
            </Link>
          </div>
          <p className="finale-title">Acertou em cheio.</p>
          <p className="muted">Sua próxima noite está a um clique.</p>
        </section>
      </div>
    </HomeMotion>
  );
}
