// Servidor standalone da 2K Imports (Bun/Node).
// Expõe as 10 ações do artefato original como endpoints REST
// POST /api/<acao>, com os mesmos nomes e payloads.
// Substitui: ctx.db -> Drizzle/Turso, ctx.viewer.isOwner -> ADMIN_TOKEN,
// ctx.agent.spawnTask (Mercado Pago/Gmail) -> chamadas diretas ao
// Mercado Pago (mercadopago.ts) e ao Resend (email.ts).
// start: `bun run start` (ou `bun server/src/index.ts` em dev).
import { asc, desc, eq } from "drizzle-orm";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "./db";
import { orderItems, orders, products, restockAlerts, storeSettings } from "./schema";
import { cancelPayment, createPayment, getPayment } from "./mercadopago";
import { confirmationEmailHtml, resolveFrom, sendConfirmationEmail } from "./email";

const PORT = Number(process.env.PORT || 3000);
const PAYMENT_TIMEOUT_MS = 5 * 60 * 1000; // 5 minutos
const MP_TIMEOUT_MS = 30 * 60 * 1000; // folga de 30 min no Pix do MP

const isOwner = (req: Request) =>
  (req.headers.get("x-admin-token") || "") === (process.env.ADMIN_TOKEN || "") &&
  !!process.env.ADMIN_TOKEN;

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" } });
const bad = (msg: string, status = 400) => json({ error: msg }, status);

// Erro técnico do Mercado Pago: só vai para o console/painel do dono.
// O cliente recebe apenas uma mensagem amigável.
const friendlyError = (detail: string, method?: string) => {
  if (method === "pix") return "Pagamento Pix não aprovado. Tente de novo no Pix, ou pague com cartão.";
  if (detail.includes("high_risk") || detail.includes("rejected"))
    return "Pagamento não aprovado. Confira os dados do cartão ou tente outro método de pagamento.";
  return "Pagamento não aprovado. Tente novamente ou escolha outro método de pagamento.";
};

const code = () => `IMP-${Math.random().toString(36).slice(2, 8).toUpperCase()}-${Math.floor(1000 + Math.random() * 9000)}`;
const names = (full: string) => {
  const [firstName, ...rest] = full.trim().split(/\s+/);
  return { firstName, lastName: rest.join(" ") || firstName };
};

const createOrderSchema = z.object({
  items: z.array(z.object({ productId: z.number(), size: z.enum(["P", "M", "G", "GG", "Único"]), qty: z.number().int().min(1).max(20) })).min(1),
  customer: z.object({ name: z.string(), email: z.string().email(), phone: z.string(), cpf: z.string() }),
  address: z.object({ cep: z.string(), street: z.string(), number: z.string(), complement: z.string().optional(), district: z.string(), city: z.string(), state: z.string().length(2) }),
  payment: z.object({ method: z.enum(["pix", "credit", "debit"]), cardToken: z.string().optional(), paymentMethodId: z.string().optional(), issuerId: z.string().optional(), installments: z.number().int().min(1).max(12).default(1) }),
});

async function returnStock(orderId: number) {
  const items = await db.select().from(orderItems).where(eq(orderItems.orderId, orderId));
  for (const it of items) {
    // Devolução atômica (stock = stock + qty): duas devoluções
    // simultâneas do mesmo pedido não se sobrescrevem.
    await db.run(sql`UPDATE products SET stock = stock + ${it.qty} WHERE id = ${it.productId}`);
  }
}

