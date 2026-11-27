// Cria o primeiro administrador. Pode rodar várias vezes: não altera quem já existe.
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { hashPassword } from "../src/lib/password";

const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });

if ((await db.user.count({ where: { role: "ADMIN" } })) === 0) {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;
  if (!email || !password || password.length < 8 || password === "troque-esta-senha") {
    throw new Error("Defina ADMIN_EMAIL e ADMIN_PASSWORD (mínimo 8 caracteres) antes de rodar o seed.");
  }
  await db.user.create({
    data: { name: "Administrador", email, passwordHash: await hashPassword(password), role: "ADMIN" },
  });
  console.log("Administrador criado.");
}
await db.$disconnect();
