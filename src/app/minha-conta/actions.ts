"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { claimCpf, deleteAccount, isTaken, readPhone } from "@/lib/account";
import { currentUser, destroySession, endOtherSessions } from "@/lib/auth";
import { db } from "@/lib/db";
import { field, handle, required, type FormState } from "@/lib/forms";
import { UserError } from "@/lib/orders";
import { hashPassword, verifyPassword } from "@/lib/password";
import { tooMany } from "@/lib/rate-limit";
import { parseBirthDate } from "@/lib/rules";

/** Toda ação daqui vale só para a própria conta, tirada da sessão. */
async function mine() {
  const user = await currentUser();
  if (!user) redirect("/entrar?next=/minha-conta");
  return user;
}

/** O que muda o acesso à conta pede a senha atual. */
async function confirmPassword(passwordHash: string, data: FormData) {
  if (await tooMany("conta", 10, 600_000)) throw new UserError("Muitas tentativas. Aguarde 10 minutos.");
  if (!(await verifyPassword(String(data.get("current") ?? ""), passwordHash))) throw new UserError("Senha atual incorreta.");
}

export async function saveProfile(_state: FormState, data: FormData): Promise<FormState> {
  const user = await mine();
  return handle(async () => {
    const name = required(data, "name", "nome", 120);
    const typedPhone = field(data, "phone", 30);
    const birth = field(data, "birthDate", 10);
    const birthDate = birth ? parseBirthDate(birth) : null;
    if (birth && !birthDate) throw new UserError("Informe uma data de nascimento válida.");
    const phone = typedPhone ? readPhone(typedPhone) : null;
    const cpf = field(data, "cpf", 30);
    if (!user.cpf && cpf) await claimCpf(user.id, cpf);
    await db.user.update({ where: { id: user.id }, data: { name, phone, birthDate } });
    revalidatePath("/", "layout");
  });
}

export async function changeEmail(_state: FormState, data: FormData): Promise<FormState> {
  const user = await mine();
  return handle(async () => {
    const email = required(data, "email", "e-mail", 160).toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new UserError("E-mail inválido.");
    await confirmPassword(user.passwordHash, data);
    await db.user.update({ where: { id: user.id }, data: { email } }).catch((error) => {
      throw isTaken(error) ? new UserError("Já existe uma conta com este e-mail.") : error;
    });
    revalidatePath("/minha-conta");
    return "E-mail trocado. Use o novo para entrar.";
  });
}

export async function changePassword(_state: FormState, data: FormData): Promise<FormState> {
  const user = await mine();
  return handle(async () => {
    const password = String(data.get("password") ?? "");
    if (password.length < 8) throw new UserError("A senha nova precisa ter pelo menos 8 caracteres.");
    if (password !== String(data.get("confirm") ?? "")) throw new UserError("As duas senhas estão diferentes.");
    await confirmPassword(user.passwordHash, data);
    await db.user.update({ where: { id: user.id }, data: { passwordHash: await hashPassword(password) } });
    await db.passwordReset.deleteMany({ where: { userId: user.id } });
    await endOtherSessions(user.id);
    return "Senha trocada. Nos outros aparelhos será preciso entrar de novo.";
  });
}

export async function removeAccount(_state: FormState, data: FormData): Promise<FormState> {
  const user = await mine();
  return handle(async () => {
    // A equipe é desativada pelo administrador: excluir levaria junto links e relatórios.
    if (user.role !== "CUSTOMER") throw new UserError("Contas da equipe são desativadas pelo administrador.");
    if (field(data, "confirm", 20).toUpperCase() !== "EXCLUIR") throw new UserError("Digite EXCLUIR para confirmar.");
    await confirmPassword(user.passwordHash, data);
    await deleteAccount(user.id);
    await destroySession();
    redirect("/");
  });
}
