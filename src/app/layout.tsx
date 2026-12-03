import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { Splash } from "@/components/home/Splash";
import { SiteExtras } from "@/components/SiteExtras";
import { SiteHeader } from "@/components/SiteHeader";
import { currentUser, homeFor } from "@/lib/auth";
import { testMode } from "@/lib/orders";
import "@fontsource-variable/inter-tight";
import "@fontsource/anton";
import "@fontsource/sacramento";
import "./globals.css";
import "./header.css";
import "./splash.css";
import "./extras.css";
import "./footer.css";
import "./forms.css";
import "./tickets.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: { default: "LoversApp - Ingressos", template: "%s | LoversApp" },
  description: "Compre ingressos para os eventos LoversApp.",
};
export const viewport: Viewport = { themeColor: "#000000" };

export default async function RootLayout({ children }: { children: ReactNode }) {
  const user = await currentUser();
  return (
    <html lang="pt-BR">
      <body>
        <Splash />
        <SiteHeader
          panelHref={user && user.role !== "CUSTOMER" ? homeFor(user.role) : null}
          loggedIn={!!user}
          testMode={testMode()}
        />
        <main>{children}</main>
        <SiteExtras />
      </body>
    </html>
  );
}
