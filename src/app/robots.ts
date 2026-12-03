import type { MetadataRoute } from "next";
import { appUrl } from "@/lib/url";

export const dynamic = "force-dynamic";

export default async function robots(): Promise<MetadataRoute.Robots> {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      // Áreas com login ou com código na própria URL. "/p/" (link de promotor) fica liberado para a prévia.
      disallow: [
        "/admin", "/promotor", "/portaria", "/api/portaria", "/checkout/", "/pedido/", "/ingresso/",
        "/meus-ingressos", "/minha-conta", "/nova-senha/", "/sair",
      ],
    },
    sitemap: `${await appUrl()}/sitemap.xml`,
  };
}
