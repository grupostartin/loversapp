import { ActionForm } from "@/components/ActionForm";
import { dateTime, money } from "@/lib/format";
import type { FormState } from "@/lib/forms";

type Action = (state: FormState, data: FormData) => Promise<FormState>;

export function GuestListSection({
  entries,
  addAction,
  removeAction,
}: {
  entries: {
    id: string;
    name: string;
    checkedInAt: Date | null;
    paidCents: number | null;
    promoter: { user: { name: string } } | null;
  }[];
  addAction: Action;
  removeAction: Action;
}) {
  const entered = entries.filter((e) => e.checkedInAt).length;
  return (
    <>
      <section className="card">
        <h2>Adicionar nomes</h2>
        <ActionForm action={addAction} resetOnSuccess>
          <label>
            Um nome completo por linha
            <textarea name="names" rows={6} required placeholder={"Maria Souza\nJoão Lima"} />
          </label>
          <div className="form-actions"><button className="btn">Adicionar à lista</button></div>
        </ActionForm>
      </section>
      <section className="card">
        <h2>
          Lista ({entries.length} nomes, {entered} já entraram)
        </h2>
        <ActionForm action={removeAction} confirm="Remover este nome da lista?">
          <div className="table-wrap">
            <table className="stack-table">
              <thead>
                <tr><th>Nome</th><th>Adicionado por</th><th>Entrada</th><th /></tr>
              </thead>
              <tbody>
                {entries.map((entry) => (
                  <tr key={entry.id}>
                    <td data-label="Nome"><strong>{entry.name}</strong></td>
                    <td data-label="Adicionado por" className="muted">{entry.promoter?.user.name ?? "Administração"}</td>
                    <td data-label="Entrada">
                      {entry.checkedInAt
                        ? `${dateTime(entry.checkedInAt)}${entry.paidCents ? ` · ${money(entry.paidCents)}` : ""}`
                        : "-"}
                    </td>
                    <td className="num">
                      {!entry.checkedInAt && (
                        <button className="btn secondary small" name="entryId" value={entry.id}>Remover</button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </ActionForm>
      </section>
    </>
  );
}
