import type { Product } from "@/generated/prisma/client";
import { ActionForm } from "@/components/ActionForm";
import { Modal } from "@/components/Modal";
import { db } from "@/lib/db";
import { centsToInput, money } from "@/lib/format";
import { removeProduct, saveProduct } from "../actions";

/** Produtos do evento (copo, abadá, pulseira): vendidos à parte e retirados na portaria. */
export async function ProductsTab({ eventId }: { eventId: string }) {
  const [products, delivered] = await Promise.all([
    db.product.findMany({
      where: { eventId },
      orderBy: [{ position: "asc" }, { id: "asc" }],
      include: { _count: { select: { items: true } } },
    }),
    db.orderProduct.groupBy({
      by: ["productId"],
      where: { deliveredAt: { not: null }, order: { eventId } },
      _sum: { quantity: true },
    }),
  ]);
  const handed = new Map(delivered.map((row) => [row.productId, row._sum.quantity ?? 0]));

  return (
    <>
      <div className="toolbar">
        <p className="muted">
          Vendidos à parte do ingresso, junto na compra ou depois para quem já tem ingresso. A retirada é na portaria.
        </p>
        <Modal label="+ Adicionar produto" title="Novo produto">
          <ActionForm action={saveProduct.bind(null, eventId, null)} resetOnSuccess>
            <ProductFields />
            <div className="form-actions"><button className="btn">Salvar</button></div>
          </ActionForm>
        </Modal>
      </div>
      {products.length === 0 && <p className="card muted">Nenhum produto ainda.</p>}
      <ul className="product-list">
        {products.map((product) => (
          <li key={product.id} className="card">
            <div className="product-head">
              {product.imageId ? <img src={`/api/img/${product.imageId}`} alt="" /> : <span className="product-blank" aria-hidden="true" />}
              <div>
                <strong>{product.name || "Sem nome"}</strong>
                <span>{product.priceCents > 0 ? money(product.priceCents) : "Sem preço: só aparece na página"}</span>
                {!product.active && <span className="badge warn">Escondido</span>}
              </div>
            </div>
            {(product.priceCents > 0 || product._count.items > 0) && (
              <p className="muted small-text">
                Vendidos {product.sold} de {product.quantity}
                {product.reserved > 0 && ` · ${product.reserved} aguardando pagamento`}
                {` · entregues ${handed.get(product.id) ?? 0}`}
              </p>
            )}
            <div className="row">
              <Modal label="Editar" title="Editar produto" className="btn secondary small">
                <ActionForm action={saveProduct.bind(null, eventId, product.id)}>
                  <ProductFields product={product} />
                  <div className="form-actions"><button className="btn">Salvar</button></div>
                </ActionForm>
              </Modal>
              {product._count.items === 0 && (
                <ActionForm action={removeProduct.bind(null, eventId)} confirm="Remover este produto?">
                  <button className="btn secondary small" name="id" value={product.id}>Remover</button>
                </ActionForm>
              )}
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}

function ProductFields({ product }: { product?: Product }) {
  return (
    <div className="form-stack">
      <label>Nome<input name="name" required maxLength={80} defaultValue={product?.name} placeholder="Copo, abadá M, pulseira..." /></label>
      <div className="form-grid pair">
        <label>
          Preço (R$)
          <input name="price" inputMode="decimal" defaultValue={product?.priceCents ? centsToInput(product.priceCents) : ""} placeholder="0,00" />
        </label>
        <label>
          Quantidade total
          <input name="quantity" type="number" inputMode="numeric" min={0} defaultValue={product ? product.quantity : ""} />
        </label>
      </div>
      <p className="field-hint">Sem preço, o produto só aparece na página, sem venda. Tamanhos diferentes são produtos diferentes.</p>
      <label>
        {product?.imageId ? "Trocar foto" : "Foto"} <small>opcional</small>
        <input type="file" name="image" accept="image/jpeg,image/png,image/webp" />
        <span className="field-hint">Até 5 MB.</span>
      </label>
      {product?.imageId && (
        <label className="check"><span>Remover a foto atual</span><input type="checkbox" name="removeImage" /></label>
      )}
      <label className="check">
        <span>Aparece na página do evento</span>
        <input type="checkbox" name="active" defaultChecked={product?.active ?? true} />
      </label>
    </div>
  );
}
