import Link from "next/link";
import { HeroScene } from "@/components/home/HeroScene";
import { HomeMotion } from "@/components/home/HomeMotion";
import { CalendarIcon, PinIcon } from "@/components/Icons";
import { db } from "@/lib/db";
import { dateParts, dateTime, money } from "@/lib/format";
import { activeLot } from "@/lib/rules";
import "./home.css";

async function upcomingEvents() {
  // Eventos continuam visíveis até 12 horas depois do início.
  const events = await db.event.findMany({
    where: { published: true, startsAt: { gte: new Date(Date.now() - 12 * 3600_000) } },
    orderBy: { startsAt: "asc" },
    include: { sectors: { include: { lots: { include: { prices: true } } } } },
  });
  return events.map((event) => {
    // "A partir de": menor preço entre os lotes à venda agora, sem contar meia-entrada.
    const prices = event.sectors.flatMap((sector) =>
      (activeLot(sector.lots, sector.lotMode)?.prices ?? [])
        .filter((p) => p.category !== "MEIA")
        .map((p) => p.priceCents),
    );
    return { ...event, fromCents: prices.length ? Math.min(...prices) : null };
  });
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
  const events = await upcomingEvents();
  const next = events[0];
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
          {events.length === 0 ? (
            <p className="card muted" data-reveal="up">Em breve, novos eventos por aqui.</p>
          ) : (
            <div className={`shows ${events.length === 1 ? "single" : ""}`}>
              {events.map((event, index) => {
                const { day, month } = dateParts(event.startsAt);
                return (
                  <div data-reveal="up" style={stagger(index % 3)} key={event.id}>
                    <Link href={`/evento/${event.slug}`} className="show">
                      <div className="show-cover">
                        {event.bannerId && <img src={`/api/img/${event.bannerId}`} alt="" />}
                        <div className="show-date">
                          <strong>{day}</strong>
                          <span>{month}</span>
                        </div>
                      </div>
                      <div className="show-body">
                        <h3>{event.title}</h3>
                        <p className="meta"><CalendarIcon />{dateTime(event.startsAt)}</p>
                        {(event.venue || event.city) && (
                          <p className="meta"><PinIcon />{[event.venue, event.city].filter(Boolean).join(" · ")}</p>
                        )}
                        <div className="show-foot">
                          <div className="show-price">
                            {event.fromCents === null ? (
                              <strong>Em breve</strong>
                            ) : (
                              <>
                                <span>A partir de</span>
                                <strong>{money(event.fromCents)}</strong>
                              </>
                            )}
                          </div>
                          <span className="btn pill">Comprar</span>
                        </div>
                      </div>
                    </Link>
                  </div>
                );
              })}
            </div>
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
