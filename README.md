# LoversApp

Venda de ingressos com painel admin, painel do promotor, fluxo de caixa, lista e portaria com QR Code.

Tecnologia: Next.js, TypeScript, Prisma, PostgreSQL, Three.js e Lenis.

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

## Endereços

| Endereço | Quem usa |
| --- | --- |
| `/` | Site público |
| `/meus-ingressos` | Cliente (exige conta) |
| `/p/nome` | Link único do promotor (`?evento=slug` abre direto um evento) |
| `/admin` | Administrador |
| `/promotor` | Promotor |
| `/portaria` | Portaria (perfil Portaria ou Admin) |

## Publicar no Coolify

1. Crie um banco **PostgreSQL** e copie a URL interna dele.
2. Envie o projeto para um repositório Git e crie a aplicação no Coolify (Nixpacks).
3. Build: `npm run build`. Start: `npm run start:prod` (aplica as migrações, cria o primeiro admin e sobe o site). Porta 3000.
4. Variáveis: `DATABASE_URL`, `APP_URL` (com `https://`), `PAYMENT_MODE`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`.
5. **HTTPS é obrigatório** para a câmera da portaria, o modo offline e a proteção do login.
6. Ative o backup do banco no Coolify. As imagens também ficam nele.

Use uma única instância do site (o limite de tentativas de login fica em memória).

## Pagamento

Decisão: **Pix pelo Asaas e cartão pela InfinitePay**, com a taxa paga pelo comprador. O Pix do Asaas está ligado só ao ambiente de testes (sandbox); o cartão ainda é simulado.

`PAYMENT_MODE=test` liga os pagamentos de teste. Nesse modo qualquer clique "paga" o pedido, por isso, **em um site publicado, só a conta de administrador vê e usa o pagamento**; os outros visitantes veem "disponível em breve". Só com `APP_URL` local (`localhost`) todos podem testar. Os ingressos de teste valem na portaria: antes de vender de verdade, limpe os dados de teste.

Pix de teste pelo Asaas:

1. Crie a conta em https://sandbox.asaas.com e gere a chave de API (Integrações > Chaves de API).
2. No `.env`, escreva com uma barra antes do cifrão: `ASAAS_API_KEY="\$aact_hmlg_..."`. Sem a barra, o Next.js lê a chave vazia.
3. Cadastre uma chave Pix na conta de testes. Sem ela o Asaas não entrega o QR Code.
4. `npm run test:asaas` percorre cobrança, pagamento, estorno e encerramento com dados fictícios, em um banco descartável.

Sem `ASAAS_API_KEY`, o Pix é simulado dentro do site, e é assim que `npm run test:db` roda. Chave de produção é ignorada por enquanto.

| Parte | Onde |
| --- | --- |
| Pedido, reserva, estoque e cupom | `src/lib/orders.ts` |
| Cobrança, liberação do ingresso e estorno | `src/lib/payments.ts` |
| Provedores (interface e simuladores) | `src/lib/payment-providers.ts` |
| Pix pelo Asaas | `src/lib/asaas.ts` |
| Conferência automática a cada minuto | `src/instrumentation.ts` |
| Taxa e estornos no painel | Fluxo de caixa > **Pagamentos e taxas** |

- **Reserva:** ao criar o pedido, o ingresso fica preso por 15 minutos; o cupom também, ao ser aplicado. Reservado conta como ocupado: um lote todo reservado abre o seguinte, e volta se a reserva vencer. Cada pessoa tem uma reserva por evento.
- **Liberação:** o ingresso só sai depois que o site pergunta ao provedor e ele confirma o valor. Os avisos (webhooks) dos provedores, quando existirem, devem apenas chamar `syncPayment`.
- **Cobrança sem uso:** quando o pedido não aceita mais pagamento (pago por outra forma, cancelado, ou 5 minutos depois do fim da reserva), o site apaga o Pix no Asaas. Antes confere se já foi pago.
- **Dinheiro bloqueado:** um Pix que o Asaas marca como apenas confirmado (bloqueio preventivo) só libera o ingresso quando vira recebido.
- **Pagamento atrasado:** se ainda houver lugar (e cupom), o ingresso sai. Se não houver, o dinheiro vai para devolução. O mesmo vale para pedido pago duas vezes, pedido cancelado, valor menor ou cupom trocado depois de gerada a cobrança.
- **Taxa:** a do Pix é somada pelo site (valor fixo e percentual, configurável; começa em R$ 1,59). A do cartão é somada pela página do provedor, e o site não soma nada.
- **Estorno:** o Pix é devolvido pelo sistema; logo depois do pagamento o Asaas recusa por alguns segundos, e o site pede de novo sozinho; enquanto o provedor não conclui, fica na lista como pedida (se a conta exigir autorização de ação crítica, o dinheiro só volta depois de aprovado no painel do Asaas; no sandbox, o código é 000000); se ele recusar (sem saldo, por exemplo), fica com o botão de tentar de novo. O cartão é estornado no aplicativo do provedor e marcado como feito na lista. A taxa não devolvida pelo provedor entra no caixa como despesa.

Ingressos de teste aparecem marcados como **TESTE** na portaria e também são aceitos. Antes de abrir as vendas reais, comece com um banco limpo ou cancele os pedidos de teste.

Falta: integrar a InfinitePay, receber os avisos (webhooks), tratar contestação de cartão (chargeback) e ligar a produção.

## Portaria offline

1. Com internet, entre e abra o evento em cada celular. Isso baixa os ingressos e a lista e guarda a página.
2. Sem internet, a leitura continua e fica em uma fila, enviada quando a conexão voltar.
3. **Limite:** aparelhos offline não conversam entre si, então o mesmo ingresso pode passar em duas portas. Os casos aparecem em "Conflitos da sincronização". Sem internet, prefira uma única porta.
4. Ingressos vendidos depois da última atualização não são reconhecidos offline.
5. Não limpe os dados do navegador enquanto houver leituras aguardando envio.

## Regras

- **Período de venda:** cada lote pode ter "vender a partir de" e "vender até". A fila é em ordem: um lote programado não é ultrapassado pelo seguinte.
- **Lote:** cada setor vira por quantidade ou data, só por quantidade, ou manualmente. O admin pode encerrar um lote em qualquer modo.
- **Lista:** entrada grátis até o horário limite. Depois, vale o preço de portaria menos o desconto, e a cobrança entra no caixa.
- **Promotor:** sem comissão. A venda é atribuída por 30 dias a quem abriu o link, no mesmo aparelho (vale o último link aberto).
- **Cortesia:** não desconta do estoque do lote.
- **Conta obrigatória:** para comprar e para ver pedidos e ingressos comprados (só o dono da conta ou o admin). A cortesia, que não tem conta, abre pelo link enviado pelo admin.
- **Senha esquecida:** o cliente fala com o suporte no WhatsApp (número em `src/lib/support.ts`). No painel, em Equipe > **Senha de cliente**, o admin gera um link que vale 60 minutos e uma única vez. Antes de enviar, confira a identidade: mande para o WhatsApp usado na compra. Trocar a senha encerra as sessões antigas.
- **Participantes:** o comprador informa nome, CPF e data de nascimento; cada acompanhante, só nome e data de nascimento. Cada ingresso tem um QR Code próprio. A portaria mostra nascimento, idade e o CPF mascarado do comprador ou quem comprou. Não há idade mínima. Cortesias continuam só com o nome.
- **Cancelamento:** invalida os ingressos, lança o estorno no caixa e põe o dinheiro na devolução (ver Pagamento).
- Horários seguem o de Brasília.

## Identidade visual e animações

As cores e fontes estão no bloco `:root` de `src/app/globals.css`.

| Parte | Onde |
| --- | --- |
| Abertura (flecha do cupido rasgando a tela) | `src/components/home/Splash.tsx` e `src/app/splash.css` |
| Flecha 3D | `src/components/home/cupidArrow.ts` |
| Cupido (imagem no Nano Banana Pro e vídeo no Veo 3.1 Fast, ambos no Google Flow) | quadros (AVIF + WebP de reserva) em `public/hero/film/d` (1600 px) e `m` (960 px); quadro 0 em `public/hero/cupido*` |
| Quadros do vídeo, medidas e linha do tempo da rolagem | `src/components/home/heroFilm.ts` |
| Nuvens e nome ao fundo da hero | `src/components/home/HeroScene.tsx` e `clouds.ts` |
| Caminho da flecha até o botão de compra | `src/components/home/flight.ts` |
| Rolagem, zoom na saída da hero e entradas | `src/components/home/HomeMotion.tsx` |
| Botão "Garantir ingresso" virando flecha | `src/components/home/arrowLaunch.ts` |
| Menu de navegação | `src/components/SiteHeader.tsx` e `src/app/header.css` |

Na abertura, a flecha atravessa a tela, rasga o fundo e pousa no arco do cupido. Ao rolar, ele mira e atira; no clarão, a flecha 3D assume e desenha o caminho até o botão de compra.

A abertura aparece a cada carregamento para quem entra pela página inicial ou por um evento. Ela não aparece nos painéis, na portaria nem na tela do ingresso.

A abertura e as animações rodam mesmo em aparelhos com "reduzir movimento" ligado, por decisão de produto. A abertura tem o botão "Pular".
