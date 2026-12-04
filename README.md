# LoversApp

Venda de ingressos com painel admin, painel do promotor, fluxo de caixa, lista e portaria com QR Code.

Tecnologia: Next.js, TypeScript, Prisma, PostgreSQL, Three.js e Lenis.

## Licença

O código está sob a licença MIT (arquivo `LICENSE`).

Não entram na licença, com todos os direitos reservados: os nomes LoversApp e LoversClub, a logo e os ícones (`public/icons/`, `src/app/icon.svg`, `favicon.ico`, `apple-icon.png`), o cupido e a flecha (`public/hero/`), a capa de prévia (`public/og-capa.jpg`) e as capas de demonstração (`scripts/demo-capas/`).

De terceiros, com as próprias licenças: os ícones animados (`src/components/icons-animated/LICENSE`), as fontes (pacotes Fontsource) e as dependências do `package.json`. As mãos do rodapé vêm de uma obra em domínio público (ver "Rodapé").

Quem instalar o sistema deve trocar a marca, as imagens, os dados de quem vende (`src/lib/company.ts`), o WhatsApp de suporte (`src/lib/support.ts`) e revisar os textos legais.

## Rodar no computador

1. `npm install`
2. Copie `.env.example` para `.env` e ajuste (já existe um `.env` de teste neste computador).
3. Terminal 1: `npm run db:local` (PostgreSQL de teste; os dados ficam em `%LOCALAPPDATA%\loversapp-pgdata`).
4. Terminal 2: `npx prisma migrate deploy`, `npx prisma generate`, `npm run db:seed` e `npm run dev`.

O login do administrador está em `ADMIN_EMAIL` e `ADMIN_PASSWORD` no `.env`.

Conferências: `npm test`, `npm run test:db`, `npm run typecheck` e `npm run build`. O `test:db` sobe um PostgreSQL descartável, aplica as migrações e roda os cenários de reserva, pagamento e estorno com pagamentos simulados; não usa o banco do `.env`.

## Dados de demonstração e dashboard

- `npm run admin:local -- email senha`: administrador de teste, só no banco local.
- `npm run demo:criar` / `npm run demo:apagar`: eventos, vendas, lista e caixa fictícios.
- No site no ar, pelo Terminal da aplicação no Coolify: `DEMO_ONLINE=sim npx tsx scripts/dados-demo.ts criar` (ou `apagar`). Os eventos fictícios futuros aparecem no site público. Apague antes de abrir as vendas reais.
- Ícones animados em `src/components/icons-animated` (lucide-animated.com, licença MIT).

## Apagar os dados de teste

`scripts/limpar-testes.sql` zera pedidos, cobranças, ingressos, cortesias, lista, portaria, vendas no caixa e os vendidos dos lotes; apaga as contas e os cupons de teste listados no começo do arquivo. Eventos, lotes e preços ficam. Rodar uma vez, antes das vendas reais: no Coolify, banco `loversapp-db` > Terminal, abrir `psql -U postgres -d loversapp`, colar o arquivo inteiro e sair com `\q`. Não tem como desfazer; antes, faça uma cópia com `pg_dump -U postgres -d loversapp -Fc -f /var/lib/postgresql/antes-da-limpeza.dump`. Ele se recusa a rodar se houver venda com dinheiro de verdade.

A página de compra (`/evento/[slug]`) segue sempre esta ordem, em uma coluna: banner, data e local, ingressos (com os produtos à venda logo abaixo), informações e a vitrine dos produtos sem preço.

## Endereços

| Endereço | Quem usa |
| --- | --- |
| `/` | Site público |
| `/meus-ingressos` | Cliente (exige conta) |
| `/minha-conta` | Dados, e-mail, senha e exclusão da conta |
| `/termos`, `/privacidade`, `/reembolso` | Textos legais (público) |
| `/p/nome` | Link único do promotor (`?evento=slug` abre direto um evento) |
| `/admin` | Administrador |
| `/admin/equipe/vendas` | Administrador: vendas de cada promotor |
| `/promotor` | Promotor |
| `/portaria` | Portaria (perfil Portaria ou Admin) |

