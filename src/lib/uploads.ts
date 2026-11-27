// Imagens ficam no próprio PostgreSQL: não exige volume no Coolify e entra no backup do banco.
import { db } from "./db";
import { UserError } from "./orders";

const MAX_BYTES = 5 * 1024 * 1024;

function detectMime(bytes: Uint8Array): string | null {
  const text = (start: number, end: number) => String.fromCharCode(...bytes.slice(start, end));
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes[0] === 0x89 && text(1, 4) === "PNG") return "image/png";
  if (text(0, 4) === "RIFF" && text(8, 12) === "WEBP") return "image/webp";
  return null;
}

/** Salva o arquivo enviado e devolve o id, ou null se nenhum arquivo foi escolhido. */
export async function saveImage(value: FormDataEntryValue | null): Promise<string | null> {
  if (!(value instanceof File) || value.size === 0) return null;
  if (value.size > MAX_BYTES) throw new UserError("A imagem deve ter no máximo 5 MB.");
  const data = new Uint8Array(await value.arrayBuffer());
  const mime = detectMime(data);
  if (!mime) throw new UserError("Envie uma imagem JPG, PNG ou WEBP.");
  const image = await db.image.create({ data: { mime, data }, select: { id: true } });
  return image.id;
}
