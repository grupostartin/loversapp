import Link from "next/link";
import { LegalPage } from "@/components/legal/LegalPage";
import { MAX_TICKETS_PER_ORDER } from "@/lib/orders";
import { RESERVATION_MINUTES } from "@/lib/rules";

export const metadata = { title: "Termos de uso" };

export default function Terms() {
  return (
    <LegalPage title="Termos de uso">
      <p>
        Estes termos valem para quem cria uma conta, compra ou usa ingressos neste site. Ao criar a conta ou concluir uma
        compra, você declara que leu e concorda com eles.
      </p>

      <h2>Conta</h2>
      <ul>
        <li>Para comprar e para ver seus ingressos é preciso ter uma conta. Cada CPF pode ter uma conta só.</li>
        <li>Informe dados verdadeiros e guarde sua senha. O que for feito com a sua conta é considerado feito por você.</li>
        <li>Se esquecer a senha, fale com o suporte. Podemos pedir informações para confirmar que a conta é sua.</li>
      </ul>

      <h2>Compra e pagamento</h2>
      <ul>
        <li>O preço depende do evento, do setor e do lote à venda no momento. Cada pedido aceita até {MAX_TICKETS_PER_ORDER} ingressos.</li>
        <li>
          Ao criar o pedido, os ingressos ficam reservados por {RESERVATION_MINUTES} minutos. Sem pagamento nesse prazo, a
          reserva acaba, o código Pix deixa de valer e eles voltam para a venda.
        </li>
        <li>A taxa do meio de pagamento é paga pelo comprador. O valor do Pix aparece antes de pagar; a do cartão e o parcelamento aparecem na página do cartão.</li>
        <li>Os ingressos são liberados depois que o provedor de pagamento confirma o valor.</li>
        <li>
          Se o pagamento chegar atrasado e não houver mais lugar, chegar em duplicidade ou com valor diferente, o dinheiro é
          devolvido.
        </li>
        <li>Cupons têm validade, limite de uso e podem valer só para um evento. Não são trocados por dinheiro.</li>
      </ul>

      <h2>Ingresso e entrada</h2>
      <ul>
        <li>Cada ingresso é nominal e tem um QR Code próprio, que vale para uma única entrada.</li>
        <li>Não publique nem compartilhe o QR Code: quem o apresentar primeiro entra.</li>
        <li>Leve um documento oficial com foto. A portaria pode conferir o nome e a data de nascimento.</li>
        <li>A meia-entrada exige a comprovação do benefício na portaria, com os documentos previstos em lei.</li>
        <li>A entrada de menores de idade segue a legislação e a classificação informada para o evento.</li>
        <li>A entrada e a permanência seguem a lei e as regras de segurança do local.</li>
        <li>Quem entra pela lista de convidados segue o horário e o valor informados na página do evento.</li>
      </ul>

      <h2>Produtos</h2>
      <ul>
        <li>Produtos do evento são vendidos à parte do ingresso: junto na compra ou depois, para quem já tem ingresso daquele evento.</li>
        <li>A retirada é na portaria do evento, mostrando o QR Code de um ingresso seu. Não há entrega em outro lugar.</li>
        <li>Cupons valem só para ingressos.</li>
      </ul>

      <h2>Mudanças, adiamento e cancelamento</h2>
      <p>
        Se um evento for adiado ou cancelado, o aviso aparece na página do evento e no seu pedido. As regras de devolução
        estão na <Link href="/reembolso">Política de reembolso</Link>.
      </p>

      <h2>Uso do site</h2>
      <p>
        Não é permitido tentar burlar o pagamento, a fila de lotes ou a portaria, usar programas para comprar em massa, nem
        revender ingresso falsificado ou duplicado. Pedidos feitos com fraude podem ser cancelados, sem prejuízo das medidas
        legais.
      </p>

      <h2>Privacidade</h2>
      <p>
        O tratamento dos seus dados está descrito na <Link href="/privacidade">Política de privacidade</Link>.
      </p>

      <h2>Lei aplicável</h2>
      <p>
        Vale a lei brasileira, inclusive o Código de Defesa do Consumidor. Você pode levar qualquer questão ao foro do seu
        domicílio. Podemos atualizar estes termos; a compra segue a versão em vigor no dia em que foi feita.
      </p>
    </LegalPage>
  );
}
