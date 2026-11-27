import "dotenv/config";
import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  // Sem DATABASE_URL (ex.: durante o build) o `prisma generate` ainda funciona.
  datasource: { url: process.env.DATABASE_URL ?? "postgresql://sem-banco@localhost:5432/sem-banco" },
});
