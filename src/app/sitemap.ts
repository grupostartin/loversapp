import type { MetadataRoute } from "next";
import { db } from "@/lib/db";
import { appUrl } from "@/lib/url";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [base, events] = await Promise.all([
    appUrl(),
    db.event.findMany({ where: { published: true }, select: { slug: true }, orderBy: { startsAt: "desc" } }),
  ]);
  return [
    { url: `${base}/`, changeFrequency: "daily", priority: 1 },
    ...events.map((event) => ({ url: `${base}/evento/${event.slug}`, changeFrequency: "daily" as const, priority: 0.8 })),
    ...["/termos", "/privacidade", "/reembolso"].map((path) => ({ url: `${base}${path}`, priority: 0.2 })),
  ];
}
