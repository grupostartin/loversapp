import { ActionForm } from "@/components/ActionForm";
import { Modal } from "@/components/Modal";
import { requireRole } from "@/lib/auth";
import { db } from "@/lib/db";
import { dateTime, money } from "@/lib/format";
import { createCoupon, toggleCoupon } from "./actions";

export default async function Coupons() {
  await requireRole("ADMIN");
  const [coupons, events] = await Promise.all([
    db.coupon.findMany({ include: { event: true }, orderBy: { createdAt: "desc" } }),
    db.event.findMany({ orderBy: { startsAt: "desc" } }),
  ]);
  return (
    <>
      <div className="toolbar">
        <h1>Cupons de desconto</h1>
        <Modal label="+ Novo cupom" title="Novo cupom">
        <ActionForm action={createCoupon} resetOnSuccess>
          <div className="form-grid">
            <label>Código<input name="code" required placeholder="LOVERS10" /></label>
            <label>
              Tipo
              <select name="type"><option value="PERCENT">Porcentagem</option><option value="FIXED">Valor em R$</option></select>
            </label>
            <label>Desconto (sobre o total do pedido)<input name="value" required inputMode="decimal" /></label>
            <label>
              Evento
              <select name="eventId">
                <option value="">Todos os eventos</option>
                {events.map((e) => <option key={e.id} value={e.id}>{e.title}</option>)}
              </select>
            </label>
            <label>Limite de usos (pedidos)<input name="maxUses" type="number" min={1} placeholder="sem limite" /></label>
            <label>Válido até<input type="datetime-local" name="validUntil" /></label>
            <button className="btn">Criar cupom</button>
          </div>
        </ActionForm>
        </Modal>
      </div>
      <section className="card">
        <ActionForm action={toggleCoupon}>
          <div className="table-wrap">
            <table className="stack-table">
              <thead><tr><th>Código</th><th>Desconto</th><th>Evento</th><th>Usos</th><th>Validade</th><th /></tr></thead>
              <tbody>
                {coupons.map((c) => (
                  <tr key={c.id}>
                    <td data-label="Código"><strong>{c.code}</strong> {!c.active && <span className="badge brand">Desativado</span>}</td>
                    <td data-label="Desconto">{c.type === "PERCENT" ? `${c.value}%` : money(c.value)}</td>
                    <td data-label="Evento">{c.event?.title ?? "Todos"}</td>
                    <td data-label="Usos">{c.uses}{c.maxUses ? ` / ${c.maxUses}` : ""}</td>
                    <td data-label="Validade">{c.validUntil ? dateTime(c.validUntil) : "Sem prazo"}</td>
                    <td className="num">
                      <button className="btn secondary small" name="id" value={c.id}>{c.active ? "Desativar" : "Ativar"}</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {coupons.length === 0 && <p className="muted">Nenhum cupom criado.</p>}
        </ActionForm>
      </section>
    </>
  );
}
