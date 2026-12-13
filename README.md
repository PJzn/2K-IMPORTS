# 2K Imports — backend portátil (fora da Muse)

Versão portátil da loja 2K Imports (slug do artefato original: `imports`),
preparada para hospedagem gratuita temporária fora da Muse.

## O que é isto

O artefato original dentro da Muse não é exportável por cópia direta:
ele usa `@hatch/space-sdk`, `ctx.db`, `ctx.viewer.isOwner` e
`ctx.agent.spawnTask` (ponte para Mercado Pago e Gmail). Este projeto
recria o mesmo comportamento como um backend standalone:

- As 10 ações do artefato viram endpoints REST (`POST /api/<acao>`)
  com os mesmos nomes e payloads.
- Mercado Pago chamado **direto** (`POST /v1/payments`) com o
  Access Token lido de variável de ambiente — nunca no código.
- E-mail de confirmação via **Resend** (API), em vez do Gmail da Muse.
- Banco **Turso (libSQL/SQLite)**, reaproveitando o esquema Drizzle
  e as migrações 0002–0005. A migração 0001/0002 é destrutiva
  (cria e depois apaga tabelas `entries`); sobre dados existentes,
  use-a apenas como baseline, não a reaplique.
- Prazo de 5 minutos por pagamento (Pix contado a partir do QR),
  cancelamento com devolução de estoque, erro técnico visível só
  ao dono, checkout transparente sem redirect, HTTPS obrigatório
  para tokenização do cartão.

## Estrutura

```
package.json            # scripts: dev / build / start
render.yaml             # Web Service gratuito no Render
server/src/index.ts     # servidor HTTP + todas as rotas /api/*
server/src/db.ts        # Drizzle + Turso (libSQL)
server/src/schema.ts    # tabelas products / orders / order_items
server/src/mercadopago.ts  # POST/GET/cancel em api.mercadopago.com
server/src/email.ts     # confirmação via Resend (banner 2K Imports)
server/src/seed.ts      # 8 produtos Syna World (catálogo atual)
drizzle/0002_store_tables.sql ... 0005_email_de_confirmacao_do_pedido.sql
client/src/api.ts       # cliente REST substituto do api.ts da Muse
```

## Variáveis de ambiente (nunca commitar)

Copie `.env.example` para `.env` e preencha **só no painel do host**
(Render → Environment Variables). Nunca coloque no GitHub, no
código, no frontend ou no chat.

| Variável | O que é | Onde pegar |
|---|---|---|
| `MERCADOPAGO_ACCESS_TOKEN` | Access Token **de produção** do Mercado Pago | Mercado Pago → Suas integrações → aplicação → Credenciais de produção |
| `MERCADOPAGO_PUBLIC_KEY` | Public Key de produção (pública, pode ir ao frontend) | Mesmo lugar acima |
| `DATABASE_URL` | URL do banco Turso | Turso (ex.: `libsql://2k-imports-<usuario>.turso.io`) |
| `TURSO_AUTH_TOKEN` | Token de acesso ao Turso | Turso → mesmo banco |
| `RESEND_API_KEY` | Chave da API do Resend | resend.com → API Keys |
| `RESEND_FROM` | Remetente do e-mail | `2K Imports <onboarding@resend.dev>` (padrão; `loja@2kimports.com` só depois de verificar o domínio no Resend — domínio não verificado faz o Resend recusar e nenhum e-mail chegar) |
| `OWNER_EMAIL` | E-mail do dono (recebe cópia do pedido) | E-mail do Lima |
| `ADMIN_TOKEN` | Senha/token do painel do dono | Crie uma senha forte, só você sabe |
| `PORT` | Porta do servidor | Render define sozinho (padrão 3000) |

## Contas que o Lima precisa criar/fornecer (pendente)

Nenhuma destas existe ainda neste ambiente — por isso o deploy não
foi executado:

1. **GitHub** — conta gratuita + repositório para este código
   (ex.: `2k-imports`). Sem ele, Render/Cloudflare não conseguem
   ler o código.
2. **Turso** — conta gratuita + banco (ex.: `2k-imports`) e o
   `DATABASE_URL` + `TURSO_AUTH_TOKEN` dele.
3. **Resend** — conta gratuita + `RESEND_API_KEY` (e um remetente
   verificado, se for usar domínio próprio).
4. **Access Token de produção do Mercado Pago** — já existe e está
   no cofre da Muse, mas **não pode ser lido daqui**: o Lima precisa
   copiá-lo do painel do Mercado Pago e colá-lo **só** nas variáveis
   secretas do Render.

## Deploy (depois das contas acima)

### Backend — Render (plano Free)

1. Render → New → Web Service → Build from GitHub → repositório.
2. Plano **Free**. Build Command: `bun install && bun run build`.
   Start Command: `bun run start`.
3. Environment Variables: todas da tabela acima.
4. Deploy. Anote a URL, ex.: `https://dois-k-imports.onrender.com`.
   O plano grátis dorme após 15 min sem visita e demora ~1 min
   para acordar na primeira visita.

