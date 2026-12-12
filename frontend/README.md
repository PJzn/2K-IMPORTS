# 2K IMPORTS — frontend (Cloudflare Pages)

Vitrine + checkout da loja 2K IMPORTS (Syna World, streetwear em azul,
cinza, branco e degradê preto), adaptada do artefato `imports` da Muse
para rodar fora dela, falando com o backend do Render por REST.

## O que mudou em relação ao artefato

- Sem `@hatch/space-sdk/client`: `src/api.ts` é o cliente REST do
  projeto portátil (`POST /api/<acao>` em `VITE_API_URL`), com uma
  camada de normalização — o backend do Render devolve o pedido cru
  (sem `{ order }`, sem `items`, datas em milissegundos) e o `getStore`
  sem `isOwner`; o `api.ts` converte tudo para o formato que o
  `App.tsx` já usava.
- `src/main.tsx` cria o próprio `QueryClient` (sem o da SDK) e monta
  em `#root`.
- Build com **Vite** (`vite.config.ts`), não com `client/build.mjs`.
- Painel do dono: como não há mais `isOwner` do servidor, o botão
  **“Sou o dono”** no topo pede o `ADMIN_TOKEN` (o mesmo que está nas
  variáveis do Render) e guarda só no navegador (localStorage). Com
  ele, aparecem o botão **Painel** e as chamadas `listOrders` /
  `updateProduct` (com `X-Admin-Token`).
- Preços/estoque vêm do banco do Turso: só o conjunto azul/preto está
  a R$ 1,00 com estoque 2; as outras 7 peças estão R$ 0.000,00 e
  esgotadas, como no seed.
- Uma limitação conhecida: a tela de confirmação do pedido não lista
  as peças compradas (o `getOrderStatus` do backend não devolve os
  itens). QR Code Pix, contagem de 5 minutos, status e e-mail de
  confirmação funcionam normalmente.

## Variáveis de ambiente (Cloudflare Pages → Settings → Environment variables)

| Variável | Valor |
|---|---|
| `VITE_API_URL` | `https://twok-imports.onrender.com` (sem barra no final) |
| `VITE_MERCADOPAGO_PUBLIC_KEY` | Public Key de produção do Mercado Pago (é pública por design; se faltar, o código usa a mesma chave embutida como reserva) |

Nunca coloque o Access Token do Mercado Pago, o token do Turso ou o
`ADMIN_TOKEN` aqui — eles ficam só nas variáveis secretas do Render.

## Deploy no Cloudflare Pages (passo a passo para o Lima)

1. Entre em **dash.cloudflare.com** (crie a conta grátis, se ainda não tiver).
2. No menu, **Workers & Pages** → **Create** → **Pages** → **Connect to Git**.
3. Conecte o GitHub e escolha o repositório **`PJzn/2k-imports`**.
4. Em **Set up builds and deployments**:
   - **Project name:** `2k-imports` (o link fica `https://2k-imports.pages.dev`)
   - **Production branch:** `main`
   - **Framework preset:** Vite (ou None — o importante são os comandos abaixo)
   - **Root directory:** `frontend`
   - **Build command:** `bun install && bun run build`
     - Se o Cloudflare não aceitar `bun`, use `npm install && npm run build`.
   - **Build output directory:** `dist`
5. Em **Environment variables**, adicione as duas da tabela acima
   (para Production).
6. Clique em **Save and Deploy** e espere o build terminar.
7. O link público é `https://2k-imports.pages.dev` — é esse o link
   para mandar ao amigo testar.
8. Atenção: o backend no Render (plano Free) dorme após 15 minutos
   sem visita; na primeira visita à loja, espere ~1 minuto ele acordar.

## Desenvolvimento local

```bash
cd frontend
bun install
cp .env.example .env   # já vem com a URL do Render
bun run dev            # http://localhost:5173
bun run build          # gera dist/
```

## Teste com o amigo (roteiro)

1. Abrir o link do Cloudflare, esperar o Render acordar (~1 min).
2. Comprar o conjunto de teste de R$ 1,00 (estoque 2).
3. Pix: o QR Code tem de ficar aberto com a contagem de 5 minutos;
   pagar de verdade; confirmar pedido "pago" e e-mail de confirmação.
4. Cartão: usar cartão de **outra pessoa**, não o do dono — o
   pagamento do próprio dono para si mesmo já foi recusado pelo
   antifraude (`cc_rejected_high_risk`); isso não é erro do site.
5. Botão "Cancelar compra" no Pix: o produto volta ao estoque.
