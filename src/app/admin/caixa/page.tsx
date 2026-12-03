import Link from "next/link";
import { ActionForm } from "@/components/ActionForm";
import { Affix, More, Segmented } from "@/components/Fields";
import { Modal } from "@/components/Modal";
import { requireRole } from "@/lib/auth";
import { cashEntries, totals, type CashFilter } from "@/lib/cash";
import { db } from "@/lib/db";
import { centsToInput, dateTime, money, toLocalInput } from "@/lib/format";
import { deleteEntry, saveEntry } from "./actions";

const SOURCE_LABEL = { MANUAL: "Manual", ORDER: "Venda online", DOOR: "Portaria" };
const CATEGORIES = ["DJ / Atrações", "Bar", "Estrutura", "Local", "Segurança", "Marketing", "Produtos", "Equipe", "Patrocínio", "Outros"];
const METHODS = ["Pix", "Dinheiro", "Cartão", "Transferência"];
const PAGE = 60;

function group<T>(items: T[], key: (item: T) => string): [string, T[]][] {
  const map = new Map<string, T[]>();
  for (const item of items) {
    const name = key(item);
    const list = map.get(name);
    if (list) list.push(item);
    else map.set(name, [item]);
  }
  return [...map];
}

type Entry = Awaited<ReturnType<typeof cashEntries>>[number];

function EntryForm({ entry, eventId, events }: { entry?: Entry; eventId: string; events: { id: string; title: string }[] }) {
  const method = entry?.method ?? "Pix";
  return (
    <ActionForm action={saveEntry.bind(null, entry?.id ?? null)} resetOnSuccess={!entry}>
      <div className="form-stack">
        <Segmented name="type" label="Tipo" options={[["EXPENSE", "Saída"], ["INCOME", "Entrada"]]} defaultValue={entry?.type ?? "EXPENSE"} />
        <label>Valor<Affix sign="R$" name="amount" required placeholder="0,00" defaultValue={entry ? centsToInput(entry.amountCents) : ""} /></label>
        <label>Descrição<input name="description" required maxLength={200} defaultValue={entry?.description} /></label>
        <div className="form-grid pair">
          <label>Categoria<input name="category" required maxLength={40} list="categories" defaultValue={entry?.category} /></label>
          <label>
            Forma
            <select name="method" defaultValue={method}>
              {[...new Set([method, ...METHODS])].filter(Boolean).map((m) => <option key={m}>{m}</option>)}
            </select>
          </label>
        </div>
        <label>
          Evento
          <select name="eventId" defaultValue={entry ? entry.eventId ?? "" : eventId}>
            <option value="">Geral (sem evento)</option>
            {events.map((e) => <option key={e.id} value={e.id}>{e.title}</option>)}
          </select>
        </label>
        <More title="Data">
          <input type="datetime-local" name="date" aria-label="Data do lançamento" defaultValue={toLocalInput(entry?.date)} />
          <span className="field-hint">Vazio: agora.</span>
        </More>
      </div>
      <div className="form-actions"><button className="btn">{entry ? "Salvar alterações" : "Lançar"}</button></div>
    </ActionForm>
  );
}

