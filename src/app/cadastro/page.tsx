import Link from "next/link";
import { ActionForm } from "@/components/ActionForm";
import { safeNext } from "@/lib/rules";
import { register } from "../entrar/actions";

export const metadata = { title: "Criar conta" };

export default async function RegisterPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const next = safeNext((await searchParams).next);
  return (
    <div className="card narrow">
      <h1>Criar conta</h1>
      <p className="muted small-text">A conta é necessária para comprar e ver seus ingressos.</p>
      <ActionForm action={register}>
        <div className="stack">
          {next && <input type="hidden" name="next" value={next} />}
          <label>Nome completo<input name="name" required autoComplete="name" /></label>
          <label>E-mail<input name="email" type="email" required autoComplete="email" /></label>
          <label>Senha (mínimo 8 caracteres)<input name="password" type="password" required minLength={8} autoComplete="new-password" /></label>
          <button className="btn block">Criar conta</button>
        </div>
      </ActionForm>
      <p className="small-text" style={{ marginTop: 16 }}>
        Já tem conta?{" "}
        <Link href={next ? `/entrar?next=${encodeURIComponent(next)}` : "/entrar"}><u>Entrar</u></Link>
      </p>
    </div>
  );
}