async function notifyApproved(order: typeof orders.$inferSelect) {
  const items = await db.select().from(orderItems).where(eq(orderItems.orderId, order.id));
  const address = `${order.street}, ${order.number}${order.complement ? " - " + order.complement : ""}, ${order.district}, ${order.city}/${order.state}, CEP ${order.cep}`;
  const html = confirmationEmailHtml({
    code: order.code, paymentMethod: order.paymentMethod || "",
    items: items.map((i) => ({ name: i.name, size: i.size, qty: i.qty, unitPriceCents: i.unitPriceCents })),
    totalCents: order.totalCents, address,
  });
  const toClient = await sendConfirmationEmail({ to: order.customerEmail, subject: `Pedido ${order.code} aprovado — 2K Imports`, html });
  const owner = process.env.OWNER_EMAIL;
  const toOwner = owner ? await sendConfirmationEmail({ to: owner, subject: `Novo pedido aprovado ${order.code} — 2K Imports`, html }) : { sent: false, detail: "OWNER_EMAIL não configurado" };
  const sent = toClient.sent && toOwner.sent;
  // Só marca como notificado quando os dois e-mails foram aceitos pelo
  // Resend. Antes, o carimbo era gravado mesmo com falha, e o painel
  // mostrava "e-mails enviados" enquanto nada tinha chegado — e o
  // detalhe do erro ficava escondido. Sem carimbo, a falha fica visível
  // no painel (emailNoticeDetail) e um reenvio pode tentar de novo.
  await db.update(orders).set({ emailNotifiedAt: sent ? Date.now() : null, emailNoticeDetail: `cliente: ${toClient.detail}; dono: ${toOwner.detail}` }).where(eq(orders.id, order.id));
  return sent;
}

async function pollPayment(orderId: number, mpId: number | string, expiresAt: number) {
  // Polling a cada ~15s até aprovar ou expirar (5 min).
  while (Date.now() < expiresAt) {
    await new Promise((r) => setTimeout(r, 15000));
    const [o] = await db.select().from(orders).where(eq(orders.id, orderId));
    if (!o || o.paymentStatus === "approved" || o.paymentStatus === "cancelled" || o.paymentStatus === "rejected") return;
    try {
      const mp = await getPayment(mpId);
      if (mp.status === "approved") {
        await db.update(orders).set({ paymentStatus: "approved", status: "pago", paymentDetail: "accredited" }).where(eq(orders.id, orderId));
        const [fresh] = await db.select().from(orders).where(eq(orders.id, orderId));
        if (fresh) await notifyApproved(fresh);
        return;
      }
      if (mp.status === "rejected" || mp.status === "cancelled") {
        await db.update(orders).set({ paymentStatus: mp.status, status: "pagamento_recusado", paymentDetail: mp.status_detail || mp.status }).where(eq(orders.id, orderId));
        await returnStock(orderId);
        return;
      }
    } catch { /* tenta de novo no próximo ciclo */ }
  }
  const [o] = await db.select().from(orders).where(eq(orders.id, orderId));
  if (o && o.paymentStatus !== "approved") {
    try { if (o.mpPaymentId) await cancelPayment(o.mpPaymentId); } catch {}
    await db.update(orders).set({ paymentStatus: "cancelled", status: "cancelado_expirado", paymentDetail: "Pagamento não confirmado em 5 minutos: pedido cancelado e produto devolvido ao estoque." }).where(eq(orders.id, orderId));
    await returnStock(orderId);
  }
}

