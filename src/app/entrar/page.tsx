import Link from "next/link";
import { ActionForm } from "@/components/ActionForm";
import { login } from "./actions";

export const metadata = { title: "Entrar" };

export default function LoginPage() {
  return (
    <div className="card narrow">
      <h1>Entrar</h1>
      <p className="muted small-text">Clientes, promotores, portaria e administração.</p>
      <ActionForm action={login}>
        <div className="stack">
          <label>E-mail<input name="email" type="email" required autoComplete="username" /></label>
          <label>Senha<input name="password" type="password" required autoComplete="current-password" /></label>
          <button className="btn block">Entrar</button>
        </div>
      </ActionForm>
      <p className="small-text" style={{ marginTop: 16 }}>
        Quer comprar com conta? <Link href="/cadastro"><u>Cadastre-se</u></Link>
      </p>
    </div>
  );
}
