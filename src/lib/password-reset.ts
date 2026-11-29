// Link de nova senha, gerado pelo suporte (admin) e enviado pelo WhatsApp.
// Vale uma vez, por pouco tempo, e só o hash do código fica no banco.
import { createHash, randomBytes } from "node:crypto";
import { db } from "./db";
import { hashPassword } from "./password";

export const RESET_MINUTES = 60;
const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

/** Só conta de cliente ativa. A senha da equipe é trocada na tela Equipe. */
const usable = () => ({ expiresAt: { gt: new Date() }, user: { role: "CUSTOMER" as const, active: true } });

/** Cria um link novo e invalida os anteriores da mesma conta. */
export async function createReset(userId: string): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  await db.$transaction([
    db.passwordReset.deleteMany({ where: { userId } }),
    db.passwordReset.create({
      data: { tokenHash: hashToken(token), userId, expiresAt: new Date(Date.now() + RESET_MINUTES * 60_000) },
    }),
  ]);
  return token;
}

export async function resetIsValid(token: string): Promise<boolean> {
  return (await db.passwordReset.count({ where: { tokenHash: hashToken(token), ...usable() } })) === 1;
}

/** Troca a senha, queima o link e encerra as sessões antigas. Devolve o id da conta, ou null. */
export async function consumeReset(token: string, password: string): Promise<string | null> {
  const tokenHash = hashToken(token);
  const passwordHash = await hashPassword(password);
  return db.$transaction(async (tx) => {
    const reset = await tx.passwordReset.findFirst({ where: { tokenHash, ...usable() } });
    if (!reset) return null;
    // Só quem conseguir apagar o link segue: dois envios ao mesmo tempo não trocam duas vezes.
    const claimed = await tx.passwordReset.deleteMany({ where: { tokenHash } });
    if (claimed.count !== 1) return null;
    await tx.user.update({ where: { id: reset.userId }, data: { passwordHash } });
    await tx.session.deleteMany({ where: { userId: reset.userId } });
    return reset.userId;
  });
}