const handlers: Record<string, (req: Request, body: any) => Promise<Response>> = {
  async getStore() {
    const list = await db.select().from(products).orderBy(asc(products.sort));
    return json({ products: list.map((p) => ({ id: p.id, slug: p.slug, name: p.name, category: p.category, description: p.description, priceCents: p.priceCents, stock: p.stock, imageKey: p.imageKey })) });
  },
  async listOrders(req) {
    if (!isOwner(req)) return bad("Só o dono da loja pode ver os pedidos.", 403);
    // Mais recentes primeiro: antes era ascendente e o pedido aprovado
    // ficava no fim da lista, abaixo de todos os testes antigos — o dono
    // olhava o painel e não via os pedidos recentes.
    const list = await db.select().from(orders).orderBy(desc(orders.createdAt));
    const out = [];
    for (const o of list) {
      const items = await db.select().from(orderItems).where(eq(orderItems.orderId, o.id));
      out.push({ ...o, items });
    }
    return json({ orders: out });
  },
  async updateProduct(req, body) {
    if (!isOwner(req)) return bad("Só o dono pode alterar produtos.", 403);
    const { productId, priceCents, stock } = z.object({ productId: z.number(), priceCents: z.number().int().min(0).max(100000000), stock: z.number().int().min(0).max(100000) }).parse(body);
    const [target] = await db.select().from(products).where(eq(products.id, productId));
    if (!target) return bad("Produto não encontrado.", 404);
    // Preço único dos conjuntos: ao alterar o preço de um conjunto, TODOS
    // os conjuntos passam a custar o mesmo valor. O estoque continua
    // separado por peça (só o produto editado tem o estoque alterado).
    // Nenhum preço novo é inventado aqui — o valor é o que o dono digitou.
    if (target.category === "Conjuntos") {
      await db.update(products).set({ priceCents }).where(eq(products.category, "Conjuntos"));
    } else {
      await db.update(products).set({ priceCents }).where(eq(products.id, productId));
    }
    await db.update(products).set({ stock }).where(eq(products.id, productId));
    return json({ ok: true, priceSyncedToAllConjuntos: target.category === "Conjuntos" });
  },
  async listRestockAlerts(req) {
    if (!isOwner(req)) return bad("Só o dono da loja pode ver os avisos.", 403);
    const list = await db.select().from(restockAlerts).orderBy(asc(restockAlerts.createdAt));
    return json({ alerts: list });
  },
  async notifyRestock(_req, body) {
    // Público, sem token: qualquer cliente pode pedir aviso de volta
    // de estoque. E-mail obrigatório; WhatsApp opcional.
    const { productSlug, email, phone } = z.object({
      productSlug: z.string().min(1).max(120),
      email: z.string().email().max(200),
      phone: z.string().max(40).optional().default(""),
    }).parse(body);
    const [p] = await db.select().from(products).where(eq(products.slug, productSlug));
    if (!p) return bad("Produto não encontrado.", 404);
    await db.insert(restockAlerts).values({ productSlug, email: email.trim().toLowerCase(), phone: (phone || "").trim(), createdAt: Date.now() });
    return json({ ok: true });
  },
  async getSettings() {
    const [s] = await db.select().from(storeSettings).where(eq(storeSettings.id, 1));
    return json({ instagramHandle: s?.instagramHandle ?? "@2kimports_reserva", shippingNote: s?.shippingNote ?? "Frete calculado no checkout por CEP.", freeShippingThresholdCents: s?.freeShippingThresholdCents ?? null });
  },
  async updateSettings(req, body) {
    if (!isOwner(req)) return bad("Só o dono pode alterar as configurações.", 403);
    const input = z.object({ instagramHandle: z.string().max(60).optional(), shippingNote: z.string().max(300).optional(), freeShippingThresholdCents: z.number().int().min(0).max(100000000).nullable().optional() }).parse(body);
    await db.insert(storeSettings).values({ id: 1, ...input }).onConflictDoUpdate({ target: storeSettings.id, set: input });
    return json({ ok: true });
  },
  async getOrderStatus(_req, body) {
    const { code: c } = z.object({ code: z.string() }).parse(body);
    const [o] = await db.select().from(orders).where(eq(orders.code, c));
    if (!o) return bad("Pedido não encontrado.", 404);
    // Itens inclusos: a tela de confirmação e o "Acompanhar pedido"
    // precisam listar as peças; o erro técnico segue só para o dono.
    const items = await db.select().from(orderItems).where(eq(orderItems.orderId, o.id));
    return json({ ...o, items, paymentDetail: null });
  },
  async createOrder(_req, body) {
    const input = createOrderSchema.parse(body);
    // O estoque é por PEÇA, não por tamanho: duas linhas do mesmo
    // produto (mesmo item adicionado 2x, ou tamanhos P e M) somam no
    // mesmo estoque. Por isso a quantidade é agregada por produto
    // antes de qualquer validação — checar linha por linha deixava
    // passar 1+1+1+1 de um produto com só 1 em estoque.
    const qtyByProduct = new Map<number, number>();
    for (const it of input.items) qtyByProduct.set(it.productId, (qtyByProduct.get(it.productId) ?? 0) + it.qty);
    let total = 0;
    const lines: { product: typeof products.$inferSelect; size: string; qty: number }[] = [];
    for (const it of input.items) {
      const [p] = await db.select().from(products).where(eq(products.id, it.productId));
      if (!p) return bad("Produto não encontrado.", 404);
      if (p.priceCents <= 0) return bad(`"${p.name}" ainda está sem preço definido.`, 400);
      total += p.priceCents * it.qty;
      lines.push({ product: p, size: it.size, qty: it.qty });
    }
    for (const [productId, qty] of qtyByProduct) {
      const p = lines.find((l) => l.product.id === productId)!.product;
      if (p.stock <= 0) return bad(`"${p.name}" está esgotado.`, 400);
      if (qty > p.stock)
        return bad(`Só ${p.stock} ${p.stock === 1 ? "unidade" : "unidades"} em estoque de "${p.name}" — ajuste a quantidade na sacola.`, 400);
    }
    // Reserva ATÔMICA do estoque, ANTES de criar pedido/pagamento:
    // um único UPDATE condicional (stock = stock - qty WHERE stock >= qty)
    // só baixa se ainda houver estoque naquele instante, então dois
    // pedidos simultâneos da última unidade não vendem a mesma peça —
    // o segundo vê rowsAffected 0 e é rejeitado, sem pedido criado.
    const reserved: { productId: number; qty: number }[] = [];
    for (const [productId, qty] of qtyByProduct) {
      const res: any = await db.run(sql`UPDATE products SET stock = stock - ${qty} WHERE id = ${productId} AND stock >= ${qty}`);
      if (!(res?.rowsAffected > 0)) {
        for (const r of reserved) await db.run(sql`UPDATE products SET stock = stock + ${r.qty} WHERE id = ${r.productId}`);
        const [fresh] = await db.select().from(products).where(eq(products.id, productId));
        const name = fresh?.name ?? "produto";
        const left = fresh?.stock ?? 0;
        return bad(left <= 0 ? `"${name}" está esgotado.` : `Só ${left} ${left === 1 ? "unidade" : "unidades"} em estoque de "${name}" — ajuste a quantidade na sacola.`, 400);
      }
      reserved.push({ productId, qty });
    }
    let order: typeof orders.$inferSelect | undefined;
    try {
      const orderCode = code();
      const expiresAt = Date.now() + PAYMENT_TIMEOUT_MS;
      [order] = await db.insert(orders).values({
        code: orderCode, status: "aguardando_pagamento", paymentMethod: input.payment.method,
        paymentStatus: "processando", totalCents: total,
        customerName: input.customer.name, customerEmail: input.customer.email,
        customerPhone: input.customer.phone, customerCpf: input.customer.cpf.replace(/\D/g, ""),
        cep: input.address.cep, street: input.address.street, number: input.address.number,
        complement: input.address.complement || null, district: input.address.district,
        city: input.address.city, state: input.address.state,
        createdAt: Date.now(), paymentExpiresAt: expiresAt,
      }).returning();
      for (const l of lines) {
        await db.insert(orderItems).values({ orderId: order.id, productId: l.product.id, name: l.product.name, size: l.size, qty: l.qty, unitPriceCents: l.product.priceCents });
      }
    } catch (e) {
      // Falhou antes de o pedido existir: desfaz a reserva.
      for (const r of reserved) await db.run(sql`UPDATE products SET stock = stock + ${r.qty} WHERE id = ${r.productId}`);
      throw e;
    }
    const orderCode = order.code;
    const expiresAt = order.paymentExpiresAt ?? Date.now() + PAYMENT_TIMEOUT_MS;
    const { firstName, lastName } = names(input.customer.name);
    const amount = total / 100;
    try {
      const mp = await createPayment({
        transactionAmount: amount,
        description: `Pedido ${orderCode} — 2K Imports`,
        paymentMethodId: input.payment.method === "pix" ? "pix" : (input.payment.paymentMethodId || "visa"),
        externalReference: orderCode,
        token: input.payment.cardToken,
        issuerId: input.payment.issuerId,
        installments: input.payment.installments,
        payer: { email: input.customer.email, firstName, lastName, identification: { type: "CPF", number: input.customer.cpf.replace(/\D/g, "") } },
      });
      const qr = mp.point_of_interaction?.transaction_data?.qr_code_base64 || null;
      const copyPaste = mp.point_of_interaction?.transaction_data?.qr_code || null;
      // A contagem de 5 min só começa quando QR + copia-e-cola aparecem:
      // reinicia o prazo aqui, na hora que o Mercado Pago devolve o QR.
      const qrExpiresAt = Date.now() + PAYMENT_TIMEOUT_MS;
      await db.update(orders).set({ mpPaymentId: String(mp.id), paymentStatus: mp.status, paymentDetail: mp.status_detail || null, pixQrBase64: qr, pixCopyPaste: copyPaste, paymentExpiresAt: qrExpiresAt }).where(eq(orders.id, order.id));
      if (mp.status === "approved") {
        await db.update(orders).set({ status: "pago" }).where(eq(orders.id, order.id));
        const [fresh] = await db.select().from(orders).where(eq(orders.id, order.id));
        if (fresh) await notifyApproved(fresh);
      } else {
        void pollPayment(order.id, mp.id, qrExpiresAt);
      }
      return json({ code: orderCode, paymentStatus: mp.status, pixQrBase64: qr, pixCopyPaste: copyPaste, expiresAt: qrExpiresAt, friendlyError: mp.status === "rejected" ? friendlyError(mp.status_detail || "rejected", input.payment.method) : null });
    } catch (e: any) {
      const detail = e?.body ? `${e.body.message || ""} ${JSON.stringify(e.body.cause || [])}`.trim() : String(e?.message || e);
      await db.update(orders).set({ paymentStatus: "rejected", status: "pagamento_recusado", paymentDetail: detail.slice(0, 4000) }).where(eq(orders.id, order.id));
      await returnStock(order.id);
      console.error("Mercado Pago error:", detail);
      return json({ code: orderCode, paymentStatus: "rejected", friendlyError: friendlyError(detail, input.payment.method) }, 200);
    }
  },
  async recordPaymentResult(_req, body) {
    const { code: c, paymentStatus, mpPaymentId, paymentDetail, pixQrBase64, pixCopyPaste } = z.object({
      code: z.string(), paymentStatus: z.enum(["approved", "pending", "in_process", "rejected", "cancelled", "refunded"]),
      mpPaymentId: z.string().optional(), paymentDetail: z.string().max(4000).optional(),
      pixQrBase64: z.string().max(20000).optional(), pixCopyPaste: z.string().max(2000).optional(),
    }).parse(body);
    const [o] = await db.select().from(orders).where(eq(orders.code, c));
    if (!o) return bad("Pedido não encontrado.", 404);
    await db.update(orders).set({
      paymentStatus, mpPaymentId: mpPaymentId ?? o.mpPaymentId, paymentDetail: paymentDetail ?? o.paymentDetail,
      pixQrBase64: pixQrBase64 ?? o.pixQrBase64, pixCopyPaste: pixCopyPaste ?? o.pixCopyPaste,
      status: paymentStatus === "approved" ? "pago" : paymentStatus === "rejected" ? "pagamento_recusado" : o.status,
    }).where(eq(orders.id, o.id));
    if (paymentStatus === "approved") {
      const [fresh] = await db.select().from(orders).where(eq(orders.id, o.id));
      if (fresh && !fresh.emailNotifiedAt) await notifyApproved(fresh);
    }
    if (paymentStatus === "rejected" || paymentStatus === "cancelled") await returnStock(o.id);
    return json({ ok: true });
  },
  async cancelOrder(_req, body) {
    const { code: c } = z.object({ code: z.string() }).parse(body);
    const [o] = await db.select().from(orders).where(eq(orders.code, c));
    if (!o) return bad("Pedido não encontrado.", 404);
    if (o.paymentStatus === "approved") return bad("Pedido já pago, não pode ser cancelado.", 400);
    try { if (o.mpPaymentId) await cancelPayment(o.mpPaymentId); } catch {}
    await db.update(orders).set({ paymentStatus: "cancelled", status: "cancelado", paymentDetail: "Cancelado pelo cliente." }).where(eq(orders.id, o.id));
    await returnStock(o.id);
    return json({ ok: true });
  },
  async expireOrder(_req, body) {
    const { code: c } = z.object({ code: z.string() }).parse(body);
    const [o] = await db.select().from(orders).where(eq(orders.code, c));
    if (!o) return bad("Pedido não encontrado.", 404);
    if (o.paymentStatus === "approved") return json({ ok: true });
    try { if (o.mpPaymentId) await cancelPayment(o.mpPaymentId); } catch {}
    await db.update(orders).set({ paymentStatus: "cancelled", status: "cancelado_expirado", paymentDetail: "Pagamento não confirmado em 5 minutos: pedido cancelado e produto devolvido ao estoque." }).where(eq(orders.id, o.id));
    await returnStock(o.id);
    return json({ ok: true });
  },
  async emailDiagnostics(req) {
    // Só o dono. Devolve apenas booleanos e o remetente em uso — nunca
    // valores de segredos. Serve para o painel mostrar por que o e-mail
    // de confirmação não está chegando, sem precisar ler log do Render.
    if (!isOwner(req)) return bad("Só o dono da loja pode ver o diagnóstico.", 403);
    return json({
      resendKeyConfigured: Boolean(process.env.RESEND_API_KEY),
      ownerEmailConfigured: Boolean(process.env.OWNER_EMAIL),
      from: resolveFrom(),
    });
  },
  async resendConfirmationEmail(req, body) {
    // Só o dono, só pedido APROVADO, só se ainda não foi notificado.
    // Reenvia os dois e-mails de confirmação (cliente + dono) sem
    // criar novo pedido nem cobrar nada — é o botão de reteste depois
    // de corrigir o remetente. Não envia para pedido recusado/cancelado.
    if (!isOwner(req)) return bad("Só o dono da loja pode reenviar o e-mail.", 403);
    const { code: c } = z.object({ code: z.string() }).parse(body);
    const [o] = await db.select().from(orders).where(eq(orders.code, c));
    if (!o) return bad("Pedido não encontrado.", 404);
    if (o.paymentStatus !== "approved") return bad("Só pedidos aprovados recebem e-mail de confirmação.", 400);
    if (o.emailNotifiedAt) return json({ ok: true, sent: true, detail: "E-mails já enviados para este pedido." });
    const sent = await notifyApproved(o);
    const [fresh] = await db.select().from(orders).where(eq(orders.id, o.id));
    return json({ ok: true, sent, detail: fresh?.emailNoticeDetail ?? null });
  },
  async markEmailNotified(_req, body) {
    const { code: c, sent, detail } = z.object({ code: z.string(), sent: z.boolean(), detail: z.string().optional() }).parse(body);
    await db.update(orders).set({ emailNotifiedAt: Date.now(), emailNoticeDetail: detail || null }).where(eq(orders.code, c));
    return json({ ok: true });
  },
  async markWhatsappNotified(_req, body) {
    // Legado: a confirmação agora vai por e-mail; não dispara WhatsApp.
    const { code: c, sent, detail } = z.object({ code: z.string(), sent: z.boolean(), detail: z.string().optional() }).parse(body);
    await db.update(orders).set({ whatsappNotifiedAt: Date.now(), whatsappNoticeDetail: detail || null }).where(eq(orders.code, c));
    return json({ ok: true });
  },
};

