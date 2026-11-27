import type { ReactNode } from "react";
import { AdminNav } from "@/components/dashboard/AdminNav";
import { requireRole } from "@/lib/auth";
import "./admin.css";

export const metadata = { title: "Painel admin" };

export default async function AdminLayout({ children }: { children: ReactNode }) {
  await requireRole("ADMIN");
  return (
    <div className="admin">
      <div className="admin-inner">
        <AdminNav />
        <div className="admin-content">{children}</div>
      </div>
    </div>
  );
}
