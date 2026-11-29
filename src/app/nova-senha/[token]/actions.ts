"use server";

import { redirect } from "next/navigation";
import { createSession } from "@/lib/auth";
import { handle, type FormState } from "@/lib/forms";
import { UserError } from "@/lib/orders";
import { consumeReset } from "@/lib/password-reset";
import { tooMany } from "@/lib/rate-limit";

export async function saveNewPassword(token: string, _state: FormState, data: FormData): Promise<FormState> {
  return handle(async () => {
    if (await tooMany("nova-senha", 10, 600_000)) throw new UserError("Muitas tentativas. Aguarde 10 minutos.");
    const password = String(data.get("password") ?? "");
    if (password.length < 8) throw new UserError("A senha precisa ter pelo menos 8 caracteres.");
    if (password !== String(data.get("confirm") ?? "")) throw new UserError("As duas senhas estão diferentes.");
    const userId = await consumeReset(token, password);
    if (!userId) throw new UserError("Este link não vale mais. Peça um novo ao suporte.");
    await createSession(userId);
    redirect("/meus-ingressos");
  });
}
