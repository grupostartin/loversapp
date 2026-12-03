// Temporário: semeia um banco descartável e sobe o site na porta 3005. Apagar depois.
import { spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { db } from "../src/lib/db";
import { hashPassword } from "../src/lib/password";

const STOP = "C:/Users/pedro/AppData/Local/Temp/claude/s/861214219647/scratchpad/stop";
await db.user.create({ data: { name: "Admin Teste", email: "admin@teste.local", role: "ADMIN", passwordHash: await hashPassword("senha-de-teste-local") } });
const event = await db.event.create({
  data: { slug: "festa-portaria", title: "Festa da Portaria", startsAt: new Date(Date.now() + 5 * 3600_000), published: false, sectors: { create: { name: "Pista" } } },
  include: { sectors: true },
});
const order = await db.order.create({
  data: { code: "pedido-teste-portaria", eventId: event.id, buyerName: "Mariana Alves de Souza", buyerCpf: "52998224725", buyerEmail: "mariana@example.com", buyerPhone: "31999998888", subtotalCents: 10000, totalCents: 10000, status: "PAID", paidAt: new Date() },
});
for (const [n, name] of ["Mariana Alves de Souza", "João Pedro Ribeiro"].entries()) {
  await db.ticket.create({ data: { code: `ingresso-teste-${n}`, eventId: event.id, sectorId: event.sectors[0].id, orderId: order.id, category: "UNISSEX", holderName: name, holderBirthDate: new Date("1998-04-12"), holderCpf: n === 0 ? "52998224725" : null } });
}
await db.$disconnect();
const server = spawn("npx next start -p 3005", { shell: true, stdio: "inherit" });
const timer = setInterval(() => {
  if (!existsSync(STOP)) return;
  clearInterval(timer);
  spawnSync(`taskkill /pid ${server.pid} /T /F`, { shell: true });
  process.exit(0);
}, 1000);
