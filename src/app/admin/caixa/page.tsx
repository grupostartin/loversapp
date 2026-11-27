import { ActionForm } from "@/components/ActionForm";
import { Stat } from "@/components/PanelShell";
import { requireRole } from "@/lib/auth";
import { cashEntries, totals, type CashFilter } from "@/lib/cash";
import { db } from "@/lib/db";
import { dateTime, money } from "@/lib/format";
import { addEntry, deleteEntry } from "./actions";

const SOURCE_LABEL = { MANUAL: "Manual", ORDER: "Venda online", DOOR: "Portaria" };

function group<T>(items: T[], key: (item: T) => string): [string, T[]][] {
  const map = new Map<string, T[]>();
  for (const item of items) map.set(key(item), [...(map.get(key(item)) ?? []), item]);
  return [...map];
}

export default async function CashFlow({ searchParams }: { searchParams: Promise<CashFilter> }) {
  await requireRole("ADMIN");
  const filter = await searchParams;
  const [entries, events] = await Promise.all([cashEntries(filter), db.event.findMany({ orderBy: { startsAt: "desc" } })]);
  const sum = totals(entries);
  const byEvent = group(entries, (e) => e.event?.title ?? "Geral (sem evento)");
  const byCategory = group(entries, (e) => e.category);
  const query = new URLSearchParams({ evento: filter.evento ?? "", testes: filter.testes ?? "" }).toString();

  const summary = (title: string, label: string, groups: typeof byEvent) => (
    <section className="card table-wrap">
      <h2>{title}</h2>
      <table>
        <thead><tr><th>{label}</th><th className="num">Entradas</th><th className="num">Saídas</th><th className="num">Resultado</th></tr></thead>
        <tbody>
          {groups.map(([name, list]) => {
            const t = totals(list);
            return (
              <tr key={name}>
                <td>{name}</td>
                <td className="num">{money(t.income)}</td>
                <td className="num">{money(t.expense)}</td>
                <td className="num"><strong>{money(t.balance)}</strong></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );

  return (
    <>
      <div className="row between">
        <h1>Fluxo de caixa</h1>
        <a className="btn secondary" href={`/admin/caixa/exportar?${query}`}>Exportar CSV</a>
      </div>
      <form className="card">
        <div className="form-grid">
          <label>
            Evento
            <select name="evento" defaultValue={filter.evento ?? ""}>
              <option value="">Todos</option>
              <option value="geral">Geral (sem evento)</option>
              {events.map((e) => <option key={e.id} value={e.id}>{e.title}</option>)}
            </select>
          </label>
          <label>
            Vendas de teste
            <select name="testes" defaultValue={filter.testes ?? ""}>
              <option value="">Incluir</option>
              <option value="0">Esconder</option>
            </select>
          </label>
          <button className="btn secondary">Filtrar</button>
        </div>
      </form>
      <div className="stats" style={{ marginTop: 16 }}>
        <Stat label="Entradas" value={money(sum.income)} />
        <Stat label="Saídas" value={money(sum.expense)} />
        <Stat label="Saldo / lucro" value={money(sum.balance)} />
      </div>
      <section className="card">
        <h2>Novo lançamento</h2>
        <ActionForm action={addEntry} resetOnSuccess>
          <div className="form-grid">
            <label>Tipo<select name="type"><option value="EXPENSE">Despesa (saída)</option><option value="INCOME">Receita (entrada)</option></select></label>
            <label>Categoria<input name="category" required list="categories" /></label>
            <datalist id="categories">
              {["DJ / Atrações", "Bar", "Estrutura", "Local", "Segurança", "Marketing", "Produtos", "Equipe", "Patrocínio", "Outros"].map((c) => <option key={c} value={c} />)}
            </datalist>
            <label>Descrição<input name="description" required /></label>
            <label>Valor (R$)<input name="amount" required inputMode="decimal" /></label>
            <label>Forma<select name="method"><option>Pix</option><option>Dinheiro</option><option>Cartão</option><option>Transferência</option></select></label>
            <label>
              Evento
              <select name="eventId" defaultValue={filter.evento === "geral" ? "" : filter.evento ?? ""}>
                <option value="">Geral (sem evento)</option>
                {events.map((e) => <option key={e.id} value={e.id}>{e.title}</option>)}
              </select>
            </label>
            <label>Data (vazio = agora)<input type="datetime-local" name="date" /></label>
            <button className="btn">Lançar</button>
          </div>
        </ActionForm>
      </section>
      {entries.length > 0 && (
        <>
          <div style={{ marginTop: 16 }}>
            {summary("Resultado por evento", "Evento", byEvent)}
            {summary("Por categoria", "Categoria", byCategory)}
          </div>
          <section className="card">
            <h2>Movimentações</h2>
            <ActionForm action={deleteEntry} confirm="Apagar este lançamento?">
              <div className="table-wrap">
                <table>
                  <thead><tr><th>Data</th><th>Descrição</th><th>Evento</th><th>Origem</th><th className="num">Valor</th><th /></tr></thead>
                  <tbody>
                    {entries.slice(0, 500).map((entry) => (
                      <tr key={entry.id}>
                        <td>{dateTime(entry.date)}</td>
                        <td>
                          {entry.description}
                          <div className="muted small-text">{[entry.category, entry.method].filter(Boolean).join(" · ")}</div>
                        </td>
                        <td>{entry.event?.title ?? "-"}</td>
                        <td>{SOURCE_LABEL[entry.source]} {entry.isTest && <span className="badge warn">teste</span>}</td>
                        <td className="num" style={{ color: entry.type === "INCOME" ? "var(--ok)" : "#ff6b72" }}>
                          {entry.type === "INCOME" ? "+ " : "- "}{money(entry.amountCents)}
                        </td>
                        <td className="num">
                          {entry.source === "MANUAL" && <button className="btn secondary small" name="id" value={entry.id}>Apagar</button>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </ActionForm>
            {entries.length > 500 && <p className="muted small-text">Mostrando os 500 mais recentes. Exporte o CSV para ver todos.</p>}
          </section>
        </>
      )}
    </>
  );
}
