import Link from "next/link";
import { CountUp } from "@/components/dashboard/CountUp";
import { LiveIcon, type IconName } from "@/components/dashboard/LiveIcon";
import { OccupancyRings } from "@/components/dashboard/OccupancyRings";
import { RevenueChart } from "@/components/dashboard/RevenueChart";
import { TiltCard } from "@/components/dashboard/TiltCard";
import { requireRole } from "@/lib/auth";
import { dashboardData } from "@/lib/dashboard";
import { dateTime, money, ORDER_STATUS_LABEL } from "@/lib/format";

const order = (index: number) => ({ "--i": index }) as React.CSSProperties;

function Delta({ value, suffix }: { value: number | null; suffix: string }) {
  if (value === null) return <p className="delta none">Sem base para comparar {suffix}</p>;
  const up = value >= 0;
  // <div>, e não <p>: o ícone tem um <div> dentro, e o navegador fecharia o parágrafo antes dele.
  return (
    <div className={`delta ${up ? "good" : "bad"}`}>
      <LiveIcon name={up ? "up" : "down"} size={14} delay={900} />
      <b>{up ? "+" : "−"}{Math.abs(value).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%</b> {suffix}
    </div>
  );
}

const Empty = ({ children }: { children: string }) => <p className="empty">{children}</p>;

export default async function AdminHome() {
  const user = await requireRole("ADMIN");
  const data = await dashboardData();
  const { metrics, cash } = data;
  const best = data.ranking[0]?.cents ?? 0;

  // Nome, nome curto (celular), ícone, números, legenda do total e destino.
  const cards: [string, string, IconName, { value: number; change: number | null; total: number }, string, string][] = [
    ["Ingressos emitidos", "Ingressos", "ticket", metrics.tickets, "válidos no total", "/admin/eventos"],
    ["Pedidos pagos", "Pedidos", "money", metrics.orders, "no total", "/admin/caixa"],
    ["Entradas na portaria", "Portaria", "door", metrics.entries, "no total", "/portaria"],
    ["Nomes na lista", "Lista", "list", metrics.guests, "no total", "/admin/eventos"],
  ];
  // Faixa de resumo. As duas primeiras só aparecem no celular (no computador estão no cartão de saldo).
  const summary: [string, number, "money" | "int", IconName, string, boolean][] = [
    ["Total vendido", data.salesTotal, "money", "trendUp", "pedidos pagos", false],
    ["Entradas no caixa", cash.income, "money", "up", "tudo que entrou", true],
    ["Saídas no caixa", cash.expense, "money", "down", "tudo que saiu", true],
    ["Eventos publicados", data.published, "int", "calendar", "no site", false],
    ["Pedidos pendentes", data.pending, "int", "clock", "aguardando pagamento", false],
  ];

  return (
    <div className="dash">
      <header className="dash-hero">
        {/* A flecha do cupido cruza o topo de tempos em tempos. */}
        {/* A moldura corta a flecha na borda: no iPhone, algo passando da tela alarga a página toda. */}
        <div className="dash-sky" aria-hidden="true">
        <svg className="dash-arrow" viewBox="0 0 220 24">
          <path className="trail" d="M0 12h150" />
          <path className="shaft" d="M120 12h72" />
          <path className="feather" d="M128 12l-10-8 18 8-18 8z" />
          <path className="heart" d="M216 12c-5-2-9-4-12-8-3-3-9-2-9 3 0 2 1 4 3 5-2 1-3 3-3 5 0 5 6 6 9 3 3-4 7-6 12-8z" />
        </svg>
        </div>

        <div className="dash-welcome rise" style={order(0)}>
          <p>
            Acompanhe vendas, portaria e caixa dos seus eventos
            {data.hasTest && <span className="test-tag">inclui dados de teste</span>}
          </p>
          <h1>Bem-vindo de volta, {user.name.split(" ")[0]}!</h1>
          <div className="dash-actions">
            <Link href="/admin/eventos/novo" className="pill light" data-icon-host>
              <LiveIcon name="plus" /> Novo evento
            </Link>
            <Link href="/admin/caixa" className="pill light" data-icon-host>
              <LiveIcon name="wallet" delay={500} /> Lançar no caixa
            </Link>
          </div>
        </div>

        <div className="wallet-stack rise" style={order(1)}>
          <TiltCard className="wallet">
            <div className="wallet-top">
              <span><LiveIcon name="wallet" delay={700} /> Saldo do caixa</span>
              <span className="wallet-brand">Lovers<em>App</em></span>
            </div>
            <p className="wallet-value"><CountUp value={cash.balance} kind="money" /></p>
            <Delta value={cash.incomeChange} suffix="em receitas (30 dias)" />
            <dl>
              <div><dt>Entradas</dt><dd>{money(cash.income)}</dd></div>
              <div><dt>Saídas</dt><dd>{money(cash.expense)}</dd></div>
            </dl>
          </TiltCard>
        </div>
      </header>

      {data.refunds > 0 && (
        <Link href="/admin/caixa/pagamentos" className="alert warn dash-alert">
          {data.refunds === 1 ? "1 estorno pendente" : `${data.refunds} estornos pendentes`}. Toque para resolver.
        </Link>
      )}

      <div className="dash-main">
        <RevenueChart series={data.series} />
        <div className="kpis">
          <h2 className="mobile-title">Atividade <small>últimos 30 dias</small></h2>
          {cards.map(([label, short, icon, metric, totalLabel, href], index) => (
            <Link key={label} href={href} className="panel-card kpi rise" style={order(index + 2)} data-icon-host>
              <header>
                <h2><span className="wide-label">{label}</span><span className="short-label">{short}</span></h2>
                <LiveIcon name={icon} size={20} delay={600 + index * 160} />
              </header>
              <p className="kpi-value"><CountUp value={metric.value} /></p>
              <p className="kpi-sub">
                <span>em 30 dias</span>
                <span>{metric.total.toLocaleString("pt-BR")} {totalLabel}</span>
              </p>
              <Delta value={metric.change} suffix="vs. 30 dias antes" />
            </Link>
          ))}
        </div>
      </div>

      <div className="dash-row">
        <section className="panel-card sec-orders rise" style={order(6)}>
          <header className="card-head" data-icon-host>
            <h2><LiveIcon name="activity" /> Últimos pedidos</h2>
            <Link href="/admin/eventos">Ver eventos</Link>
          </header>
          {data.recent.length === 0 ? (
            <Empty>Nenhum pedido ainda.</Empty>
          ) : (
            <ul className="orders">
              {data.recent.map((item, index) => (
                <li key={item.id} style={order(index)}>
                  <span className="avatar" aria-hidden="true">{item.buyer.charAt(0).toUpperCase()}</span>
                  <div>
                    <strong>{item.buyer}</strong>
                    <small>{item.event} · {dateTime(item.at)}</small>
                  </div>
                  <span className={`status ${item.status}`}>{ORDER_STATUS_LABEL[item.status]}</span>
                  <b>{money(item.cents)}</b>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="panel-card sec-occupancy rise" style={order(7)}>
          <header className="card-head" data-icon-host>
            <h2><LiveIcon name="flame" /> Ocupação dos próximos eventos</h2>
          </header>
          {data.upcoming.length === 0 ? (
            <Empty>Nenhum evento futuro cadastrado.</Empty>
          ) : (
            <>
            <OccupancyRings events={data.upcoming} />
            <ul className="meters">
              {data.upcoming.map((event, index) => {
                const percent = event.capacity ? Math.round((event.sold / event.capacity) * 100) : 0;
                return (
                  <li key={event.id}>
                    <Link href={`/admin/eventos/${event.id}`}>
                      <div>
                        <strong>{event.title}</strong>
                        <b>{percent}%</b>
                      </div>
                      <div className="meter" role="img" aria-label={`${percent}% dos ingressos vendidos`}>
                        <i style={{ width: `${percent}%`, animationDelay: `${600 + index * 150}ms` }} />
                      </div>
                      <small>
                        {event.sold} de {event.capacity} ingressos · {event.daysLeft === 0 ? "é hoje" : `faltam ${event.daysLeft} dias`}
                        {!event.published && " · não publicado"}
                      </small>
                    </Link>
                  </li>
                );
              })}
            </ul>
            </>
          )}
        </section>
      </div>

      <div className="dash-row">
        <section className="panel-card sec-ranking rise" style={order(8)}>
          <header className="card-head" data-icon-host>
            <h2><LiveIcon name="team" /> Vendas por promotor</h2>
            <Link href="/admin/equipe/vendas">Ver relatório</Link>
          </header>
          {data.ranking.length === 0 ? (
            <Empty>Nenhuma venda por link de promotor ainda.</Empty>
          ) : (
            <ol className="ranking">
              {data.ranking.slice(0, 6).map((row, index) => (
                <li key={row.id}>
                  <span className="place">{index + 1}</span>
                  <div>
                    <div><strong>{row.name}</strong><b>{money(row.cents)}</b></div>
                    <div className="meter thin" aria-hidden="true">
                      <i style={{ width: `${best ? (row.cents / best) * 100 : 0}%`, animationDelay: `${700 + index * 120}ms` }} />
                    </div>
                    <small>{row.orders} {row.orders === 1 ? "pedido" : "pedidos"}</small>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </section>

        <div className="mini-stats">
          <h2 className="mobile-title">Resumo <small>deslize para o lado</small></h2>
          <div className="strip">
            {summary.map(([label, value, kind, icon, note, mobileOnly], index) => (
              <div key={label} className={`panel-card mini rise ${mobileOnly ? "only-mobile" : ""}`} style={order(2 + index)} data-icon-host>
                <span className="mini-icon"><LiveIcon name={icon} size={22} delay={500 + index * 160} /></span>
                <div>
                  <p><CountUp value={value} kind={kind} /></p>
                  <h2>{label}</h2>
                  <small>{note}</small>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