// Na subida do servidor, garante os 3 conjuntos novos no banco ao vivo
// (idempotente, por slug): é isso que aplica a migração 0006 no Render,
// sem precisar de db:migrate no Build Command e sem tocar nos dados
// existentes. Preço inicial R$ 264,90 (o do conjunto cinza/preto),
// estoque 0 — o dono libera cada cor no painel.
// Configurações da loja (Instagram, aviso de frete, frete grátis): tabela
// criada na subida se não existir, com 1 linha padrão (id 1).
try {
  await db.run(sql`CREATE TABLE IF NOT EXISTS store_settings (id INTEGER PRIMARY KEY, instagram_handle TEXT NOT NULL DEFAULT '@2kimports_reserva', shipping_note TEXT NOT NULL DEFAULT 'Frete calculado no checkout por CEP.', free_shipping_threshold_cents INTEGER)`);
  await db.insert(storeSettings).values({ id: 1 }).onConflictDoNothing();
  // Migração do handle antigo para o novo (só se ainda estiver o antigo,
  // para não sobrescrever um handle que o dono troque depois no painel).
  await db.run(sql`UPDATE store_settings SET instagram_handle = '@2kimports_reserva' WHERE id = 1 AND instagram_handle = '@2kdostrampos7'`);
} catch (e) {
  console.error("Falha ao garantir store_settings:", e);
}

