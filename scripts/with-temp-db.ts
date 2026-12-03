// Sobe um PostgreSQL descartável, aplica as migrações, roda o comando pedido e apaga tudo.
// Não toca no banco do .env. Uso: tsx scripts/with-temp-db.ts <comando> [argumentos]
import EmbeddedPostgres from "embedded-postgres";
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";

const freePort = () =>
  new Promise<number>((resolve) => {
    const server = createServer().listen(0, "127.0.0.1", () => {
      const { port } = server.address() as { port: number };
      server.close(() => resolve(port));
    });
  });

const command = process.argv.slice(2);
if (command.length === 0) throw new Error("Informe o comando a rodar.");

const port = await freePort();
const password = randomBytes(12).toString("hex");
const databaseDir = mkdtempSync(join(tmpdir(), "loversapp-teste-"));
const postgres = new EmbeddedPostgres({
  databaseDir,
  user: "postgres",
  password,
  port,
  persistent: true, // a pasta é apagada abaixo, com novas tentativas (o Windows demora a soltar os arquivos)
  initdbFlags: ["--encoding=UTF8", "--locale=C"],
  onLog: () => {},
});

let status = 1;
await postgres.initialise();
await postgres.start();
try {
  await postgres.createDatabase("teste");
  const env = { ...process.env, DATABASE_URL: `postgresql://postgres:${password}@127.0.0.1:${port}/teste`, PAYMENT_MODE: "test", ASAAS_API_KEY: "" };
  const run = (line: string) => spawnSync(line, { stdio: "inherit", shell: true, env }).status ?? 1;
  status = run("npx prisma migrate deploy");
  if (status === 0) status = run(command.map((part) => (part.includes(" ") ? `"${part}"` : part)).join(" "));
} finally {
  await postgres.stop();
  try {
    rmSync(databaseDir, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
  } catch {
    console.warn(`Sobrou a pasta temporária ${databaseDir}.`);
  }
}
process.exit(status);
