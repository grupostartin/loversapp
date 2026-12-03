import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import type { Role } from "@/generated/prisma/client";
import { db } from "./db";

const COOKIE = "la_session";
const DAYS = 14;
const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

export const secureCookies = () => (process.env.APP_URL ?? "").startsWith("https://");

export async function createSession(userId: string) {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + DAYS * 86_400_000);
  await db.session.create({ data: { tokenHash: hashToken(token), userId, expiresAt } });
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: secureCookies(),
    path: "/",
    expires: expiresAt,
  });
}

export async function destroySession() {
  const store = await cookies();
  const token = store.get(COOKIE)?.value;
  if (token) await db.session.deleteMany({ where: { tokenHash: hashToken(token) } });
  store.delete(COOKIE);
}

/** Encerra as sessões da conta nos outros aparelhos, mantendo a que está em uso. */
export async function endOtherSessions(userId: string) {
  const token = (await cookies()).get(COOKIE)?.value;
  await db.session.deleteMany({ where: { userId, ...(token ? { tokenHash: { not: hashToken(token) } } : {}) } });
}

export const currentUser = cache(async () => {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  const session = await db.session.findUnique({
    where: { tokenHash: hashToken(token) },
    include: { user: { include: { promoter: true } } },
  });
  if (!session || session.expiresAt < new Date() || !session.user.active) return null;
  return session.user;
});

export function homeFor(role: Role): string {
  return { ADMIN: "/admin", PROMOTER: "/promotor", DOOR: "/portaria", CUSTOMER: "/meus-ingressos" }[role];
}

/** Exige conta (qualquer perfil) e volta para `next` depois de entrar ou criar a conta. */
export async function requireAccount(next: string, page: "/entrar" | "/cadastro" = "/entrar") {
  const user = await currentUser();
  if (!user) redirect(`${page}?next=${encodeURIComponent(next)}`);
  return user;
}

/** Use no início de TODA página e server action restrita. */
export async function requireRole(...roles: Role[]) {
  const user = await currentUser();
  if (!user) redirect("/entrar");
  if (!roles.includes(user.role)) redirect(homeFor(user.role));
  return user;
}

export async function requirePromoter() {
  const user = await requireRole("PROMOTER");
  if (!user.promoter) redirect("/entrar");
  return { user, promoter: user.promoter };
}
