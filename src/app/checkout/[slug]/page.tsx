import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/ActionForm";
import { MaskedInput } from "@/components/MaskedInput";
import { buyerDefaults } from "@/lib/account";
import { requireAccount } from "@/lib/auth";
import { db } from "@/lib/db";
import { CATEGORY_LABEL, lineTitle, money } from "@/lib/format";
import { hasValidTicket, resolveProducts, resolveSelection, UserError } from "@/lib/orders";
import { maskCpf, seatCategory } from "@/lib/rules";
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
  // "q_" são ingressos (por preço do lote) e "r_" são produtos.
  const chosen = Object.entries(await searchParams).filter(([key]) => /^[qr]_/.test(key));
  // A escolha vai junto para a compra continuar depois do cadastro.
  const user = await requireAccount(`/checkout/${slug}?${new URLSearchParams(chosen)}`, "/cadastro");
  const selection = chosen.filter(([key]) => key.startsWith("q_")).map(([key, value]) => ({ priceId: key.slice(2), quantity: Number(value) }));
  const wanted = chosen.filter(([key]) => key.startsWith("r_")).map(([key, value]) => ({ productId: key.slice(2), quantity: Number(value) }));
  if (!event.published && user.role !== "ADMIN") notFound();
  const mine = await buyerDefaults(user);

  let items: Awaited<ReturnType<typeof resolveSelection>> = [];
  let products: Awaited<ReturnType<typeof resolveProducts>> = [];
  try {
    if (selection.some((item) => item.quantity > 0)) items = await resolveSelection(event.id, selection);
    products = await resolveProducts(event.id, wanted);
    if (items.length + products.length === 0) throw new UserError("Escolha pelo menos um ingresso ou produto.");
    if (items.length === 0 && !(await hasValidTicket(db, user.id, event.id))) {
      throw new UserError("Os produtos são vendidos junto com o ingresso, ou depois para quem já tem ingresso deste evento.");
    }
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
  const total = [...items, ...products].reduce((sum, i) => sum + i.quantity * i.unitPriceCents, 0);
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
        {products.map((product) => (
          <div className="total-line" key={product.productId}>
            <span>{product.quantity}x {product.name}</span>
            <span>{money(product.quantity * product.unitPriceCents)}</span>
          </div>
        ))}
        {products.length > 0 && <p className="muted small-text">Produtos: retirada na portaria, mostrando o QR Code do ingresso.</p>}
        <div className="total-line big">
          <span>Total</span>
          <span>{money(total)}</span>
        </div>
      </section>
      <section className="card">
        <h2>Seus dados</h2>
        {mine.returning && <p className="alert success">Preenchemos com os dados da sua última compra. Confira e continue.</p>}
        <p className="muted small-text">
          {items.length ? "Os ingressos ficam" : "A compra fica"} na conta {user.email}. Para usar outra, <Link href="/sair"><u>saia desta</u></Link>.
        </p>
        <ActionForm action={createOrder.bind(null, event.id)}>
          <div className="form-grid">
            <label className="full">Nome completo<input name="name" required defaultValue={mine.name} autoComplete="name" /></label>
            {mine.cpfLocked ? (
              <label>CPF da sua conta<input value={maskCpf(mine.cpf)} readOnly disabled /></label>
            ) : (
              <label>CPF<MaskedInput mask="cpf" name="cpf" required defaultValue={mine.cpf} autoComplete="off" /></label>
            )}
            {items.length > 0 && (
              <label>Data de nascimento<input name="birthDate" required type="date" min="1900-01-01" autoComplete="bday" defaultValue={mine.birthDate} /></label>
            )}
            <label className="full">WhatsApp com DDD<MaskedInput mask="phone" name="phone" required autoComplete="tel" defaultValue={mine.phone} /></label>
            <label className="full">E-mail<input name="email" required type="email" defaultValue={user.email} autoComplete="email" /></label>
          </div>
          {items.length > 0 && <TicketHolders tickets={tickets} companions={mine.companions} />}
          {chosen
            .filter(([, value]) => Number(value) > 0)
            .map(([key, value]) => (
              <input key={key} type="hidden" name={key} value={value} />
            ))}
          {items.length > 0 && <p className="muted small-text" style={{ marginTop: 14 }}>O cupom de desconto é aplicado no próximo passo.</p>}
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