const NEW_CONJUNTOS = [
  { slug: "conjunto-rosa", name: "Conjunto Syna World Rosa", category: "Conjuntos", description: "Conjunto Syna World rosa e branco, camiseta + bermuda com logo grafite.", priceCents: 26490, stock: 0, imageKey: "conjunto-rosa", sort: 9 },
  { slug: "conjunto-branco-azul", name: "Conjunto Syna World Branco/Azul", category: "Conjuntos", description: "Conjunto Syna World branco e azul, camiseta + bermuda com logo grafite.", priceCents: 26490, stock: 0, imageKey: "conjunto-branco-azul", sort: 10 },
  { slug: "conjunto-preto-branco", name: "Conjunto Syna World Preto/Branco", category: "Conjuntos", description: "Conjunto Syna World preto e branco, camiseta + bermuda com logo grafite.", priceCents: 26490, stock: 0, imageKey: "conjunto-preto-branco", sort: 11 },
];
try {
  await db.insert(products).values(NEW_CONJUNTOS).onConflictDoNothing();
} catch (e) {
  console.error("Falha ao garantir novos conjuntos:", e);
}

// Peças avulsas + Óculos / Lupas (migração 0007): garante os 5 produtos
// no banco ao vivo, idempotente por slug. Preços PLACEHOLDER (short
// R$ 129,90; óculos R$ 99,90; blusa avulsa R$ 129,90, igual às blusas),
// estoque 0 — o dono define preço real e libera no painel.
const NEW_PRODUCTS = [
  { slug: "blusa-avulsa", name: "Blusa Syna World Avulsa", category: "Casacos", description: "Blusa Syna World avulsa, vendida separada do conjunto.", priceCents: 12990, stock: 0, imageKey: "blusa", sort: 12 },
  { slug: "short-avulso", name: "Short Syna World Avulso", category: "Shorts", description: "Short Syna World avulso, vendido separado do conjunto.", priceCents: 12990, stock: 0, imageKey: "conjunto", sort: 13 },
  { slug: "oculos-prata", name: "Óculos Syna World Prata", category: "Óculos", description: "Óculos Syna World com lentes prateadas e armação dourada. Tamanho único.", priceCents: 9990, stock: 0, imageKey: "oculos-prata", sort: 14 },
  { slug: "oculos-dourado", name: "Óculos Syna World Dourado", category: "Óculos", description: "Óculos Syna World com lentes douradas e armação dourada. Tamanho único.", priceCents: 9990, stock: 0, imageKey: "oculos-dourado", sort: 15 },
  { slug: "oculos-preto", name: "Óculos Syna World Preto", category: "Óculos", description: "Óculos Syna World com lentes pretas e armação dourada. Tamanho único.", priceCents: 9990, stock: 0, imageKey: "oculos-preto", sort: 16 },
];
try {
  await db.insert(products).values(NEW_PRODUCTS).onConflictDoNothing();
} catch (e) {
  console.error("Falha ao garantir novos produtos avulsos e óculos:", e);
}

