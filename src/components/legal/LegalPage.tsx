import Link from "next/link";
import type { ReactNode } from "react";
import { COMPANY, LEGAL_UPDATED } from "@/lib/company";
import { phone } from "@/lib/format";
import { helpLink, SUPPORT_PHONE } from "@/lib/support";

/** Moldura comum dos termos, da privacidade e do reembolso, com a identificação de quem vende. */
export function LegalPage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <article className="container legal card">
      <h1>{title}</h1>
      <p className="muted small-text">Atualizado em {LEGAL_UPDATED}.</p>
      {children}
      <h2>Quem somos e como falar com a gente</h2>
      <p>
        {COMPANY.brand} é operado por {COMPANY.legalName}, CNPJ {COMPANY.cnpj}, {COMPANY.address}.
      </p>
      <p>
        E-mail: <a href={`mailto:${COMPANY.email}`}>{COMPANY.email}</a>. WhatsApp:{" "}
        <a href={helpLink} target="_blank" rel="noreferrer">{phone(SUPPORT_PHONE)}</a>.
      </p>
      <p className="small-text">
        <Link href="/termos">Termos de uso</Link> · <Link href="/privacidade">Privacidade</Link> ·{" "}
        <Link href="/reembolso">Reembolso</Link>
      </p>
    </article>
  );
}