### Banco — aplicar migrações

```bash
bun run db:migrate   # aplica drizzle/0002 a 0005 no Turso
bun run db:seed      # grava os 8 produtos (só o conjunto azul/preto
                     # com R$ 1,00 e estoque 2; demais com 0/0)
```

### Frontend — Cloudflare Pages (grátis, HTTPS)

1. Suba o frontend (vitrine + checkout) apontando para o backend:
   `VITE_API_URL=https://<url-do-render>`.
2. **Atenção:** o `App.tsx` original (79 KB) não foi copiado aqui
   por ser código do artefato da Muse. Para o frontend funcionar
   fora da Muse é preciso trocar o `api.ts` dele por
   `client/src/api.ts` deste projeto e remover o import de
   `@hatch/space-sdk/client`, além de trocar o build
   (`client/build.mjs` via SDK) por Bun.build/Vite.
3. O link do Cloudflare Pages (`https://<nome>.pages.dev`) é o
   link para mandar ao amigo testar.

## Dados preservados / não exportados

- Catálogo: 8 produtos Syna World com slug, nome, categoria,
  descrição, `image_key` e `sort` preservados em `server/src/seed.ts`.
- Pedidos: os 8 pedidos e 8 `order_items` do artefato **não foram
  exportados aqui** — `listOrders` só o dono vê e os pedidos contêm
  dados pessoais (nome, e-mail, telefone, CPF, endereço). A migração
  dos pedidos deve ser feita pelo dono, com cuidado de LGPD, nunca
  em repositório público nem em logs/prints.
- Segredos: nenhum Access Token, senha ou chave está neste projeto.

## Teste com o amigo (roteiro)

1. Abrir o link do Cloudflare, esperar o Render acordar (~1 min).
2. Comprar o conjunto de teste de R$ 1,00 (repor 1 unidade antes).
3. Pix: QR Code tem de ficar aberto com a contagem de 5 minutos;
   pagar de verdade; confirmar pedido "pago" e e-mail de confirmação.
4. Cartão: usar cartão de **outra pessoa**, não o do dono — o
   pagamento do próprio dono para si mesmo já foi recusado pelo
   antifraude (`cc_rejected_high_risk`); isso não é erro do site.
5. Botão "Cancelar compra" no Pix: produto volta ao estoque.

## Frete por CEP (duas zonas)

- Origem: fica só no servidor, no Rio de Janeiro (coordenadas internas
  em `server/src/freight.ts`, usadas só para o cálculo da distância).
  O CEP, a rua e o número da casa do dono **não** aparecem na vitrine,
  no checkout, no painel nem nas respostas da API — a loja só mostra
  "Enviado do RJ".
- Zona decidida pela UF do CEP de destino (ViaCEP):
  - **Destino no RJ:** por km — Entrega Padrão (tradicional) R$ 1,30/km,
    até 15 dias; Entrega Premium (expressa) R$ 1,70/km, até 9 dias.
  - **Destino fora do RJ (qualquer outra UF):** frete **fixo de R$ 30,00**
    nas duas opções (Padrão até 15 dias / Premium até 9 dias).
- Método no RJ (`server/src/freight.ts`): ViaCEP resolve o CEP de destino,
  Nominatim (OpenStreetMap, grátis, sem chave) geocodifica o destino
  (bairro só se estiver a até 50 km do centro da cidade, senão o
  centro), distância em linha reta (haversine) × 1,3 (fator de
  estrada) para aproximar a distância rodoviária. Não é distância
  rodoviária exata — a distância é usada com metros (km com decimais,
  sem arredondar para km inteiro) e o frete = distância × tarifa,
  arredondado só no final, para centavos. Fora do RJ não há cálculo
  de distância: o frete é o valor fixo.
- O cliente escolhe a opção no checkout; o total = produtos + frete
  da opção escolhida. O frete é recalculado no servidor em
  `createOrder` a partir do CEP — o valor do frontend nunca é
  confiado. As taxas (R$/km) são editáveis no painel do dono.
- Exemplos: Méier/RJ (RJ, por km) → Padrão/ Premium pelo km; Sé/SP
  (fora do RJ) → R$ 30,00 nas duas opções; Manaus/AM → R$ 30,00.

## Painel do dono — acesso escondido (só o dono)

- **Não há mais botão visível na vitrine.** O botão "Sou o dono" foi
  removido do cabeçalho da loja — nenhum cliente vê como entrar no painel.
- Para abrir o painel, o dono digita na barra de endereço o link da loja
  com `?admin=1` no final:
  `https://2k-imports.pages.dev/?admin=1`
  (também funciona `https://2k-imports.pages.dev/#painel`).
- Abre o prompt do token: digite o `ADMIN_TOKEN` (o mesmo que está nas
  variáveis de ambiente no Render). Sem o token, ninguém entra — o link
  escondido sozinho não abre o painel.
- Com a loja em manutenção, o acesso do dono continua pelo link pequeno
  "Acesso do dono / Painel" na tela azul de manutenção.
- Para sair do painel, use "Sair / trocar token" dentro do painel.
