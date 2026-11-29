import Link from "next/link";
import { ActionForm } from "@/components/ActionForm";
import { phone } from "@/lib/format";
import { safeNext } from "@/lib/rules";
import { SUPPORT_PHONE, supportLink } from "@/lib/support";
import { login } from "./actions";

export const metadata = { title: "Entrar" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const next = safeNext((await searchParams).next);
  return (
    <div className="card narrow">
      <h1>Entrar</h1>
      <p className="muted small-text">Clientes, promotores, portaria e administração.</p>
      <ActionForm action={login}>
        <div className="stack">
          {next && <input type="hidden" name="next" value={next} />}
          <label>E-mail<input name="email" type="email" required autoComplete="username" /></label>
          <label>Senha<input name="password" type="password" required autoComplete="current-password" /></label>
          <button className="btn block">Entrar</button>
        </div>
      </ActionForm>
      <p className="small-text" style={{ marginTop: 16 }}>
        Esqueceu a senha?{" "}
        <a href={supportLink} target="_blank" rel="noreferrer"><u>Fale com o suporte no WhatsApp {phone(SUPPORT_PHONE)}</u></a>
      </p>
      <p className="small-text" style={{ marginTop: 8 }}>
        Ainda não tem conta?{" "}
        <Link href={next ? `/cadastro?next=${encodeURIComponent(next)}` : "/cadastro"}><u>Criar conta</u></Link>
      </p>
    </div>
  );
}
