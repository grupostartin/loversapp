// Link único do promotor: /p/nome  ou  /p/nome?evento=slug-do-evento
import { secureCookies } from "@/lib/auth";
import { db } from "@/lib/db";

export async function GET(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const event = new URL(request.url).searchParams.get("evento");
  const target = event && /^[a-z0-9-]+$/.test(event) ? `/evento/${event}` : "/";
  const headers = new Headers({ Location: target });

  const promoter = await db.promoter.findFirst({ where: { slug, user: { active: true } } });
  if (promoter) {
    const secure = secureCookies() ? "; Secure" : "";
    headers.set("Set-Cookie", `la_ref=${promoter.slug}; Path=/; Max-Age=2592000; HttpOnly; SameSite=Lax${secure}`);
  }
  return new Response(null, { status: 307, headers });
}
