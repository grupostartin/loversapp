import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm } from "@/components/ActionForm";
import { MaskedInput } from "@/components/MaskedInput";
import { Modal } from "@/components/Modal";
import { deletionProblem } from "@/lib/account";
import { requireAccount } from "@/lib/auth";
import { birthDay, phone } from "@/lib/format";
import { maskCpf } from "@/lib/rules";
import { helpLink } from "@/lib/support";
import { changeEmail, changePassword, removeAccount, saveProfile } from "./actions";

export const metadata: Metadata = { title: "Minha conta", robots: { index: false } };

const current = (
  <label>Senha atual<input name="current" type="password" required autoComplete="current-password" /></label>
);

export default async function Account() {
  const user = await requireAccount("/minha-conta");
  const customer = user.role === "CUSTOMER";
  const blocked = customer ? await deletionProblem(user.id) : null;

  return (
    <div className="container medium">
      <section className="card">
        <h1>Minha conta</h1>
        <dl className="summary">
          <div><dt>Nome</dt><dd>{user.name}</dd></div>
          <div><dt>E-mail</dt><dd>{user.email}</dd></div>
          <div><dt>CPF</dt><dd>{user.cpf ? maskCpf(user.cpf) : "Não informado"}</dd></div>
          <div><dt>WhatsApp</dt><dd>{user.phone ? phone(user.phone) : "Não informado"}</dd></div>
          <div><dt>Nascimento</dt><dd>{user.birthDate ? birthDay(user.birthDate) : "Não informado"}</dd></div>
        </dl>
        <p className="muted small-text">
          Estes dados preenchem sua próxima compra.
          {user.cpf && (
            <>
              {" "}O CPF não muda por aqui:{" "}
              <a href={helpLink} target="_blank" rel="noreferrer"><u>fale com o suporte</u></a>.
            </>
          )}
        </p>
        <div className="row">
          <Modal label="Editar dados" title="Editar dados">
            <ActionForm action={saveProfile}>
              <div className="form-stack">
                <label>Nome completo<input name="name" required maxLength={120} defaultValue={user.name} autoComplete="name" /></label>
                {!user.cpf && <label>CPF<MaskedInput mask="cpf" name="cpf" autoComplete="off" /><span className="field-hint">Cada CPF pode ter uma conta só.</span></label>}
                <label>WhatsApp com DDD<MaskedInput mask="phone" name="phone" autoComplete="tel" defaultValue={user.phone ?? ""} /></label>
                <label>Data de nascimento<input name="birthDate" type="date" min="1900-01-01" autoComplete="bday" defaultValue={user.birthDate?.toISOString().slice(0, 10)} /></label>
              </div>
              <div className="form-actions"><button className="btn">Salvar</button></div>
            </ActionForm>
          </Modal>
          <Modal label="Trocar e-mail" title="Trocar e-mail" className="btn secondary">
            <ActionForm action={changeEmail} keepOpen>
              <div className="form-stack">
                <label>Novo e-mail<input name="email" type="email" required autoComplete="email" /></label>
                {current}
              </div>
              <div className="form-actions"><button className="btn">Trocar e-mail</button></div>
            </ActionForm>
          </Modal>
          <Modal label="Trocar senha" title="Trocar senha" className="btn secondary">
            <ActionForm action={changePassword} keepOpen resetOnSuccess>
              <div className="form-stack">
                {current}
                <label>Senha nova<input name="password" type="password" required minLength={8} autoComplete="new-password" placeholder="mínimo 8 caracteres" /></label>
                <label>Repita a senha nova<input name="confirm" type="password" required minLength={8} autoComplete="new-password" /></label>
              </div>
              <div className="form-actions"><button className="btn">Trocar senha</button></div>
            </ActionForm>
          </Modal>
        </div>
      </section>
      <section className="card">
        <div className="row">
          <Link className="btn secondary" href="/meus-ingressos">Meus ingressos</Link>
          <Link className="btn secondary" href="/sair">Sair</Link>
        </div>
      </section>
      {customer && (
        <section className="card">
          <h2>Excluir conta</h2>
          {blocked ? (
            <p className="muted small-text">{blocked}</p>
          ) : (
            <>
              <p className="muted small-text">
                Você perde o acesso aos pedidos. Os registros das compras são mantidos pelo prazo que a lei exige.
              </p>
              <Modal label="Excluir minha conta" title="Excluir conta" className="btn secondary">
                <ActionForm action={removeAccount} keepOpen>
                  <div className="form-stack">
                    <p className="alert warn">Não dá para desfazer.</p>
                    {current}
                    <label>Digite EXCLUIR para confirmar<input name="confirm" required autoComplete="off" autoCapitalize="characters" /></label>
                  </div>
                  <div className="form-actions"><button className="btn">Excluir definitivamente</button></div>
                </ActionForm>
              </Modal>
            </>
          )}
        </section>
      )}
    </div>
  );
}
