/** WhatsApp do suporte. O número não aparece escrito no site: só os botões que abrem a conversa. */
const SUPPORT_PHONE = "31982781618";

// O texto pronto não leva dados da pessoa: ela informa o e-mail na conversa.
const chat = (text: string) => `https://wa.me/55${SUPPORT_PHONE}?text=${encodeURIComponent(text)}`;

export const supportLink = chat("Olá! Esqueci minha senha no LoversApp e preciso recuperar minha conta.");

/** Botão flutuante, rodapé e textos legais. */
export const helpLink = chat("Olá! Preciso de ajuda no LoversApp.");