export default async function CashFlow({ searchParams }: { searchParams: Promise<CashFilter & { origem?: string }> }) {
  await requireRole("ADMIN");
  const filter = await searchParams;
  const [entries, events, refunds] = await Promise.all([
    cashEntries(filter),
    db.event.findMany({ orderBy: { startsAt: "desc" }, select: { id: true, title: true } }),
    db.payment.count({ where: { status: "REFUND_PENDING" } }),
  ]);
  const sum = totals(entries);
  const manual = filter.origem === "manual";
  const listed = manual ? entries.filter((entry) => entry.source === "MANUAL") : entries;
  const params = { evento: filter.evento ?? "", testes: filter.testes ?? "" };
  const query = new URLSearchParams(params).toString();
  const filtered = Boolean(filter.evento || filter.testes);
  const defaultEvent = filter.evento && filter.evento !== "geral" ? filter.evento : "";

  const summary = (title: string, groups: [string, Entry[]][]) => (
    <details className="card fold">
      <summary>{title}</summary>
      <ul className="result-list">
        {groups.map(([name, list]) => {
          const t = totals(list);
          return (
            <li key={name}>
              <strong>{name}</strong>
              <b className={t.balance >= 0 ? "in" : "out"}>{money(t.balance)}</b>
              <small>Entradas {money(t.income)} · Saídas {money(t.expense)}</small>
            </li>
          );
        })}
      </ul>
    </details>
  );

  return (
    <>
      <datalist id="categories">{CATEGORIES.map((c) => <option key={c} value={c} />)}</datalist>
      <div className="toolbar">
        <h1>Fluxo de caixa</h1>
        <Modal label="+ Novo lançamento" title="Novo lançamento">
          <EntryForm eventId={defaultEvent} events={events} />
        </Modal>
      </div>
      <div className="row actions-row">
        <Link className={`btn small ${refunds ? "" : "secondary"}`} href="/admin/caixa/pagamentos">
          {refunds ? `Estornos pendentes (${refunds})` : "Pagamentos e taxas"}
        </Link>
        <Modal label={filtered ? "Filtros (ativos)" : "Filtros"} title="Filtrar o caixa" className="btn secondary small">
          <form>
            <div className="form-stack">
              <label>
                Evento
                <select name="evento" defaultValue={filter.evento ?? ""}>
                  <option value="">Todos</option>
                  <option value="geral">Geral (sem evento)</option>
                  {events.map((e) => <option key={e.id} value={e.id}>{e.title}</option>)}
                </select>
              </label>
              <Segmented name="testes" label="Vendas de teste" options={[["", "Incluir"], ["0", "Esconder"]]} defaultValue={filter.testes ?? ""} />
            </div>
            <div className="form-actions"><button className="btn">Aplicar filtros</button></div>
          </form>
        </Modal>
        <a className="btn secondary small" href={`/admin/caixa/exportar?${query}`}>Exportar CSV</a>
        {filtered && <a className="btn secondary small" href="/admin/caixa">Limpar filtros</a>}
      </div>

      <div className="sold-stats">
        <div><span>Entradas</span><strong className="in">{money(sum.income)}</strong></div>
        <div><span>Saídas</span><strong className="out">{money(sum.expense)}</strong></div>
        <div><span>Saldo / lucro</span><strong>{money(sum.balance)}</strong></div>
      </div>

      {entries.length > 0 && (
        <div className="folds">
          {summary("Resultado por evento", group(entries, (e) => e.event?.title ?? "Geral (sem evento)"))}
          {summary("Resultado por categoria", group(entries, (e) => e.category))}
        </div>
      )}

      <h2 className="list-title">Movimentações</h2>
      <nav className="chips" aria-label="Origem">
        <a href={`/admin/caixa?${query}`} aria-current={!manual ? "page" : undefined}>Todas <b>{entries.length}</b></a>
        <a href={`/admin/caixa?${query}&origem=manual`} aria-current={manual ? "page" : undefined}>
          Lançadas por você <b>{entries.filter((e) => e.source === "MANUAL").length}</b>
        </a>
      </nav>
      {listed.length === 0 && <p className="card muted">Nenhuma movimentação.</p>}
      <ul className="entries">
        {listed.slice(0, PAGE).map((entry) => (
          <li key={entry.id}>
            <div>
              <strong>{entry.description}</strong>
              <small>
                {[dateTime(entry.date), entry.category, entry.method, entry.event?.title].filter(Boolean).join(" · ")}
              </small>
              <small>
                {SOURCE_LABEL[entry.source]} {entry.isTest && <span className="badge warn">teste</span>}
              </small>
            </div>
            <b className={entry.type === "INCOME" ? "in" : "out"}>
              {entry.type === "INCOME" ? "+ " : "- "}{money(entry.amountCents)}
            </b>
            {entry.source === "MANUAL" && (
              <div className="entry-actions">
                <Modal label="Editar" title="Editar lançamento" className="btn secondary small">
                  <EntryForm entry={entry} eventId="" events={events} />
                  <ActionForm action={deleteEntry.bind(null, entry.id)} confirm="Apagar este lançamento?">
                    <button className="text-btn danger">Apagar lançamento</button>
                  </ActionForm>
                </Modal>
              </div>
            )}
          </li>
        ))}
      </ul>
      {listed.length > PAGE && <p className="muted small-text">Mostrando os {PAGE} mais recentes de {listed.length}. Filtre por evento ou exporte o CSV.</p>}
    </>
  );
}
