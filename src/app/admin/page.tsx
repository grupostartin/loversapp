import Link from "next/link";
import { Stat } from "@/components/PanelShell";
import { requireRole } from "@/lib/auth";
import { db } from "@/lib/db";
import { money } from "@/lib/format";

export default async function AdminHome() {
  await requireRole("ADMIN");
  const [sales, sold, entered, published, pending, byPromoter, promoters] = await Promise.all([
    db.order.aggregate({ where: { status: "PAID" }, _sum: { totalCents: true }, _count: true }),
    db.ticket.count({ where: { status: "VALID" } }),
    db.ticket.count({ where: { status: "VALID", checkedInAt: { not: null } } }),
    db.event.count({ where: { published: true } }),
    db.order.count({ where: { status: "PENDING" } }),
    db.order.groupBy({
      by: ["promoterId"],
      where: { status: "PAID", promoterId: { not: null } },
      _sum: { totalCents: true },
      _count: true,
    }),
    db.promoter.findMany({ include: { user: true } }),
  ]);
  const ranking = byPromoter.sort((a, b) => (b._sum.totalCents ?? 0) - (a._sum.totalCents ?? 0));

  return (
    <>
      <div className="row between">
        <h1>Visão geral</h1>
        <Link className="btn" href="/admin/eventos/novo">Novo evento</Link>
      </div>
      <div className="stats">
        <Stat label="Vendas pagas" value={money(sales._sum.totalCents ?? 0)} />
        <Stat label="Pedidos pagos" value={sales._count} />
        <Stat label="Ingressos válidos" value={sold} />
        <Stat label="Já entraram" value={entered} />
        <Stat label="Eventos publicados" value={published} />
        <Stat label="Pedidos pendentes" value={pending} />
      </div>
      <section className="card">
        <h2>Vendas por promotor</h2>
        {ranking.length === 0 ? (
          <p className="muted">Nenhuma venda por link de promotor ainda.</p>
        ) : (
          <table>
            <thead><tr><th>Promotor</th><th className="num">Pedidos</th><th className="num">Total</th></tr></thead>
            <tbody>
              {ranking.map((row) => (
                <tr key={row.promoterId}>
                  <td>{promoters.find((p) => p.id === row.promoterId)?.user.name}</td>
                  <td className="num">{row._count}</td>
                  <td className="num">{money(row._sum.totalCents ?? 0)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}
