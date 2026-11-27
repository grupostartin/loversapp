// Cria (ou atualiza) um administrador de teste SOMENTE no banco local.
// Uso: npm run admin:local -- email@exemplo.com senha
import { hashPassword } from "../src/lib/password";
import { localDb } from "./local-db";

const [email, password] = process.argv.slice(2);
if (!email?.includes("@") || !password || password.length < 8) {
  throw new Error("Informe e-mail e senha (mínimo 8 caracteres).");
}

const db = localDb();
const data = { name: "Admin Teste", passwordHash: await hashPassword(password), role: "ADMIN" as const, active: true };
await db.user.upsert({
  where: { email: email.toLowerCase() },
  create: { ...data, email: email.toLowerCase() },
  update: data,
});
console.log("Administrador de teste pronto no banco local.");
await db.$disconnect();
