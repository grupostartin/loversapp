// Anéis de ocupação (versão do celular): um anel por evento, com a legenda e os números
// embaixo, para a cor nunca ser a única forma de identificar.
import Link from "next/link";

interface Item {
  id: string;
  title: string;
  sold: number;
  capacity: number;
}

// Conferidas para daltonismo e contraste sobre o cartão escuro.
const COLORS = ["#e50914", "#c98500", "#d55181"];
const RADII = [86, 68, 50];

export function OccupancyRings({ events }: { events: Item[] }) {
  const shown = events.slice(0, 3);
  const total = shown.reduce((sum, event) => sum + event.sold, 0);
  const percent = (event: Item) => (event.capacity ? Math.min(100, (event.sold / event.capacity) * 100) : 0);

  return (
    <div className="rings">
      <svg viewBox="0 0 200 200" role="img" aria-label={shown.map((e) => `${e.title}: ${Math.round(percent(e))}% vendidos`).join(". ")}>
        {shown.map((event, index) => (
          <g key={event.id} transform="rotate(-90 100 100)">
            <circle className="track" cx="100" cy="100" r={RADII[index]} />
            <circle
              className="value"
              cx="100"
              cy="100"
              r={RADII[index]}
              pathLength="100"
              stroke={COLORS[index]}
              style={{ "--fill": Math.max(percent(event), 1.5), animationDelay: `${500 + index * 180}ms` } as React.CSSProperties}
            />
          </g>
        ))}
        <text className="big" x="100" y="98">{total.toLocaleString("pt-BR")}</text>
        <text className="small" x="100" y="117">ingressos</text>
      </svg>
      <ul>
        {shown.map((event, index) => (
          <li key={event.id}>
            <Link href={`/admin/eventos/${event.id}`}>
              <span><i style={{ background: COLORS[index] }} />{event.title.replace("[Demo] ", "")}</span>
              <b>{Math.round(percent(event))}%</b>
              <small>{event.sold} de {event.capacity}</small>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
