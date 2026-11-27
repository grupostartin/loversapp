"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth";
import { db } from "@/lib/db";
import { field, handle, required, type FormState } from "@/lib/forms";
import { UserError } from "@/lib/orders";
import { hashPassword } from "@/lib/password";
import { slugify } from "@/lib/rules";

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
