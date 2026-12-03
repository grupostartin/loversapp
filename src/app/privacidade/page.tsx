import { LegalPage } from "@/components/legal/LegalPage";

export const metadata = { title: "Política de privacidade" };

export default function Privacy() {
  return (
    <LegalPage title="Política de privacidade">
      <p>
        Explicamos aqui quais dados pessoais tratamos, para quê e quais são os seus direitos pela Lei Geral de Proteção de
        Dados (Lei 13.709/2018). Quem decide sobre esses dados (controlador) é a empresa identificada no fim desta página.
      </p>

      <h2>Dados que coletamos</h2>
      <ul>
        <li><strong>Conta:</strong> nome, CPF, e-mail e senha (guardada de forma embaralhada, que não permite ler o original). Depois da compra, também o WhatsApp e a data de nascimento, para preencher a próxima.</li>
        <li><strong>Compra:</strong> nome, CPF, data de nascimento, e-mail e WhatsApp do comprador; nome e data de nascimento de cada acompanhante.</li>
        <li><strong>Pedido e pagamento:</strong> ingressos, produtos e sua retirada, valores, cupom, forma e situação do pagamento. Não recebemos nem guardamos dados de cartão.</li>
        <li><strong>Evento:</strong> nomes na lista de convidados e registros de entrada na portaria (horário e aparelho usado).</li>
        <li><strong>Suporte:</strong> o que você nos enviar pelo WhatsApp ou e-mail.</li>
      </ul>

      <h2>Para que usamos e com que base</h2>
      <ul>
        <li>Vender, emitir e conferir ingressos, atender e devolver valores: execução do contrato com você.</li>
        <li>Cumprir obrigações fiscais, de defesa do consumidor, de meia-entrada e de acesso de menores: obrigação legal.</li>
        <li>Prevenir fraude, ingresso duplicado e abuso do site: interesse legítimo.</li>
        <li>Exercer direitos em processos, quando necessário.</li>
      </ul>
      <p>Não vendemos seus dados e não os usamos para publicidade de terceiros.</p>

      <h2>Com quem compartilhamos</h2>
      <ul>
        <li><strong>Provedores de pagamento</strong> (Asaas no Pix e InfinitePay no cartão): os dados necessários para cobrar e devolver, como nome e CPF.</li>
        <li><strong>Equipe do evento:</strong> a portaria vê nome, data de nascimento, idade, parte do CPF, o nome de quem comprou e os produtos a retirar, para conferir com o documento. Sem o QR Code, ela localiza o ingresso pelo nome ou CPF.</li>
        <li><strong>Promotores:</strong> quando a compra vem do link de um promotor, ele vê o nome do comprador, a data, o evento, a quantidade e o valor.</li>
        <li><strong>Hospedagem e serviços técnicos</strong> que mantêm o site no ar.</li>
        <li><strong>Autoridades</strong>, quando a lei ou uma ordem exigir.</li>
      </ul>

      <h2>Cookies e dados no aparelho</h2>
      <ul>
        <li>Um cookie mantém você conectado por até 14 dias.</li>
        <li>Quem chega pelo link de um promotor recebe um cookie, válido por 30 dias, para creditar a venda a ele.</li>
        <li>Os aparelhos da portaria guardam temporariamente os dados necessários para conferir ingressos sem internet, com um código derivado do CPF do comprador, usado na busca. Eles são apagados quando a pessoa da portaria sai da conta e, depois do evento, em até alguns dias de uso.</li>
      </ul>
      <p>Não usamos cookies de publicidade.</p>

      <h2>Por quanto tempo guardamos</h2>
      <p>
        Pelo tempo necessário para o evento, o atendimento e as devoluções, e depois pelos prazos que a lei exigir para
        registros fiscais e de consumo. Encerrados esses prazos, os dados podem ser apagados ou anonimizados.
      </p>

      <h2>Crianças e adolescentes</h2>
      <p>
        Dados de menores informados na compra devem ser fornecidos por um responsável ou com a autorização dele, e são usados
        só para emitir e conferir o ingresso.
      </p>

      <h2>Seus direitos</h2>
      <p>
        Você pode pedir confirmação do tratamento, acesso, correção, anonimização, exclusão, portabilidade, informação sobre
        compartilhamentos e a revogação de consentimento, quando for o caso. Em <strong>Minha conta</strong> você corrige seus
        dados e exclui a conta. Para o restante, peça pelo e-mail ou WhatsApp abaixo; podemos
        pedir informações para confirmar sua identidade. Alguns dados precisam ser mantidos por obrigação legal. Você também
        pode reclamar à Autoridade Nacional de Proteção de Dados (ANPD).
      </p>

      <h2>Segurança</h2>
      <p>
        O acesso aos dados é limitado por perfil e protegido por senha. Nenhum sistema é infalível: se ocorrer um incidente
        com risco relevante, avisaremos os afetados e a ANPD, como a lei determina.
      </p>
    </LegalPage>
  );
}
