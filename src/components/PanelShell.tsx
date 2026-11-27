import Link from "next/link";
import type { ReactNode } from "react";

export function PanelShell({ links, children }: { links: [string, string][]; children: ReactNode }) {
  return (
    <div className="container panel">
      <aside className="sidebar">
        {links.map(([href, label]) => (
          <Link key={href} href={href}>{label}</Link>
        ))}
      </aside>
      <div style={{ minWidth: 0 }}>{children}</div>
    </div>
  );
}

export function Stat({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="stat">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}