// 4 novos casacos (migração 0010): garante os produtos no banco ao
// vivo, idempotente por slug. Preço R$ 274,90 (mesmo dos casacos já à
// venda, placeholder — o dono define o preço real no painel),
// estoque 0 — o dono libera cada peça no painel.
const NEW_CASACOS = [
  { slug: "casaco-cinza-rosa", name: "Casaco Syna World Cinza/Rosa", category: "Casacos", description: "Moletom com capuz cinza, logo Syna World rosa no capuz e cordão rosa.", priceCents: 27490, stock: 0, imageKey: "casaco-cinza-rosa", sort: 17 },
  { slug: "casaco-branco", name: "Casaco Syna World Branco", category: "Casacos", description: "Moletom com capuz branco, logo Syna World preto no peito.", priceCents: 27490, stock: 0, imageKey: "casaco-branco", sort: 18 },
  { slug: "casaco-puffer-preto", name: "Casaco Puffer Syna World Preto/Menta", category: "Casacos", description: "Jaqueta puffer preta com mangas menta e logo Syna World menta no capuz.", priceCents: 27490, stock: 0, imageKey: "casaco-puffer-preto", sort: 19 },
  { slug: "casaco-azul", name: "Casaco Syna World Azul", category: "Casacos", description: "Moletom com capuz azul royal, logo Syna World branco no peito.", priceCents: 27490, stock: 0, imageKey: "casaco-azul", sort: 20 },
];
try {
  await db.insert(products).values(NEW_CASACOS).onConflictDoNothing();
} catch (e) {
  console.error("Falha ao garantir novos casacos:", e);
}

