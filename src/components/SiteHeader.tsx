"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { BrandMark } from "@/components/BrandMark";

export function SiteHeader({ panelHref, loggedIn, testMode }: { panelHref: string | null; loggedIn: boolean; testMode: boolean }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => setOpen(false), [pathname]);

  useEffect(() => {
    const update = () => setScrolled(window.scrollY > 40);
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, []);

  useEffect(() => {
    if (!open) return;
    const escape = (event: KeyboardEvent) => event.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", escape);
    document.documentElement.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", escape);
      document.documentElement.style.overflow = "";
    };
  }, [open]);

  const links: [string, string][] = [
    ["/", "Início"],
    ["/#eventos", "Eventos"],
    ["/meus-ingressos", "Meus ingressos"],
    ...(panelHref ? ([[panelHref, "Meu painel"]] as [string, string][]) : []),
    ...(loggedIn
      ? ([["/minha-conta", "Minha conta"], ["/sair", "Sair"]] as [string, string][])
      : ([["/entrar", "Entrar"], ["/cadastro", "Criar conta"]] as [string, string][])),
  ];
  // Transparente sobre a hero; com fundo no restante.
  const solid = !open && (pathname !== "/" || scrolled);

  return (
    <header className={`site-header ${solid ? "solid" : ""} ${open ? "open" : ""}`}>
      <div className="header-bar">
        <Link href="/" className="brand" onClick={() => setOpen(false)}>
          <BrandMark />
          <span>Lovers<em>App</em></span>
        </Link>
        {testMode && (
          <span className="test-chip" title="Nenhum pagamento é cobrado">
            <span className="long">Modo de </span>teste
          </span>
        )}
        <div className="header-actions">
          <button type="button" className="menu-button" aria-expanded={open} aria-controls="site-menu" onClick={() => setOpen(!open)}>
            <span className="burger" aria-hidden="true"><i /><i /><i /></span>
            <span className="menu-label">{open ? "Fechar" : "Menu"}</span>
          </button>
          <Link href="/#eventos" className="header-cta" onClick={() => setOpen(false)}>
            Comprar ingresso
          </Link>
        </div>
      </div>
      <nav id="site-menu" className="site-menu" aria-label="Menu principal" inert={!open} data-lenis-prevent>
        <ul>
          {links.map(([href, label], index) => (
            <li key={href} style={{ "--i": index } as React.CSSProperties}>
              <Link href={href} onClick={() => setOpen(false)}>
                <small>{String(index + 1).padStart(2, "0")}</small>
                {label}
              </Link>
            </li>
          ))}
        </ul>
        <p>a noite é nossa ♥</p>
      </nav>
    </header>
  );
}
