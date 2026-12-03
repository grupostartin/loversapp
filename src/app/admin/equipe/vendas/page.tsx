import Link from "next/link";
import { CopyLink } from "@/components/CopyButton";
import { Modal } from "@/components/Modal";
import { requireRole } from "@/lib/auth";
import { db } from "@/lib/db";
import { dateTime, money, phone } from "@/lib/format";
import { promoterReport } from "@/lib/promoter-report";
import { appUrl } from "@/lib/url";

export const metadata = { title: "Vendas por promotor" };

const PAGE = 100;
const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

export default async function PromoterSales({ searchParams }: { searchParams: Promise<{ evento?: string; promotor?: string }> }) {
  await requireRole("ADMIN");
  const { evento = "", promotor = "" } = await searchParams;
  const [events, base] = await Promise.all([
    db.event.findMany({ orderBy: { startsAt: "desc" }, select: { id: true, title: true, slug: true } }),
    appUrl(),
  ]);
  const event = events.find((item) => item.id === evento);
  const report = await promoterReport(event?.id);

  return (
    <>
      <div className="toolbar">
        <h1>Vendas por promotor</h1>
        <Link className="btn secondary" href="/admin/equipe">← Equipe</Link>
      </div>
      <div className="row actions-row">
        <Modal label={event ? "Trocar evento" : "Filtrar por evento"} title="Filtrar por evento" className="btn secondary small">
          {/* A chave remonta o campo quando o filtro muda sem recarregar a página. */}
          <form key={evento}>
            <label>
              Evento
              <select name="evento" defaultValue={event?.id ?? ""}>
                <option value="">Todos os eventos</option>
                {events.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
              </select>
            </label>
            <div className="form-actions"><button className="btn">Aplicar filtro</button></div>
          </form>
        </Modal>
        {event && <Link className="btn secondary small" href="/admin/equipe/vendas">Limpar filtro</Link>}
      </div>
      <p className="muted small-text">
        {event ? <>Evento: <strong>{event.title}</strong>.</> : "Todos os eventos."} Só pedidos pagos.
        {report.tests > 0 && ` Inclui ${plural(report.tests, "pedido de teste", "pedidos de teste")}.`}
      </p>

      <div className="sold-stats">
        <div><span>Ingressos</span><strong>{report.tickets}</strong></div>
        <div><span>Pedidos pagos</span><strong>{report.orders}</strong></div>
        <div><span>Total vendido</span><strong>{money(report.cents)}</strong></div>
      </div>

      {report.rows.length === 0 && <p className="card muted">Nenhum promotor cadastrado. Cadastre em Equipe.</p>}
      <div className="promoters">
        {report.rows.map((row) => (
          <details key={`${row.id}-${evento}`} id={`p-${row.id}`} className="card promoter" open={row.id === promotor}>
            <summary>
              <span className="avatar" aria-hidden="true">{row.name.charAt(0).toUpperCase()}</span>
              <span>
                <strong>{row.name}</strong>
                <small>
                  {plural(row.tickets, "ingresso", "ingressos")} · {plural(row.sales.length, "pedido", "pedidos")}
                  {!row.active && " · desativado"}
                </small>
              </span>
              <b>{money(row.cents)}</b>
            </summary>
            <CopyLink url={`${base}/p/${row.slug}${event ? `?evento=${event.slug}` : ""}`} />
            {row.sales.length === 0 ? (
              <p className="muted">{event ? "Nenhuma venda neste evento." : "Nenhuma venda ainda."}</p>
            ) : (
              <ul className="sales">
                {row.sales.slice(0, PAGE).map((sale) => (
                  <li key={sale.id}>
                    <div>
                      <strong>{sale.buyer}</strong>
                      {sale.test && <span className="badge warn">teste</span>}
                      <small>
                        {dateTime(sale.at)} · {plural(sale.tickets, "ingresso", "ingressos")}
                        {!event && ` · ${sale.event}`}
                      </small>
                      <small>
                        <a href={`https://wa.me/55${sale.phone}`} target="_blank" rel="noreferrer">{phone(sale.phone)}</a>
                        {" · "}
                        <Link href={`/pedido/${sale.code}`}>Ver pedido</Link>
                      </small>
                    </div>
                    <b>{money(sale.cents)}</b>
                  </li>
                ))}
              </ul>
            )}
            {row.sales.length > PAGE && (
              <p className="muted small-text">Mostrando os {PAGE} mais recentes de {row.sales.length}. Os totais contam todos.</p>
            )}
          </details>
        ))}
      </div>
    </>
  );
}
