"use server";

import { redirect } from "next/navigation";
import { assertCpfFree, CPF_TAKEN, isTaken, readCpf } from "@/lib/account";
import { createSession, destroySession, homeFor } from "@/lib/auth";
import { db } from "@/lib/db";
import { field, handle, required, type FormState } from "@/lib/forms";
import { UserError } from "@/lib/orders";
import { hashPassword, verifyPassword } from "@/lib/password";
import { tooMany } from "@/lib/rate-limit";
import { safeNext } from "@/lib/rules";

export async function login(_state: FormState, data: FormData): Promise<FormState> {
  return handle(async () => {
    if (await tooMany("login", 10, 600_000)) throw new UserError("Muitas tentativas. Aguarde 10 minutos.");
    const email = field(data, "email", 160).toLowerCase();
    const user = await db.user.findUnique({ where: { email } });
    const valid = user?.active && (await verifyPassword(String(data.get("password") ?? ""), user.passwordHash));
    if (!user || !valid) throw new UserError("E-mail ou senha incorretos.");
    await createSession(user.id);
    redirect(safeNext(field(data, "next", 1000)) ?? homeFor(user.role));
  });
}

export async function register(_state: FormState, data: FormData): Promise<FormState> {
  return handle(async () => {
    if (await tooMany("cadastro", 5, 600_000)) throw new UserError("Muitas tentativas. Aguarde 10 minutos.");
    const name = required(data, "name", "nome", 120);
    const email = required(data, "email", "e-mail", 160).toLowerCase();
    const cpf = readCpf(required(data, "cpf", "CPF", 30));
    const password = String(data.get("password") ?? "");
    if (password.length < 8) throw new UserError("A senha precisa ter pelo menos 8 caracteres.");
    if (data.get("terms") !== "on") throw new UserError("Para criar a conta, aceite os termos e a política de privacidade.");
    if (await db.user.findUnique({ where: { email } })) throw new UserError("Já existe uma conta com este e-mail.");
    await assertCpfFree(cpf);
    const user = await db.user
      .create({ data: { name, email, cpf, passwordHash: await hashPassword(password), termsAcceptedAt: new Date() } })
      .catch((error) => {
        // Dois cadastros ao mesmo tempo: o banco barra o segundo.
        throw isTaken(error) ? new UserError(CPF_TAKEN) : error;
      });
    await createSession(user.id);
    redirect(safeNext(field(data, "next", 1000)) ?? "/meus-ingressos");
  });
}

export async function logout() {
  await destroySession();
  redirect("/");
}
