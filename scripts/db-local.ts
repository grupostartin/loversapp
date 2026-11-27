// PostgreSQL local só para desenvolvimento. Em produção usamos o banco do Coolify.
// Os dados ficam fora do OneDrive para a sincronização não corromper o banco.
import "dotenv/config";
import EmbeddedPostgres from "embedded-postgres";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const url = new URL(process.env.DATABASE_URL ?? "");
if (!["localhost", "127.0.0.1"].includes(url.hostname)) {
  throw new Error("DATABASE_URL não aponta para um banco local.");
}

const databaseDir = join(process.env.LOCALAPPDATA ?? homedir(), "loversapp-pgdata");
const postgres = new EmbeddedPostgres({
  databaseDir,
  user: url.username,
  password: url.password,
  port: Number(url.port),
  persistent: true,
  initdbFlags: ["--encoding=UTF8", "--locale=C"],
});

if (!existsSync(join(databaseDir, "PG_VERSION"))) await postgres.initialise();
await postgres.start();
await postgres.createDatabase(url.pathname.slice(1)).catch(() => {});
console.log(`PostgreSQL local pronto na porta ${url.port}. Ctrl+C para parar.`);

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => void postgres.stop().then(() => process.exit(0)));
}
setInterval(() => {}, 60_000);
