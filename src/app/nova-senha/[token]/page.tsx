import type { Metadata } from "next";
import { ActionForm } from "@/components/ActionForm";
import { resetIsValid } from "@/lib/password-reset";
import { supportLink } from "@/lib/support";
import { saveNewPassword } from "./actions";

export const metadata: Metadata = { title: "Nova senha", robots: { index: false }, referrer: "no-referrer" };

export default async function NewPassword({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  // Abrir a página não gasta o link: a prévia do WhatsApp também abre o endereço.
  if (!(await resetIsValid(token))) {
    return (
      <div className="card narrow">
        <h1>Link inválido</h1>
        <p className="muted">Este link já foi usado ou venceu.</p>
        <a className="btn block" style={{ marginTop: 14 }} href={supportLink} target="_blank" rel="noreferrer">
          Pedir um novo no WhatsApp
        </a>
      </div>
    );
  }
  return (
    <div className="card narrow">
      <h1>Criar nova senha</h1>
      <ActionForm action={saveNewPassword.bind(null, token)}>
        <div className="stack">
          <label>Nova senha (mínimo 8 caracteres)<input name="password" type="password" required minLength={8} autoComplete="new-password" /></label>
          <label>Repita a nova senha<input name="confirm" type="password" required minLength={8} autoComplete="new-password" /></label>
          <button className="btn block">Salvar e entrar</button>
        </div>
      </ActionForm>
    </div>
  );
}
