import { ActionForm } from "@/components/ActionForm";
import { register } from "../entrar/actions";

export const metadata = { title: "Criar conta" };

export default function RegisterPage() {
  return (
    <div className="card narrow">
      <h1>Criar conta</h1>
      <ActionForm action={register}>
        <div className="stack">
          <label>Nome completo<input name="name" required autoComplete="name" /></label>
          <label>E-mail<input name="email" type="email" required autoComplete="email" /></label>
          <label>Senha (mínimo 8 caracteres)<input name="password" type="password" required minLength={8} autoComplete="new-password" /></label>
          <button className="btn block">Criar conta</button>
        </div>
      </ActionForm>
    </div>
  );
}