// Mover Blusas -> Casacos (migração 0009, pedido do dono): aplica no
// banco ao vivo na subida, idempotente — só afeta linhas ainda em
// 'Blusas'. Nomes, preços, estoques e imagens não mudam.
try {
  await db.run(sql`UPDATE products SET category = 'Casacos' WHERE category = 'Blusas'`);
} catch (e) {
  console.error("Falha ao mover Blusas para Casacos:", e);
}

// Tabela do "Avise-me quando voltar" (migração 0008): criada na subida
// se não existir, para o endpoint público notifyRestock funcionar.
try {
  await db.run(sql`CREATE TABLE IF NOT EXISTS restock_alerts (id INTEGER PRIMARY KEY AUTOINCREMENT, product_slug TEXT NOT NULL, email TEXT NOT NULL, phone TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL)`);
} catch (e) {
  console.error("Falha ao garantir restock_alerts:", e);
}

Bun.serve({
  port: PORT,
  async fetch(req) {
    const url = new URL(req.url);
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Content-Type, X-Admin-Token" } });
    if (url.pathname === "/health") return json({ ok: true });
    const m = url.pathname.match(/^\/api\/([a-zA-Z]+)$/);
    if (req.method === "POST" && m && handlers[m[1]]) {
      try {
        const body = await req.json().catch(() => ({}));
        return await handlers[m[1]](req, body);
      } catch (e: any) {
        console.error(e);
        return bad(e?.message || "Erro interno", 400);
      }
    }
    return bad("Rota não encontrada.", 404);
  },
});
console.log(`2K Imports rodando na porta ${PORT}`);
