import Link from "next/link";
import { ActionForm } from "@/components/ActionForm";
import { Segmented } from "@/components/Fields";
import { MaskedInput } from "@/components/MaskedInput";
import { CopyLink } from "@/components/CopyButton";
import { Modal } from "@/components/Modal";
import { requireRole } from "@/lib/auth";
import { db } from "@/lib/db";
import { RESET_MINUTES } from "@/lib/password-reset";
import { appUrl } from "@/lib/url";
import { createMember, memberCommand, setCustomerCpf } from "./actions";
import { CustomerReset } from "./CustomerReset";

const ROLE_LABEL = { ADMIN: "Administrador", PROMOTER: "Promotor", DOOR: "Portaria", CUSTOMER: "Cliente" };

export default async function Team() {
  await requireRole("ADMIN");
  const users = await db.user.findMany({
    where: { role: { not: "CUSTOMER" } },
    include: { promoter: true },
    orderBy: [{ role: "asc" }, { name: "asc" }],
  });
  const base = await appUrl();
  return (
    <>
      <div className="toolbar">
        <h1>Equipe</h1>
        <Link className="btn secondary" href="/admin/equipe/vendas">Vendas por promotor</Link>
        <Modal label="Senha de cliente" title="Link de nova senha" className="btn secondary">
          <CustomerReset minutes={RESET_MINUTES} />
        </Modal>
        <Modal label="CPF de cliente" title="CPF de cliente" className="btn secondary">
          <ActionForm action={setCustomerCpf} keepOpen resetOnSuccess>
            <div className="form-stack">
              <p className="muted small-text">Use quando o CPF foi digitado errado ou outra pessoa o cadastrou. Confira o documento antes.</p>
              <label>E-mail da conta<input name="email" type="email" required autoComplete="off" /></label>
              <label>CPF correto<MaskedInput mask="cpf" name="cpf" autoComplete="off" /><span className="field-hint">Vazio: libera o CPF desta conta.</span></label>
            </div>
            <div className="form-actions"><button className="btn">Salvar CPF</button></div>
          </ActionForm>
        </Modal>
        <Modal label="+ Cadastrar pessoa" title="Cadastrar pessoa">
          <ActionForm action={createMember} resetOnSuccess>
            <div className="form-stack member-form">
              <Segmented name="role" label="Função" options={[["PROMOTER", "Promotor"], ["DOOR", "Portaria"], ["ADMIN", "Admin"]]} defaultValue="PROMOTER" />
              <label>Nome<input name="name" required autoComplete="off" /></label>
              <label>E-mail<input name="email" type="email" required autoComplete="off" /></label>
              <label>Senha inicial<input name="password" type="password" required minLength={8} autoComplete="new-password" placeholder="mínimo 8 caracteres" /></label>
              <div className="only-promoter form-stack">
                <label>Nome no link <small>opcional</small><input name="slug" placeholder="ex.: maria" /></label>
                <label className="check"><span>Pode cadastrar nomes na lista</span><input type="checkbox" name="canManageList" /></label>
              </div>
            </div>
            <div className="form-actions"><button className="btn">Cadastrar</button></div>
          </ActionForm>
        </Modal>
      </div>
      {users.map((user) => (
        <section className="card" key={user.id}>
          <div className="row between">
            <div>
              <strong>{user.name}</strong> <span className="badge">{ROLE_LABEL[user.role]}</span>{" "}
              {!user.active && <span className="badge brand">Desativado</span>}
              {user.promoter?.canManageList && <span className="badge ok">Cadastra lista</span>}
              <div className="muted small-text">{user.email}</div>
            </div>
          </div>
          {user.promoter && <CopyLink url={`${base}/p/${user.promoter.slug}`} />}
          <div className="row" style={{ marginTop: 12 }}>
          {user.promoter && (
            <Link className="btn small" href={`/admin/equipe/vendas?promotor=${user.promoter.id}#p-${user.promoter.id}`}>Ver vendas</Link>
          )}
          <Modal label="Gerenciar" title={user.name} className="btn secondary small">
            <ActionForm action={memberCommand.bind(null, user.id)} resetOnSuccess>
              <label>Nova senha<input type="password" name="password" minLength={8} required autoComplete="new-password" placeholder="mínimo 8 caracteres" /></label>
              <div className="form-actions"><button className="btn" name="command" value="password">Trocar senha</button></div>
            </ActionForm>
            <ActionForm action={memberCommand.bind(null, user.id)}>
              <div className="form-stack modal-secondary">
                {user.promoter && (
                  <button className="btn secondary" name="command" value="list">
                    {user.promoter.canManageList ? "Tirar permissão da lista" : "Permitir cadastrar lista"}
                  </button>
                )}
                <button className="btn secondary" name="command" value="active">{user.active ? "Desativar acesso" : "Reativar acesso"}</button>
              </div>
            </ActionForm>
          </Modal>
          </div>
        </section>
      ))}
    </>
  );
}
