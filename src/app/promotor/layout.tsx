import type { ReactNode } from "react";
import { PanelShell } from "@/components/PanelShell";
import { requirePromoter } from "@/lib/auth";

export const metadata = { title: "Painel do promotor" };

export default async function PromoterLayout({ children }: { children: ReactNode }) {
  const { promoter } = await requirePromoter();
  const links: [string, string][] = [["/promotor", "Minhas vendas"]];
  if (promoter.canManageList) links.push(["/promotor/lista", "Lista"]);
  return <PanelShell links={links}>{children}</PanelShell>;
}
