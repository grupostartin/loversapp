"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { COMPANY } from "@/lib/company";
import { phone } from "@/lib/format";
import { helpLink, SUPPORT_PHONE } from "@/lib/support";

/** Rodapé e botão de suporte do site público. Painéis e portaria ficam sem eles. */
export function SiteExtras() {
  const pathname = usePathname();
  if (/^\/(admin|promotor|portaria)(\/|$)/.test(pathname)) return null;
  return (
    <>
      <footer className="site-footer">
        <div className="container">
          <nav aria-label="Informações">
            <Link href="/termos">Termos de uso</Link>
            <Link href="/privacidade">Privacidade</Link>
            <Link href="/reembolso">Reembolso</Link>
            <a href={helpLink} target="_blank" rel="noreferrer">Suporte {phone(SUPPORT_PHONE)}</a>
          </nav>
          <p>
            {COMPANY.brand} · {COMPANY.legalName} · CNPJ {COMPANY.cnpj}
            <br />
            {COMPANY.address} · <a href={`mailto:${COMPANY.email}`}>{COMPANY.email}</a>
          </p>
        </div>
      </footer>
      <a className="support-float" href={helpLink} target="_blank" rel="noreferrer" aria-label="Falar com o suporte no WhatsApp">
        <svg viewBox="0 0 32 32" aria-hidden="true">
          <path
            fill="none"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinejoin="round"
            d="M16 4a12 12 0 0 0-10.3 18.100L4 28l6.100-1.600A12 12 0 1 0 16 4z"
          />
          <path
            fill="currentColor"
            d="M12.300 10.200c.300-.600.600-.600.900-.600h.700c.200 0 .5 0 .7.600l1 2.400c.1.2.1.4 0 .6l-.7 1c-.2.2-.3.4-.1.7.6 1.100 2.100 2.800 3.900 3.500.300.1.500.1.700-.1l.9-1.100c.2-.3.4-.2.7-.1l2.300 1.1c.3.2.5.2.6.4.1.200.1 1-.3 1.900-.4.800-1.800 1.6-2.600 1.6-.700.1-1.600.2-4.600-1-3.700-1.600-6-5.400-6.200-5.600-.2-.300-1.5-2-1.5-3.800s.900-2.700 1.300-3.100z"
          />
        </svg>
      </a>
    </>
  );
}
