import Link from "next/link";
import { BrandMark } from "@/components/BrandMark";
import { COMPANY } from "@/lib/company";
import { phone } from "@/lib/format";
import { helpLink, SUPPORT_PHONE, supportLink } from "@/lib/support";

const outside = { target: "_blank", rel: "noreferrer" };

const COLUMNS = [
  {
    title: "Eventos",
    links: [
      { href: "/#eventos", label: "Próximos eventos" },
      { href: "/meus-ingressos", label: "Meus ingressos" },
      { href: "/cadastro", label: "Criar conta" },
    ],
  },
  {
    title: "Ajuda",
    links: [
      { href: helpLink, label: "Falar com o suporte" },
      { href: supportLink, label: "Esqueci minha senha" },
      { href: "/reembolso", label: "Reembolso" },
    ],
  },
  {
    title: "Legal",
    links: [
      { href: "/termos", label: "Termos de uso" },
      { href: "/privacidade", label: "Privacidade" },
    ],
  },
];

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="container footer-top">
        <div className="footer-brand">
          <Link href="/" className="brand">
            <BrandMark />
            <span>Lovers<em>App</em></span>
          </Link>
          <p>Seu ingresso no celular, com QR Code. A noite é nossa.</p>
          <div className="footer-social">
            <a href={helpLink} {...outside} aria-label={`WhatsApp ${phone(SUPPORT_PHONE)}`}>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M12 3.500a8.500 8.500 0 0 0-7.300 12.800L3.500 20.500l4.300-1.100A8.500 8.500 0 1 0 12 3.500z" />
                <path d="M9 8.200c-.8.600-.7 2.100.3 3.600 1.100 1.700 2.600 3 4.300 3.500 1.100.3 2-.2 2.200-1.100l-2-1-.9.900c-1.300-.6-2.300-1.600-2.900-2.900l.9-.9-.9-2.100z" />
              </svg>
            </a>
            <a href={`mailto:${COMPANY.email}`} aria-label={`E-mail ${COMPANY.email}`}>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <rect x="3.500" y="5.500" width="17" height="13" rx="2.500" />
                <path d="m4.500 7.500 7.500 6 7.500-6" />
              </svg>
            </a>
          </div>
        </div>
        <nav className="footer-columns" aria-label="Informações">
          {COLUMNS.map((column) => (
            <div key={column.title}>
              <h2>{column.title}</h2>
              <ul>
                {column.links.map((link) => (
                  <li key={link.label}>
                    {link.href.startsWith("/") ? (
                      <Link href={link.href}>{link.label}</Link>
                    ) : (
                      <a href={link.href} {...outside}>{link.label}</a>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
      </div>
      <p className="container footer-legal">
        {COMPANY.legalName} · CNPJ {COMPANY.cnpj} · {COMPANY.address} · <a href={`mailto:${COMPANY.email}`}>{COMPANY.email}</a>
      </p>

      {/* "A Criação de Adão", de Michelangelo (domínio público), com o nome gigante ao fundo. */}
      <div className="footer-art">
        <svg className="footer-word" viewBox="0 0 1000 150" aria-hidden="true">
          <text x="0" y="188" textLength="1000" lengthAdjust="spacingAndGlyphs">
            Lovers<tspan>App</tspan>
          </text>
        </svg>
        <img className="footer-hand left" src="/footer/mao-adao.webp" alt="" width="700" height="375" loading="lazy" decoding="async" />
        <img className="footer-hand right" src="/footer/mao-deus.webp" alt="" width="750" height="420" loading="lazy" decoding="async" />
        <p className="footer-sign">
          <span aria-hidden="true">♥</span>
          © {new Date().getFullYear()}
          <br />
          {COMPANY.brand}
          <br />
          <strong>a noite é nossa</strong>
        </p>
      </div>
    </footer>
  );
}
