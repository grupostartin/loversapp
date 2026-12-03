"use server";

import { revalidatePath } from "next/cache";
import { readCpf } from "@/lib/account";
import { requireRole } from "@/lib/auth";
import { db } from "@/lib/db";
import { whatsappLink } from "@/lib/format";
import { field, handle, required, type FormState } from "@/lib/forms";
import { UserError } from "@/lib/orders";
import { hashPassword } from "@/lib/password";
import { createReset } from "@/lib/password-reset";
import { maskCpf, slugify } from "@/lib/rules";
import { appUrl } from "@/lib/url";

const STAFF = ["ADMIN", "PROMOTER", "DOOR"] as const;

function newPassword(data: FormData): string {
  const password = String(data.get("password") ?? "");
  if (password.length < 8) throw new UserError("A senha precisa ter pelo menos 8 caracteres.");
  return password;
}

export async function createMember(_state: FormState, data: FormData): Promise<FormState> {
  await requireRole("ADMIN");
  return handle(async () => {
    const name = required(data, "name", "nome", 120);
    const email = required(data, "email", "e-mail", 160).toLowerCase();
    const role = STAFF.find((r) => r === field(data, "role"));
    if (!role) throw new UserError("Escolha a função.");
    const password = newPassword(data);
    if (await db.user.findUnique({ where: { email } })) throw new UserError("Já existe um usuário com este e-mail.");

    let slug = "";
    if (role === "PROMOTER") {
      slug = slugify(field(data, "slug") || name);
      if (!slug) throw new UserError("Informe o nome do link.");
      if (await db.promoter.findUnique({ where: { slug } })) throw new UserError("Este link já está em uso.");
    }
    await db.user.create({
      data: {
        name,
        email,
        role,
        passwordHash: await hashPassword(password),
        ...(role === "PROMOTER"
          ? { promoter: { create: { slug, canManageList: data.get("canManageList") === "on" } } }
          : {}),
      },
    });
    revalidatePath("/admin/equipe");
    return `${name} cadastrado(a).`;
  });
}

export async function memberCommand(userId: string, _state: FormState, data: FormData): Promise<FormState> {
  const me = await requireRole("ADMIN");
  return handle(async () => {
    const user = await db.user.findUniqueOrThrow({ where: { id: userId }, include: { promoter: true } });
    const command = field(data, "command");
    if (command === "active") {
      if (user.id === me.id) throw new UserError("Você não pode desativar a própria conta.");
      await db.user.update({ where: { id: userId }, data: { active: !user.active } });
      await db.session.deleteMany({ where: { userId } });
    } else if (command === "list" && user.promoter) {
      await db.promoter.update({
        where: { id: user.promoter.id },
        data: { canManageList: !user.promoter.canManageList },
      });
    } else if (command === "password") {
      await db.user.update({ where: { id: userId }, data: { passwordHash: await hashPassword(newPassword(data)) } });
      if (user.id !== me.id) await db.session.deleteMany({ where: { userId } });
      return "Senha alterada.";
    }
    revalidatePath("/admin/equipe");
  });
}

export type ResetState = {
  error?: string;
  result?: {
    name: string;
    email: string;
    link: string;
    /** Dados da última compra, para o suporte conferir quem está pedindo. */
    buyer: { cpf: string; send: string } | null;
  };
};

/** Suporte: corrige ou libera o CPF de uma conta (digitado errado, ou usado por outra pessoa). */
export async function setCustomerCpf(_state: FormState, data: FormData): Promise<FormState> {
  await requireRole("ADMIN");
  return handle(async () => {
    const email = field(data, "email", 160).toLowerCase();
    const user = await db.user.findUnique({ where: { email } });
    if (!user) throw new UserError("Nenhuma conta com este e-mail.");
    const typed = field(data, "cpf", 30);
    const cpf = typed ? readCpf(typed) : null;
    const owner = cpf ? await db.user.findUnique({ where: { cpf } }) : null;
    if (owner && owner.id !== user.id) {
      throw new UserError(`Este CPF está na conta ${owner.email}. Libere lá primeiro (deixe o campo CPF vazio).`);
    }
    await db.user.update({ where: { id: user.id }, data: { cpf } });
    return cpf ? `CPF de ${user.name} salvo.` : `CPF liberado. ${user.name} informa o CPF na próxima compra.`;
  });
}

/** Suporte: gera o link de nova senha de um cliente que esqueceu a dele. */
export async function createCustomerReset(_state: ResetState, data: FormData): Promise<ResetState> {
  await requireRole("ADMIN");
  const email = field(data, "email", 160).toLowerCase();
  const user = await db.user.findUnique({
    where: { email },
    include: { orders: { orderBy: { createdAt: "desc" }, take: 1 } },
  });
  if (!user) return { error: "Nenhuma conta com este e-mail." };
  if (user.role !== "CUSTOMER") return { error: "Conta da equipe: use Gerenciar e depois Trocar senha." };
  if (!user.active) return { error: "Esta conta está desativada." };

  const link = `${await appUrl()}/nova-senha/${await createReset(user.id)}`;
  const order = user.orders[0];
  const message = `Olá! Para criar sua nova senha no LoversApp, abra este link (vale uma vez): ${link}`;
  return {
    result: {
      name: user.name,
      email: user.email,
      link,
      buyer: order
        ? {
            cpf: maskCpf(order.buyerCpf),
            send: whatsappLink(order.buyerPhone, message),
          }
        : null,
    },
  };
}
