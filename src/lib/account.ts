// Conta do cliente: um CPF por conta, os dados lembrados para a próxima compra e a exclusão.
import type { User } from "@/generated/prisma/client";
import { db } from "./db";
import { localPhone } from "./format";
import { cancelOrder, UserError } from "./orders";
import { eventSituation, isValidCpf, onlyDigits, type Holder } from "./rules";

export const CPF_TAKEN = "Este CPF já tem uma conta. Entre nela ou fale com o suporte.";

export function readCpf(value: string): string {
  const cpf = onlyDigits(value);
  if (!isValidCpf(cpf)) throw new UserError("CPF inválido.");
  return cpf;
}

/** WhatsApp digitado de qualquer jeito -> só os números, sem o 55 do Brasil. */
export function readPhone(value: string): string {
  const digits = localPhone(onlyDigits(value));
  if (digits.length < 10 || digits.length > 13) throw new UserError("Informe o WhatsApp com DDD.");
  return digits;
}

export const isTaken = (error: unknown) => (error as { code?: string }).code === "P2002";

/** Recusa um CPF que já é de outra conta. */
export async function assertCpfFree(cpf: string, userId?: string) {
  const owner = await db.user.findUnique({ where: { cpf }, select: { id: true } });
  if (owner && owner.id !== userId) throw new UserError(CPF_TAKEN);
}

/** Grava o CPF na conta que ainda não tem; quem já tem continua com o seu. Devolve o CPF da conta. */
export async function claimCpf(userId: string, typed: string): Promise<string> {
  const current = await db.user.findUniqueOrThrow({ where: { id: userId }, select: { cpf: true } });
  if (current.cpf) return current.cpf;
  const cpf = readCpf(typed);
  try {
    // `cpf: null` na condição: dois envios ao mesmo tempo não trocam o CPF já gravado.
    await db.user.updateMany({ where: { id: userId, cpf: null }, data: { cpf } });
  } catch (error) {
    if (isTaken(error)) throw new UserError(CPF_TAKEN);
    throw error;
  }
  return (await db.user.findUniqueOrThrow({ where: { id: userId }, select: { cpf: true } })).cpf!;
}

export interface Companion {
  name: string;
  birthDate: string;
}

export interface BuyerDefaults {
  name: string;
  cpf: string;
  cpfLocked: boolean;
  birthDate: string;
  phone: string;
  companions: Companion[];
  /** Há uma compra anterior de onde os dados vieram. */
  returning: boolean;
}

/** O formulário de compra já preenchido com a conta e, no que faltar, com as compras anteriores. */
export async function buyerDefaults(user: Pick<User, "id" | "name" | "cpf" | "phone" | "birthDate">): Promise<BuyerDefaults> {
  const orders = await db.order.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "desc" },
    take: 10,
    select: { buyerCpf: true, buyerPhone: true, items: { select: { holders: true } } },
  });
  const last = orders[0];
  const holders = orders.flatMap((order) => order.items.flatMap((item) => item.holders as unknown as Holder[]));
  const own = holders.find((holder) => holder.cpf);

  // Conta antiga, sem CPF: sugere o da última compra, se nenhuma outra conta já ficou com ele.
  let cpf = user.cpf ?? "";
  if (!cpf && last && !(await db.user.findUnique({ where: { cpf: last.buyerCpf }, select: { id: true } }))) cpf = last.buyerCpf;

  const companions = new Map<string, Companion>();
  for (const { name, birthDate, cpf: isOwn } of holders) {
    const key = `${name.toLowerCase()}|${birthDate}`;
    if (!isOwn && !companions.has(key)) companions.set(key, { name, birthDate });
  }
  return {
    name: user.name,
    cpf,
    cpfLocked: Boolean(user.cpf),
    birthDate: user.birthDate?.toISOString().slice(0, 10) ?? own?.birthDate ?? "",
    phone: user.phone ?? last?.buyerPhone ?? "",
    companions: [...companions.values()].slice(0, 20),
    returning: Boolean(last),
  };
}

/** Guarda o que foi digitado nesta compra. O nome da equipe não muda: ele aparece nos relatórios. */
export async function rememberBuyer(user: Pick<User, "id" | "role">, data: { name: string; phone: string; birthDate?: string }) {
  await db.user.update({
    where: { id: user.id },
    data: {
      phone: data.phone,
      ...(data.birthDate ? { birthDate: new Date(`${data.birthDate}T00:00:00Z`) } : {}),
      ...(user.role === "CUSTOMER" ? { name: data.name } : {}),
    },
  });
}

/** Por que a conta ainda não pode ser excluída: algo comprado ou a receber ficaria sem acesso. */
export async function deletionProblem(userId: string, now = new Date()): Promise<string | null> {
  const orders = await db.order.findMany({
    where: { userId },
    select: {
      status: true,
      event: true,
      tickets: { where: { status: "VALID", checkedInAt: null }, select: { id: true } },
      products: { where: { deliveredAt: null }, select: { id: true } },
      payments: { where: { status: "REFUND_PENDING" }, select: { id: true } },
    },
  });
  if (orders.some((order) => order.payments.length > 0)) {
    return "Há uma devolução em andamento. Quando o dinheiro voltar, você pode excluir a conta.";
  }
  const open = orders.some((order) => {
    const situation = eventSituation(order.event, now);
    if (order.status !== "PAID" || situation === "FINISHED" || situation === "CANCELLED") return false;
    return order.tickets.length > 0 || order.products.length > 0;
  });
  return open ? "Você tem ingressos ou produtos de um evento que ainda vai acontecer. Use-os antes ou fale com o suporte." : null;
}

/** Exclui a conta. Os pedidos ficam (obrigação fiscal), mas sem ligação com ela; o CPF é liberado. */
export async function deleteAccount(userId: string) {
  const problem = await deletionProblem(userId);
  if (problem) throw new UserError(problem);
  const pending = await db.order.findMany({ where: { userId, status: "PENDING" }, select: { id: true } });
  for (const { id } of pending) await cancelOrder(id, "Conta excluída");
  await db.user.delete({ where: { id: userId } });
}
