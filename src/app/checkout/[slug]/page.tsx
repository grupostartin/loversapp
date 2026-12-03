import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/ActionForm";
import { requireAccount } from "@/lib/auth";
import { db } from "@/lib/db";
import { CATEGORY_LABEL, lineTitle, money } from "@/lib/format";
import { resolveSelection, UserError } from "@/lib/orders";
import { seatCategory } from "@/lib/rules";
import { createOrder } from "./actions";
import { TicketHolders } from "./TicketHolders";

export default async function Checkout({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string>>;
}) {
  const { slug } = await params;
  const event = await db.event.findUnique({ where: { slug } });
  if (!event) notFound();
  const chosen = Object.entries(await searchParams).filter(([key]) => key.startsWith("q_"));
  // A escolha vai junto para a compra continuar depois do cadastro.
  const user = await requireAccount(`/checkout/${slug}?${new URLSearchParams(chosen)}`, "/cadastro");
  const selection = chosen.map(([key, value]) => ({ priceId: key.slice(2), quantity: Number(value) }));

  let items: Awaited<ReturnType<typeof resolveSelection>>;
  try {
    items = await resolveSelection(event.id, selection);
  } catch (error) {
    if (!(error instanceof UserError)) throw error;
    return (
      <div className="card medium">
        <p className="alert error">{error.message}</p>
        <p style={{ marginTop: 16 }}>
          <Link className="btn" href={`/evento/${slug}`}>Voltar ao evento</Link>
        </p>
      </div>
    );
  }
  const total = items.reduce((sum, i) => sum + i.quantity * i.unitPriceCents, 0);
  const tickets = items.flatMap((item) =>
    Array.from({ length: item.quantity * item.people }, (_, n) => ({
      key: `${item.priceId}_${n}`,
      label: [item.label, CATEGORY_LABEL[seatCategory(item, n)], item.name].filter(Boolean).join(" · "),
    })),
  );

  return (
    <div className="container medium">
      <section className="card">
        <h1>{event.title}</h1>
        {items.map((item) => (
          <div className="total-line" key={item.priceId}>
            <span>
              {item.quantity}x {lineTitle(item)}
              <small className="muted"> {item.label}</small>
            </span>
            <span>{money(item.quantity * item.unitPriceCents)}</span>
          </div>
        ))}
        <div className="total-line big">
          <span>Total</span>
          <span>{money(total)}</span>
        </div>
      </section>
      <section className="card">
        <h2>Seus dados</h2>
        <p className="muted small-text">
          Os ingressos ficam na conta {user.email}. Para usar outra, <Link href="/sair"><u>saia desta</u></Link>.
        </p>
        <ActionForm action={createOrder.bind(null, event.id)}>
          <div className="form-grid">
            <label className="full">Nome completo<input name="name" required defaultValue={user.name} autoComplete="name" /></label>
            <label>CPF<input name="cpf" required inputMode="numeric" /></label>
            <label>Data de nascimento<input name="birthDate" required type="date" min="1900-01-01" autoComplete="bday" /></label>
            <label className="full">WhatsApp com DDD<input name="phone" required type="tel" autoComplete="tel" /></label>
            <label className="full">E-mail<input name="email" required type="email" defaultValue={user.email} autoComplete="email" /></label>
          </div>
          <TicketHolders tickets={tickets} />
          {selection
            .filter((s) => s.quantity > 0)
            .map((s) => (
              <input key={s.priceId} type="hidden" name={`q_${s.priceId}`} value={s.quantity} />
            ))}
          <p className="muted small-text" style={{ marginTop: 14 }}>O cupom de desconto é aplicado no próximo passo.</p>
          <p className="muted small-text">
            Ao continuar, você concorda com os <Link href="/termos" target="_blank"><u>Termos de uso</u></Link>, a{" "}
            <Link href="/privacidade" target="_blank"><u>Política de privacidade</u></Link> e a{" "}
            <Link href="/reembolso" target="_blank"><u>Política de reembolso</u></Link>. Informe os dados de acompanhantes
            só com o conhecimento deles ou, se forem menores, dos responsáveis.
          </p>
          <button className="btn block">Continuar para o pagamento</button>
        </ActionForm>
      </section>
    </div>
  );
}
