# LoversApp

Venda de ingressos com painel admin, painel do promotor, fluxo de caixa, lista e portaria com QR Code.

Tecnologia: Next.js, TypeScript, Prisma, PostgreSQL, Three.js e Lenis.

## Rodar no computador

1. `npm install`
2. Copie `.env.example` para `.env` e ajuste (já existe um `.env` de teste neste computador).
3. Terminal 1: `npm run db:local` (PostgreSQL de teste; os dados ficam em `%LOCALAPPDATA%\loversapp-pgdata`).
4. Terminal 2: `npx prisma migrate deploy`, `npx prisma generate`, `npm run db:seed` e `npm run dev`.

O login do administrador está em `ADMIN_EMAIL` e `ADMIN_PASSWORD` no `.env`.

Conferências: `npm test`, `npm run typecheck` e `npm run build`.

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

`PAYMENT_MODE=test` mostra o botão de pagamento simulado. **Em um site público, qualquer visitante consegue emitir ingresso de graça nesse modo.** Mantenha `off` no ar até o gateway estar integrado.

O gateway deve chamar `confirmPayment(orderId, forma, false)` em `src/lib/orders.ts`, a partir de um webhook com assinatura verificada. Ainda falta decidir a reserva de estoque durante o pagamento: hoje o estoque só é descontado na confirmação.

Ingressos de teste aparecem marcados como **TESTE** na portaria e também são aceitos. Antes de abrir as vendas reais, comece com um banco limpo ou cancele os pedidos de teste.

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
- **Cancelamento:** invalida os ingressos e lança o estorno no caixa. A devolução do dinheiro é feita por fora.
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
