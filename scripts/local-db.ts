// Conexão para scripts. Por padrão recusa qualquer banco que não seja deste computador,
// para dados de teste não irem parar no site no ar sem querer.
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";

export function openDb(allowOnline = false) {
  const url = new URL(process.env.DATABASE_URL ?? "");
  if (!allowOnline && !["localhost", "127.0.0.1"].includes(url.hostname)) {
    throw new Error("DATABASE_URL não aponta para um banco local. Nada foi feito.");
  }
  return new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
}

/** Sempre só local (ex.: criar administrador de teste). */
export const localDb = () => openDb(false);
