"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { LiveIcon, type IconName } from "./LiveIcon";

// Endereço, nome, nome curto (barra do celular) e ícone.
const LINKS: [string, string, string, IconName][] = [
  ["/admin", "Dashboard", "Início", "grid"],
  ["/admin/eventos", "Eventos", "Eventos", "calendar"],
  ["/admin/cupons", "Cupons", "Cupons", "coupon"],
  ["/admin/equipe", "Equipe", "Equipe", "team"],
  ["/admin/caixa", "Fluxo de caixa", "Caixa", "wallet"],
  ["/portaria", "Portaria", "Portaria", "door"],
];

export function AdminNav() {
  const pathname = usePathname();
  const current = LINKS.findIndex(([href]) => (href === "/admin" ? pathname === href : pathname.startsWith(href)));

  return (
    // No computador, pílulas no topo; no celular, barra de vidro fixa embaixo (admin.css).
    // O menu continua montado ao trocar de tela, por isso a lente desliza de um item ao outro.
    <nav className="admin-nav" aria-label="Painel do administrador" style={{ "--active": current } as React.CSSProperties}>
      {current >= 0 && <span className="nav-lens" aria-hidden="true" />}
      {LINKS.map(([href, label, short, icon], index) => (
        <Link key={href} href={href} aria-current={index === current ? "page" : undefined} data-icon-host>
          <LiveIcon name={icon} size={18} delay={150 + index * 90} />
          <span className="wide-label">{label}</span>
          <span className="short-label">{short}</span>
        </Link>
      ))}
    </nav>
  );
}
