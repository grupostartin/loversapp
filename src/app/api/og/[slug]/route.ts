// Banner do evento no tamanho da prévia de link. O WhatsApp ignora imagens pesadas, por isso o JPEG leve.
import sharp from "sharp";
import { db } from "@/lib/db";
import { SHARE_SIZE } from "@/lib/share";

export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const event = await db.event.findUnique({
    where: { slug: (await params).slug },
    select: { published: true, bannerId: true },
  });
  const image = event?.published && event.bannerId ? await db.image.findUnique({ where: { id: event.bannerId } }) : null;
  if (!image) return new Response("Não encontrada", { status: 404 });
  const cover = await sharp(image.data)
    .rotate()
    .resize(SHARE_SIZE.width, SHARE_SIZE.height, { fit: "cover" })
    .flatten({ background: "#0a0a0a" })
    .jpeg({ quality: 78, mozjpeg: true })
    .toBuffer();
  return new Response(new Uint8Array(cover), {
    headers: { "Content-Type": "image/jpeg", "Cache-Control": "public, max-age=86400" },
  });
}
