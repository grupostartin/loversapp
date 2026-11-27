import type { ReactNode } from "react";
import { PanelShell } from "@/components/PanelShell";
import { requireRole } from "@/lib/auth";

export const metadata = { title: "Painel admin" };

export default async function AdminLayout({ children }: { children: ReactNode }) {
  await requireRole("ADMIN");
  return (
    <PanelShell
      links={[
        ["/admin", "Visão geral"],
        ["/admin/eventos", "Eventos"],
        ["/admin/cupons", "Cupons"],
        ["/admin/equipe", "Equipe"],
        ["/admin/caixa", "Fluxo de caixa"],
        ["/portaria", "Portaria"],
      ]}
    >
      {children}
    </PanelShell>
  );
}
