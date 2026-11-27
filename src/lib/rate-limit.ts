// Limite simples em memória (suficiente para uma única instância do site).
import { headers } from "next/headers";

const hits = new Map<string, number[]>();

export async function tooMany(scope: string, limit: number, windowMs: number): Promise<boolean> {
  // O último endereço da lista é o acrescentado pelo proxy do Coolify.
  const forwarded = (await headers()).get("x-forwarded-for")?.split(",").pop()?.trim();
  const key = `${scope}:${forwarded ?? "local"}`;
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((time) => now - time < windowMs);
  recent.push(now);
  hits.set(key, recent);
  if (hits.size > 5000) hits.clear();
  return recent.length > limit;
}
