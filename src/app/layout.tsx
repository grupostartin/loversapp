import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { ForgetDoorData } from "@/components/DoorData";
import { Splash } from "@/components/home/Splash";
import { SiteExtras } from "@/components/SiteExtras";
import { SiteHeader } from "@/components/SiteHeader";
import { currentUser, homeFor } from "@/lib/auth";
import { testMode } from "@/lib/orders";
import { SHARE_COVER, SITE_DESCRIPTION, SITE_NAME } from "@/lib/share";
import { appUrl } from "@/lib/url";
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

export async function generateMetadata(): Promise<Metadata> {
  return {
    // Os endereços das imagens da prévia precisam ser completos.
    metadataBase: new URL(await appUrl()),
    title: { default: "LoversApp - Ingressos", template: "%s | LoversApp" },
    description: SITE_DESCRIPTION,
    openGraph: {
      type: "website",
      locale: "pt_BR",
      siteName: SITE_NAME,
      title: "LoversApp - Ingressos",
      description: SITE_DESCRIPTION,
      images: [SHARE_COVER],
    },
    twitter: { card: "summary_large_image" },
  };
}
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
        {!(user?.role === "ADMIN" || user?.role === "DOOR") && <ForgetDoorData />}
      </body>
    </html>
  );
}