## Publicar no Coolify

1. Crie um banco **PostgreSQL** e copie a URL interna dele.
2. Envie o projeto para um repositório Git e crie a aplicação no Coolify (Nixpacks).
3. Build: `npm run build`. Start: `npm run start:prod` (aplica as migrações, cria o primeiro admin e sobe o site). Porta 3000.
4. Variáveis: `DATABASE_URL`, `APP_URL` (com `https://`), `PAYMENT_MODE`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` e, para o Pix, `ASAAS_API_KEY` e `ASAAS_WEBHOOK_TOKEN`.
5. **HTTPS é obrigatório** para a câmera da portaria, o modo offline e a proteção do login.
6. Ative o backup do banco no Coolify. As imagens também ficam nele.

Use uma única instância do site (o limite de tentativas de login fica em memória).

## Pagamento

Decisão: **Pix pelo Asaas e cartão pela InfinitePay**, com a taxa paga pelo comprador. O Pix do Asaas funciona no ambiente de testes (sandbox) e na produção; o cartão ainda não entrou (só existe simulado, no modo de teste).

`PAYMENT_MODE=test` liga os pagamentos de teste. Nesse modo qualquer clique "paga" o pedido, por isso, **em um site publicado, só a conta de administrador vê e usa o pagamento**; os outros visitantes veem "disponível em breve". Só com `APP_URL` local (`localhost`) todos podem testar. Os ingressos de teste valem na portaria: antes de vender de verdade, limpe os dados de teste.

Pix de teste pelo Asaas:

1. Crie a conta em https://sandbox.asaas.com e gere a chave de API (Integrações > Chaves de API).
2. No `.env`, escreva com uma barra antes do cifrão: `ASAAS_API_KEY="\$aact_hmlg_..."`. Sem a barra, o Next.js lê a chave vazia.
3. Cadastre uma chave Pix na conta de testes. Sem ela o Asaas não entrega o QR Code.
4. `npm run test:asaas` percorre cobrança, pagamento, estorno e encerramento com dados fictícios, em um banco descartável.

Sem `ASAAS_API_KEY`, o Pix é simulado dentro do site, e é assim que `npm run test:db` roda. No modo de teste uma chave de produção é ignorada.

### Colocar o Pix no ar

1. Conta de produção do Asaas aprovada e com uma **chave Pix** cadastrada.
2. Antes da primeira venda, apague os dados de teste (ver acima) e confira se não sobrou cupom de teste.
3. No Coolify: `PAYMENT_MODE=live`, `ASAAS_API_KEY` com a chave de produção (`$aact_prod_...`) e `ASAAS_WEBHOOK_TOKEN`. Nas duas chaves, marque **Literal** e desmarque **Buildtime**. Redeploy.
4. No Asaas, em Integrações > Webhooks: URL `APP_URL` + `/api/webhooks/asaas`, o mesmo token, eventos de cobrança recebida, estornada e removida.
5. Confira em Fluxo de caixa > Pagamentos o aviso "Pix no ar", faça uma compra real pequena e cancele o pedido para testar o estorno.

O Asaas recusa cobrança abaixo do mínimo da conta (em 2026-12-03: R$ 10,00, já contando a taxa); o comprador vê esse aviso. Vale para ingresso, produto vendido sozinho e pedido com cupom.

Sem o webhook o ingresso sai do mesmo jeito, pela conferência de cada minuto. Em `live` só aparece o Pix. **Estorne sempre pelo site** (cancelando o pedido): estorno feito direto no painel do Asaas não invalida o ingresso.

| Parte | Onde |
| --- | --- |
| Pedido, reserva, estoque e cupom | `src/lib/orders.ts` |
| Cobrança, liberação do ingresso e estorno | `src/lib/payments.ts` |
| Provedores (interface e simuladores) | `src/lib/payment-providers.ts` |
| Pix pelo Asaas | `src/lib/asaas.ts` |
| Avisos do Asaas (webhook) | `src/app/api/webhooks/asaas/route.ts` |
| Rotinas automáticas (reservas a cada 10 s, provedores a cada minuto) | `src/instrumentation.ts` |
| Taxa e estornos no painel | Fluxo de caixa > **Pagamentos e taxas** |

- **Reserva:** ao criar o pedido, o ingresso (e o produto) fica preso por 15 minutos; o cupom também, ao ser aplicado. Reservado conta como ocupado: um lote todo reservado abre o seguinte, e volta se a reserva vencer. Cada pessoa tem uma reserva por evento.
- **Liberação:** o ingresso só sai depois que o site pergunta ao provedor e ele confirma o valor. Os avisos (webhooks) dos provedores apenas chamam `syncPayment`.
- **Sem pagamento em 15 minutos:** o ingresso volta para o lote e o Pix deixa de valer (a rotina de 10 segundos apaga a cobrança no Asaas). O mesmo quando o pedido é pago por outra forma ou cancelado. Antes de apagar, o site confere se já foi pago.
- **Dinheiro bloqueado:** um Pix que o Asaas marca como apenas confirmado (bloqueio preventivo) só libera o ingresso quando vira recebido.
- **Pagamento atrasado:** se ainda houver lugar (e cupom), o ingresso sai. Se não houver, o dinheiro vai para devolução. O mesmo vale para pedido pago duas vezes, pedido cancelado, valor menor ou cupom trocado depois de gerada a cobrança.
- **Taxa:** a do Pix é somada pelo site (valor fixo e percentual, configurável; começa em R$ 1,59). A do cartão é somada pela página do provedor, e o site não soma nada.
- **Estorno:** o Pix é devolvido pelo sistema; logo depois do pagamento o Asaas recusa por alguns segundos, e o site pede de novo sozinho; enquanto o provedor não conclui, fica na lista como pedida (se a conta exigir autorização de ação crítica, o dinheiro só volta depois de aprovado no painel do Asaas; no sandbox, o código é 000000); se ele recusar (sem saldo, por exemplo), fica com o botão de tentar de novo. O cartão é estornado no aplicativo do provedor e marcado como feito na lista. A taxa não devolvida pelo provedor entra no caixa como despesa.

Ingressos de teste aparecem marcados como **TESTE** na portaria e também são aceitos. Antes de abrir as vendas reais, comece com um banco limpo ou cancele os pedidos de teste.

Falta: integrar a InfinitePay e tratar contestação de cartão (chargeback).

## Portaria offline

1. Com internet, entre e abra o evento em cada celular. Isso baixa os ingressos e a lista e guarda a página.
2. Sem internet, a leitura continua e fica em uma fila, enviada quando a conexão voltar.
3. **Limite:** aparelhos offline não conversam entre si, então o mesmo ingresso pode passar em duas portas. Os casos aparecem em "Conflitos da sincronização". Sem internet, prefira uma única porta.
4. Ingressos vendidos depois da última atualização não são reconhecidos offline.
5. Não limpe os dados do navegador enquanto houver leituras aguardando envio.
6. **Privacidade:** ao sair da conta (ou se a sessão expirar), os nomes baixados são apagados do aparelho. Leituras ainda não enviadas continuam na fila, sem o nome; a tela de saída avisa. Dados de eventos antigos saem sozinhos depois de 2 dias.
7. **Produtos:** ao ler o ingresso (ou achar a pessoa em "Sem QR Code"), aparecem os produtos dela, com o botão **Entregar**. Cada um é entregue uma vez só, também offline.

## Cliente sem o QR Code

Na portaria, aba **Sem QR Code**: busque pelo nome ou pelo CPF completo. O CPF é o de quem comprou e traz todos os ingressos da compra (acompanhante não informa CPF). **Conferir** abre os dados da pessoa; a entrada só é liberada depois de marcar que o documento com foto foi conferido. Funciona offline, e o aparelho guarda só um código derivado do CPF. A entrada fica registrada como feita sem QR Code (usuário, aparelho e horário), e quem apresentar o QR depois vê esse aviso quando estiver com internet.

## Conta e compra

- **Um CPF por conta.** O cadastro pede o CPF; conta antiga sem CPF informa na próxima compra. Errou ou usaram o CPF de outra pessoa: Equipe > **CPF de cliente** (confira o documento; vazio libera).
- **Compra rápida:** o formulário vem preenchido com a conta e a última compra, e oferece os acompanhantes de antes.
- **Minha conta:** editar dados, trocar e-mail e senha, excluir a conta. A exclusão espera os ingressos e produtos de eventos futuros serem usados e devoluções terminarem; os pedidos ficam guardados, sem ligação com a conta.
- **Sem troca de titularidade** de ingresso (decisão de produto).

## Produtos

- No evento, aba **Produtos**: nome, preço, quantidade total e foto. Sem preço, só aparece na página. Tamanhos diferentes são produtos diferentes.
- Vendidos junto com o ingresso, ou depois para quem já tem ingresso pago daquele evento. Até 10 unidades de cada por pedido, enquanto as vendas do evento estiverem abertas.
- Cupom vale só para ingressos. No caixa, "Ingressos" e "Produtos" entram separados.
- **Retirada na portaria**, mostrando o ingresso. Pedido com produto entregue não pode ser cancelado no painel.
- Se cancelar o único ingresso de quem comprou produto em outro pedido, o painel avisa: cancele o outro ou combine a retirada.

## Regras

- **Quantidade por ingresso:** dentro do lote, cada tipo (inteira, masculino, feminino, meia) e cada promoção tem preço e quantidade próprios.
- **Virada de lote:** cada ingresso vira sozinho: quando o feminino do 1º lote acaba, passa a vender o feminino do 2º, e o masculino segue no 1º. Um ingresso que o lote anterior não tem só abre quando aquele lote acabar inteiro. O setor vira por quantidade ou data, só por quantidade, ou manualmente (aí vale o lote aberto pelo admin). O admin pode encerrar um lote em qualquer modo.
- **Promoção:** tem nome (ex.: Lote Duplo), um preço só, quantos ingressos entrega (2 a 10), para quem (sem distinção, masculino, feminino ou casal) e quantidade própria, que não mexe no estoque dos outros. Quem compra 1 leva todos os ingressos, cada um com seu QR Code e participante. É a mesma promoção em dois lotes quando nome, público e número de ingressos são iguais. O limite de 10 por pedido conta ingressos.
- **Ingresso com pedidos:** não sai do lote nem muda de tipo. Para parar de vender, deixe a quantidade igual ao que já foi vendido ou reservado.
- **Período de venda:** cada lote pode ter "vender a partir de" e "vender até". A fila é em ordem: um lote programado não é ultrapassado pelo seguinte.
- **Vendas por promotor:** em Equipe > **Vendas por promotor** (ou no Dashboard, "Ver relatório"): ingressos, pedidos, valor e compradores de cada um, com filtro por evento. Conta só pedidos pagos, inclusive os de teste (marcados); cancelado sai da conta. Código em `src/lib/promoter-report.ts`.
- **Lista:** entrada grátis até o horário limite. Depois, vale o preço de portaria menos o desconto, e a cobrança entra no caixa.
- **Promotor:** sem comissão. A venda é atribuída por 30 dias a quem abriu o link, no mesmo aparelho (vale o último link aberto).
- **Cortesia:** não desconta do estoque do lote.
- **Conta obrigatória:** para comprar e para ver pedidos e ingressos comprados (só o dono da conta ou o admin). A cortesia, que não tem conta, abre pelo link enviado pelo admin.
- **Senha esquecida:** o cliente fala com o suporte no WhatsApp (número em `src/lib/support.ts`). No painel, em Equipe > **Senha de cliente**, o admin gera um link que vale 60 minutos e uma única vez. Antes de enviar, confira a identidade: mande para o WhatsApp usado na compra. Trocar a senha encerra as sessões antigas.
- **Participantes:** o comprador informa nome, CPF e data de nascimento; cada acompanhante, só nome e data de nascimento. Cada ingresso tem um QR Code próprio. A portaria mostra nascimento, idade e o CPF mascarado do comprador ou quem comprou. Não há idade mínima. Cortesias continuam só com o nome.
- **Cancelar um pedido:** invalida os ingressos, lança o estorno no caixa e põe o dinheiro na devolução (ver Pagamento).
- **Fim das vendas:** cada evento tem o campo "Encerrar vendas em". Vazio, vende até 12 horas depois do início. Depois disso o evento fica com as vendas encerradas e, passadas as 12 horas, finalizado. A conferência é feita no servidor. Quem já tinha uma reserva aberta ainda pode pagá-la enquanto ela durar (15 minutos); adiar ou cancelar o evento bloqueia também essas.
- **Na página inicial:** evento cancelado ou adiado continua listado, com o aviso. Os finalizados dos últimos 90 dias aparecem em "Eventos anteriores" (até 6).
- **Adiar:** na página do evento no painel. Pausa as vendas e os ingressos continuam valendo, com nova data ou "a confirmar". "Retomar vendas" volta ao normal. Depois de mudar a data, revise os lotes e a lista.
- **Cancelar o evento:** pede para digitar CANCELAR e não tem volta. Cancela todos os pedidos, ingressos e cortesias. O Pix volta pelo sistema; o cartão fica em Fluxo de caixa > Pagamentos para estornar; o que foi pago na portaria pela lista é devolvido fora do site. Se parar no meio, aparece "Concluir cancelamento".
- **Avisar compradores:** lista com um link de WhatsApp por comprador, com a mensagem pronta. O envio é manual.
- **Desistência:** até 7 dias depois do pagamento e até 48 horas antes do evento (`src/lib/rules.ts`). Em "Ingressos vendidos" aparece se o pedido está no prazo; quem cancela é o admin. Pela política publicada, no evento adiado o pedido vale até 48 horas antes da nova data (a qualquer momento sem data), e pedido com ingresso já usado não é reembolsado.
- Horários seguem o de Brasília.

## Prévia do link, ícone e páginas de erro

- Link de **evento**: título, data, local e o **banner do evento** (`/api/og/[slug]`, recortado em 1200 x 630). Evento sem banner usa a capa do site.
- Demais páginas: `public/og-capa.jpg` (degradê preto e vermelho com a logo no centro).
- O endereço completo das imagens vem de `APP_URL`. O WhatsApp guarda a prévia por um tempo.
- Ícones: `src/app/icon.svg`, `favicon.ico`, `apple-icon.png` e `public/icons/`.
- `robots.txt`, `sitemap.xml`, `manifest` e as páginas de "não encontrada" e de erro estão em `src/app`.

## Termos, privacidade e suporte

- Textos em `src/app/termos`, `src/app/privacidade` e `src/app/reembolso`.
- Nome, CNPJ, endereço e e-mail de quem vende: `src/lib/company.ts`. Falta a rua e o número no endereço.
- Mudou uma regra de venda ou um dado pessoal coletado: atualize o texto e a data `LEGAL_UPDATED` no mesmo arquivo. Os textos são um rascunho; vale a revisão de um advogado.
- O cadastro exige aceitar os termos e a privacidade, e grava a data do aceite. Contas antigas ficam sem essa data.
- O número do WhatsApp não aparece escrito: só o botão que abre a conversa (também nos contatos de compradores no painel).
- O rodapé e o botão flutuante do WhatsApp (`src/components/SiteExtras.tsx`) não aparecem no painel, no promotor nem na portaria.

## Formulários

- Estilo único em `src/app/forms.css`; peças prontas em `src/components/Fields.tsx` (`Segmented`, `Affix`, `More`).
- Padrão: o essencial à vista, o resto recolhido; formulário abre em popup (no celular, folha que sobe) com o botão principal sempre visível (`.form-actions`).
- Criar evento é em três passos (Evento, Ingressos, Publicar): `src/app/admin/eventos/Steps.tsx`.
- Lote e promoções: `LotEditor.tsx` (tela) e `lot-form.ts` (leitura e conferência no servidor).
- No celular nada anda para o lado: campo nunca é mais largo que o espaço, popup não rola na horizontal e tabela com botão vira cartões (`stack-table`, com `data-label` em cada célula).
- Campos com letra de pelo menos 16 px (abaixo disso o iPhone dá zoom ao tocar). Data e hora no iPhone usam a regra `@supports (-webkit-touch-callout: none)` de `forms.css`.

## Ingresso em PDF e comemoração

- Cada ingresso válido tem o botão **Baixar ingresso (PDF)** (pedido e `/ingresso/[code]`). No pedido com vários, um botão baixa todos, uma página por pessoa.
- Arte: banner do evento no topo (sem banner, o cupido), nome do evento, data, local, titular, quem comprou (acompanhante), setor, tipo, lote, QR Code e número do ingresso. CPF e nascimento não entram: o arquivo é repassado.
- No iPhone e no iPad o botão abre a folha do sistema, em **Salvar em Arquivos** a pessoa escolhe a pasta (o link de download comum só abria o PDF em outra página). Nos demais aparelhos o arquivo é baixado direto.
- O PDF é montado no próprio aparelho: desenho em `src/components/ticket/draw.ts`, arquivo em `src/lib/pdf.ts`, dados em `src/lib/ticket-art.ts`.
- Logo após o pagamento aparece uma animação curta com o botão de baixar (`Celebration.tsx`): uma vez por aparelho, nos primeiros 15 minutos depois de pago.

## Rodapé

`components/SiteFooter.tsx` e `app/footer.css`: marca, links, dados da empresa, as mãos de "A Criação de Adão" (Michelangelo, domínio público) e o nome gigante. As imagens `public/footer/mao-*.webp` foram recortadas de [Creation of Adam (Michelangelo) Detail.jpg](https://commons.wikimedia.org/wiki/File:Creation_of_Adam_(Michelangelo)_Detail.jpg) e passadas para preto e branco. Têm cache de 7 dias: ao trocar, use outro nome. Não há newsletter nem rede social além do WhatsApp e do e-mail.

## Identidade visual e animações

As cores e fontes estão no bloco `:root` de `src/app/globals.css`.

| Parte | Onde |
| --- | --- |
| Abertura (flecha do cupido rasgando a tela) | `src/components/home/Splash.tsx` e `src/app/splash.css` |
| Flecha 3D | `src/components/home/cupidArrow.ts` |
| Cupido (imagem no Nano Banana Pro e vídeo no Veo 3.1 Fast, ambos no Google Flow) | quadros (AVIF + WebP de reserva) em `public/hero/film/d` (1600 px) e `m` (960 px); quadro 0 em `public/hero/cupido*` |
| Quadros do vídeo, medidas e linha do tempo da rolagem | `src/components/home/heroFilm.ts` |
| Nuvens e nome ao fundo da hero | `src/components/home/HeroScene.tsx` e `clouds.ts` |
| Caminho da flecha até o botão de compra | `src/components/home/flight.ts`; a flecha desse caminho é a foto `public/hero/flecha.webp` (680 x 200, a flecha 3D de lado). Se a flecha mudar, gere a foto de novo com outro nome |
| Rolagem, zoom na saída da hero e entradas | `src/components/home/HomeMotion.tsx` |
| Botão "Garantir ingresso" virando flecha | `src/components/home/arrowLaunch.ts` |
| Menu de navegação | `src/components/SiteHeader.tsx` e `src/app/header.css` |

Na abertura, a flecha atravessa a tela, rasga o fundo e pousa no arco do cupido. No topo, o cupido é uma imagem parada. Quando a pessoa rola ou toca em "Garantir ingresso", ele mira e atira; no clarão, a flecha assume e desenha o caminho até o botão de compra.

Os quadros do cupido só são baixados nesse momento: todos os 110 no computador e um a cada dois no celular (até 860 px). Quem não rola não baixa nenhum. Durante a abertura as nuvens ficam paradas.

A abertura aparece a cada carregamento para quem entra pela página inicial ou por um evento. Ela não aparece nos painéis, na portaria nem na tela do ingresso.

A abertura e as animações rodam mesmo em aparelhos com "reduzir movimento" ligado, por decisão de produto. A abertura tem o botão "Pular".
