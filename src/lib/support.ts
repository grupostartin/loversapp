/** WhatsApp do suporte, mostrado a quem não consegue entrar na conta. */
export const SUPPORT_PHONE = "31982781618";

// O texto pronto não leva dados da pessoa: ela informa o e-mail na conversa.
export const supportLink = `https://wa.me/55${SUPPORT_PHONE}?text=${encodeURIComponent(
  "Olá! Esqueci minha senha no LoversApp e preciso recuperar minha conta.",
)}`;
