import Link from "next/link";
import { ActionForm } from "@/components/ActionForm";
import { MaskedInput } from "@/components/MaskedInput";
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
          <label>CPF<MaskedInput mask="cpf" name="cpf" required autoComplete="off" /><span className="field-hint">Cada CPF pode ter uma conta só.</span></label>
          <label>E-mail<input name="email" type="email" required autoComplete="email" /></label>
          <label>Senha<input name="password" type="password" required minLength={8} autoComplete="new-password" placeholder="mínimo 8 caracteres" /></label>
          <label className="check terms">
            <input type="checkbox" name="terms" required />
            <span>
              Li e aceito os <Link href="/termos" target="_blank"><u>Termos de uso</u></Link> e a{" "}
              <Link href="/privacidade" target="_blank"><u>Política de privacidade</u></Link>.
            </span>
          </label>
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
