import type { NextConfig } from "next";

const config: NextConfig = {
  experimental: {
    // Banners e fotos de produtos são enviados por server actions.
    serverActions: { bodySizeLimit: "6mb" },
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "same-origin" },
        ],
      },
      { source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache" }] },
      // Cupido e quadros do filme: guardados por 7 dias, sem perguntar de novo ao servidor.
      // Ao trocar essas imagens, use outro nome de arquivo ou pasta.
      { source: "/hero/:path*", headers: [{ key: "Cache-Control", value: "public, max-age=604800, stale-while-revalidate=86400" }] },
      { source: "/footer/:path*", headers: [{ key: "Cache-Control", value: "public, max-age=604800, stale-while-revalidate=86400" }] },
    ];
  },
};

export default config;
