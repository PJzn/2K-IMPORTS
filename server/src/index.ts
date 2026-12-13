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
import { customerSessions, customers, emailVerifications, orderItems, orders, products, restockAlerts, storeSettings } from "./schema";
import { cancelPayment, createPayment, getPayment } from "./mercadopago";
import { confirmationEmailHtml, resolveFrom, sendConfirmationEmail, sendVerificationCodeEmail } from "./email";
import { CODE_MAX_ATTEMPTS, CODE_MAX_PER_HOUR, CODE_TTL_MS, SESSION_TTL_MS, VERIFICATION_TOKEN_TTL_MS, clearFailedLogins, hashPassword, loginBlocked, newCode, newToken, recordFailedLogin, sha256, verifyCode, verifyPassword } from "./auth";
import { calcFreight, DEFAULT_FREIGHT_RATE_CENTS_PER_KM, DEFAULT_PREMIUM_RATE_CENTS_PER_KM, DEFAULT_STANDARD_RATE_CENTS_PER_KM, ORIGIN_CEP, type DeliveryOptionId } from "./freight";

const PORT = Number(process.env.PORT || 3000);
const PAYMENT_TIMEOUT_MS = 5 * 60 * 1000; // 5 minutos

const isOwner = (req: Request) =>
  (req.headers.get("x-admin-token") || "") === (process.env.ADMIN_TOKEN || "") &&
  !!process.env.ADMIN_TOKEN;

const FREIGHT_NOTE = "Frete calculado no checkout pelo seu CEP. Enviado do RJ: no Rio de Janeiro, Entrega Padrão R$ 1,30/km (até 15 dias) ou Entrega Premium R$ 1,70/km (até 9 dias). Fora do RJ, frete fixo de R$ 30,00 nas duas opções.";

// CPF: 11 dígitos, rejeita todos iguais e valida os 2 dígitos verificadores.
function isValidCpf(raw: string): boolean {
  const d = raw.replace(/\D/g, "");
  if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;
  const check = (len: number) => {
    let sum = 0;
    for (let i = 0; i < len; i++) sum += Number(d[i]) * (len + 1 - i);
    const r = (sum * 10) % 11;
    return (r === 10 ? 0 : r) === Number(d[len]);
  };
  return check(9) && check(10);
}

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
  customer: z.object({
    name: z.string().trim().min(2),
    email: z.string().email(),
    phone: z.string().refine((v) => { const d = v.replace(/\D/g, ""); return d.length >= 10 && d.length <= 11; }, "Telefone deve ter 10 ou 11 dígitos."),
    cpf: z.string().refine((v) => isValidCpf(v), "CPF inválido."),
  }),
  address: z.object({
    cep: z.string().refine((v) => v.replace(/\D/g, "").length === 8, "CEP deve ter 8 dígitos."),
    street: z.string(), number: z.string(), complement: z.string().optional(), district: z.string(), city: z.string(), state: z.string().length(2),
  }),
  payment: z.object({ method: z.enum(["pix", "credit", "debit"]), cardToken: z.string().optional(), paymentMethodId: z.string().optional(), issuerId: z.string().optional(), installments: z.number().int().min(1).max(12).default(1) }),
  // Entrega escolhida pelo cliente no checkout: "padrao" (R$ 1,30/km,
  // até 15 dias) ou "premium" (R$ 1,70/km, até 9 dias). O servidor
  // recalcula o frete com essa opção — o frontend só escolhe.
  delivery: z.object({ option: z.enum(["padrao", "premium"]) }).optional().default({ option: "padrao" }),
});

// Devolução de estoque idempotente: o carimbo stock_returned_at (coluna
// criada pela migração 0011 e garantida na subida) só deixa a devolução
// acontecer uma vez por pedido — cancelar/expirar/recusar duas vezes
// (cliente + polling + expiração) não devolve o estoque em duplicata.
async function returnStock(orderId: number) {
  try {
    const res: any = await db.run(sql`UPDATE orders SET stock_returned_at = ${Date.now()} WHERE id = ${orderId} AND stock_returned_at IS NULL`);
    if (!(res?.rowsAffected > 0)) return; // já devolvido antes
  } catch (e) {
    // Coluna ainda não existe (banco anterior à migração 0011): cria e tenta de novo.
    try { await db.run(sql`ALTER TABLE orders ADD COLUMN stock_returned_at INTEGER`); } catch {}
    try {
      const res: any = await db.run(sql`UPDATE orders SET stock_returned_at = ${Date.now()} WHERE id = ${orderId} AND stock_returned_at IS NULL`);
      if (!(res?.rowsAffected > 0)) return;
    } catch (e2) { console.error("returnStock: não foi possível carimbar stock_returned_at:", e2); return; }
  }
  const items = await db.select().from(orderItems).where(eq(orderItems.orderId, orderId));
  for (const it of items) {
    await db.run(sql`UPDATE products SET stock = stock + ${it.qty} WHERE id = ${it.productId}`);
  }
}

// Transição de status atômica: só muda se o pedido ainda não estiver num
// estado terminal (pago, recusado ou já cancelado/expirado). Devolve true
// só quando a transição realmente aconteceu — é isso que decide se o
// estoque volta (nunca em cima de um pedido já cancelado/expirado).
const TERMINAL_ORDER_STATUSES = ["cancelado", "cancelado_expirado", "cancelado_cliente", "pagamento_recusado", "pago"];
async function transitionOrder(orderId: number, status: string, paymentStatus: string, detail: string | null): Promise<boolean> {
  const res: any = await db.run(sql`UPDATE orders SET status = ${status}, payment_status = ${paymentStatus}, payment_detail = ${detail} WHERE id = ${orderId} AND payment_status <> 'approved' AND status NOT IN ('cancelado', 'cancelado_expirado', 'cancelado_cliente', 'pagamento_recusado', 'pago')`);
  return (res?.rowsAffected ?? 0) > 0;
}

// Prova para cancelar/expirar: token do dono OU (código + e-mail do
// cliente igual ao do pedido). Sem prova, qualquer pessoa com o código
// cancelaria o pedido de outra pessoa.
function canCancelOrder(req: Request, body: any, order: typeof orders.$inferSelect): boolean {
  if (isOwner(req)) return true;
  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  return !!email && email === order.customerEmail.toLowerCase();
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
    try { if (o.mpPaymentId) await cancelPayment(o.mpPaymentId); } catch (e) { console.error("pollPayment: cancelPayment falhou:", e); }
    const moved = await transitionOrder(orderId, "cancelado_expirado", "cancelled", "Pagamento não confirmado em 5 minutos: pedido cancelado e produto devolvido ao estoque.");
    if (moved) await returnStock(orderId);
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
    const { productId, priceCents, stock } = z.object({ productId: z.number(), priceCents: z.number().int().min(1).max(100000000), stock: z.number().int().min(0).max(100000) }).parse(body);
    const [target] = await db.select().from(products).where(eq(products.id, productId));
    if (!target) return bad("Produto não encontrado.", 404);
    // Preço único dos conjuntos: ao alterar o preço de um conjunto, os
    // OUTROS conjuntos passam a custar o mesmo valor — EXCETO o produto
    // de teste id 1 / conjunto-azul-preto (R$ 1,00), que nunca entra no
    // sync e nunca é sobrescrito por ele (foi assim que todos os
    // conjuntos foram arrastados para R$ 1,00). O estoque continua
    // separado por peça (só o produto editado tem o estoque alterado).
    // Nenhum preço novo é inventado aqui — o valor é o que o dono digitou.
    // O teste é pelo SLUG, não pelo id: o id do produto de teste é 1
    // no banco ao vivo, mas pode ser outro em outro banco (o id 1 pode
    // ser outro conjunto) — só o slug conjunto-azul-preto é estável.
    if (target.category === "Conjuntos" && target.slug !== "conjunto-azul-preto") {
      await db.run(sql`UPDATE products SET price_cents = ${priceCents} WHERE category = 'Conjuntos' AND slug <> 'conjunto-azul-preto'`);
    } else {
      await db.update(products).set({ priceCents }).where(eq(products.id, productId));
    }
    await db.update(products).set({ stock }).where(eq(products.id, productId));
    return json({ ok: true, priceSyncedToAllConjuntos: target.category === "Conjuntos" && target.slug !== "conjunto-azul-preto" });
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
    if (p.stock > 0) return bad("Este produto já está em estoque — pode comprar direto na loja.", 400);
    // Dedupe por (slug, e-mail): o índice único da migração 0011 +
    // onConflictDoNothing fazem o segundo pedido do mesmo e-mail para
    // a mesma peça virar no-op, sem duplicar a lista do dono.
    await db.insert(restockAlerts).values({ productSlug, email: email.trim().toLowerCase(), phone: (phone || "").trim(), createdAt: Date.now() }).onConflictDoNothing({ target: [restockAlerts.productSlug, restockAlerts.email] });
    return json({ ok: true });
  },
  // ---- Contas de clientes (cadastro com confirmação por e-mail) ----
  // 1) requestVerificationCode: gera um código de 6 dígitos e envia por
  //    e-mail (Resend). O código expira em 10 min; no máximo 5 códigos
  //    por e-mail por hora. Devolve { sent } — false quando o Resend
  //    recusa (ex.: domínio ainda não verificado), para o frontend
  //    avisar o cliente em vez de fingir que o e-mail saiu.
  async requestVerificationCode(_req, body) {
    const { email } = z.object({ email: z.string().email().max(200) }).parse(body);
    const normalized = email.trim().toLowerCase();
    const [existing] = await db.select().from(customers).where(eq(customers.email, normalized));
    if (existing) return bad("Já existe uma conta com este e-mail — faça login.", 400);
    const hourAgo = Date.now() - 60 * 60 * 1000;
    const recent: any = await db.run(sql`SELECT COUNT(*) AS n FROM email_verifications WHERE email = ${normalized} AND created_at > ${hourAgo}`);
    const count = Number(recent?.rows?.[0]?.n ?? 0);
    if (count >= CODE_MAX_PER_HOUR) return bad("Muitos códigos enviados para este e-mail. Aguarde 1 hora e tente de novo.", 429);
    const code = newCode();
    await db.insert(emailVerifications).values({ email: normalized, codeHash: sha256(code), attempts: 0, expiresAt: Date.now() + CODE_TTL_MS, createdAt: Date.now() });
    const result = await sendVerificationCodeEmail(normalized, code);
    return json({ ok: true, sent: result.sent, detail: result.sent ? undefined : result.detail });
  },
  // 2) verifyEmailCode: confere o código (máx. 5 tentativas por código).
  //    Certo: marca verificado e devolve um token de verificação (uso
  //    único, 15 min) que autoriza o cadastro em register.
  async verifyEmailCode(_req, body) {
    const { email, code } = z.object({ email: z.string().email().max(200), code: z.string().trim().regex(/^\d{6}$/, "O código tem 6 dígitos.") }).parse(body);
    const normalized = email.trim().toLowerCase();
    const [row] = await db.select().from(emailVerifications).where(eq(emailVerifications.email, normalized)).orderBy(desc(emailVerifications.createdAt)).limit(1);
    if (!row || row.verifiedAt) return bad("Código expirado ou não encontrado. Peça um novo código.", 400);
    if (row.expiresAt < Date.now()) return bad("Código expirado. Peça um novo código.", 400);
    if (row.attempts >= CODE_MAX_ATTEMPTS) return bad("Muitas tentativas com este código. Peça um novo código.", 400);
    if (!verifyCode(code, row.codeHash)) {
      await db.update(emailVerifications).set({ attempts: row.attempts + 1 }).where(eq(emailVerifications.id, row.id));
      const left = CODE_MAX_ATTEMPTS - row.attempts - 1;
      return bad(left > 0 ? `Código incorreto. Você ainda tem ${left} ${left === 1 ? "tentativa" : "tentativas"}.` : "Código incorreto. Peça um novo código.", 400);
    }
    const token = newToken(24);
    await db.update(emailVerifications).set({ verifiedAt: Date.now(), tokenHash: sha256(token) }).where(eq(emailVerifications.id, row.id));
    return json({ ok: true, verificationToken: token });
  },
  // 3) register: cria a conta — SÓ com token de verificação válido
  //    (e-mail confirmado há no máximo 15 min). Senha com hash scrypt.
  async register(_req, body) {
    const input = z.object({
      name: z.string().trim().min(2).max(120),
      email: z.string().email().max(200),
      phone: z.string().refine((v) => { const d = v.replace(/\D/g, ""); return d.length >= 10 && d.length <= 11; }, "Telefone deve ter 10 ou 11 dígitos."),
      password: z.string().min(6).max(128),
      verificationToken: z.string().min(1),
    }).parse(body);
    const normalized = input.email.trim().toLowerCase();
    const [row] = await db.select().from(emailVerifications).where(eq(emailVerifications.email, normalized)).orderBy(desc(emailVerifications.createdAt)).limit(1);
    const tokenOk = !!row?.verifiedAt && !!row?.tokenHash && row.tokenHash === sha256(input.verificationToken) && Date.now() - row.verifiedAt < VERIFICATION_TOKEN_TTL_MS;
    if (!tokenOk) return bad("Confirme o código enviado para o seu e-mail antes de criar a conta.", 400);
    const [existing] = await db.select().from(customers).where(eq(customers.email, normalized));
    if (existing) return bad("Já existe uma conta com este e-mail — faça login.", 400);
    const now = Date.now();
    const [customer] = await db.insert(customers).values({
      name: input.name.trim(), email: normalized, phone: input.phone.replace(/\D/g, ""),
      passwordHash: hashPassword(input.password), emailVerifiedAt: now, createdAt: now,
    }).returning();
    // Token de verificação é de uso único: apaga as verificações do e-mail.
    await db.delete(emailVerifications).where(eq(emailVerifications.email, normalized));
    const token = newToken();
    await db.insert(customerSessions).values({ customerId: customer.id, tokenHash: sha256(token), expiresAt: now + SESSION_TTL_MS, createdAt: now });
    return json({ ok: true, token, customer: { id: customer.id, name: customer.name, email: customer.email, phone: customer.phone } });
  },
  // Login: e-mail + senha. Conta sem e-mail confirmado não entra (não
  // há como criar uma sem confirmar, mas a trava fica aqui também).
  async login(_req, body) {
    const { email, password } = z.object({ email: z.string().email().max(200), password: z.string().min(1).max(128) }).parse(body);
    const normalized = email.trim().toLowerCase();
    if (loginBlocked(normalized)) return bad("Muitas tentativas de login. Aguarde 15 minutos e tente de novo.", 429);
    const [customer] = await db.select().from(customers).where(eq(customers.email, normalized));
    if (!customer || !customer.emailVerifiedAt || !verifyPassword(password, customer.passwordHash)) {
      recordFailedLogin(normalized);
      return bad("E-mail ou senha incorretos.", 401);
    }
    clearFailedLogins(normalized);
    const now = Date.now();
    const token = newToken();
    await db.insert(customerSessions).values({ customerId: customer.id, tokenHash: sha256(token), expiresAt: now + SESSION_TTL_MS, createdAt: now });
    return json({ ok: true, token, customer: { id: customer.id, name: customer.name, email: customer.email, phone: customer.phone } });
  },
  // getMe: valida a sessão e devolve os dados públicos da conta.
  // O token vai no corpo (o cliente REST não manda Authorization).
  async getMe(_req, body) {
    const { token } = z.object({ token: z.string().min(1) }).parse(body);
    const [session] = await db.select().from(customerSessions).where(eq(customerSessions.tokenHash, sha256(token)));
    if (!session || session.expiresAt < Date.now()) return bad("Sessão expirada. Faça login de novo.", 401);
    const [customer] = await db.select().from(customers).where(eq(customers.id, session.customerId));
    if (!customer) return bad("Conta não encontrada.", 404);
    return json({ ok: true, customer: { id: customer.id, name: customer.name, email: customer.email, phone: customer.phone } });
  },
  // logout: apaga a sessão (revoga o token).
  async logout(_req, body) {
    const { token } = z.object({ token: z.string().min(1) }).parse(body);
    await db.delete(customerSessions).where(eq(customerSessions.tokenHash, sha256(token)));
    return json({ ok: true });
  },
  async getSettings() {
    const [s] = await db.select().from(storeSettings).where(eq(storeSettings.id, 1));
    return json({ instagramHandle: s?.instagramHandle ?? "@2kimports_reserva", shippingNote: s?.shippingNote ?? FREIGHT_NOTE, freeShippingThresholdCents: s?.freeShippingThresholdCents ?? null, freightRateCentsPerKm: s?.freightRateCentsPerKm ?? DEFAULT_FREIGHT_RATE_CENTS_PER_KM, standardRateCentsPerKm: s?.standardRateCentsPerKm ?? DEFAULT_STANDARD_RATE_CENTS_PER_KM, premiumRateCentsPerKm: s?.premiumRateCentsPerKm ?? DEFAULT_PREMIUM_RATE_CENTS_PER_KM, maintenanceMode: (s?.maintenanceMode ?? 0) === 1 });
  },
  // Modo manutenção: só o dono (ADMIN_TOKEN) liga/desliga. O frontend
  // lê a flag no getSettings e mostra a página de manutenção quando ON.
  async setMaintenance(req, body) {
    if (!isOwner(req)) return bad("Só o dono pode ligar ou desligar a manutenção.", 403);
    const { maintenanceMode } = z.object({ maintenanceMode: z.boolean() }).parse(body);
    // Garante a coluna no banco ao vivo (migração 0014), caso o boot
    // ainda não a tenha criado — idempotente, falha silenciosa se já existir.
    try { await db.run(sql`ALTER TABLE store_settings ADD COLUMN maintenance_mode INTEGER NOT NULL DEFAULT 0`); } catch {}
    await db.insert(storeSettings).values({ id: 1, maintenanceMode: maintenanceMode ? 1 : 0 }).onConflictDoUpdate({ target: storeSettings.id, set: { maintenanceMode: maintenanceMode ? 1 : 0 } });
    return json({ ok: true, maintenanceMode });
  },
  async updateSettings(req, body) {
    if (!isOwner(req)) return bad("Só o dono pode alterar as configurações.", 403);
    const input = z.object({ instagramHandle: z.string().max(60).optional(), shippingNote: z.string().max(300).optional(), freeShippingThresholdCents: z.number().int().min(0).max(100000000).nullable().optional(), freightRateCentsPerKm: z.number().int().min(0).max(10000).optional(), standardRateCentsPerKm: z.number().int().min(0).max(10000).optional(), premiumRateCentsPerKm: z.number().int().min(0).max(10000).optional(), maintenanceMode: z.boolean().optional() }).parse(body);
    const { maintenanceMode, ...rest } = input;
    await db.insert(storeSettings).values({ id: 1, ...rest, ...(maintenanceMode !== undefined ? { maintenanceMode: maintenanceMode ? 1 : 0 } : {}) }).onConflictDoUpdate({ target: storeSettings.id, set: { ...rest, ...(maintenanceMode !== undefined ? { maintenanceMode: maintenanceMode ? 1 : 0 } : {}) } });
    return json({ ok: true });
  },
  // Frete por CEP: público (o checkout consulta ao digitar o CEP).
  // Duas zonas pela UF do destino: RJ por km (Padrão R$ 1,30/km até
  // 15 dias / Premium R$ 1,70/km até 9 dias); fora do RJ, frete fixo
  // de R$ 30,00 nas duas opções — ver freight.ts.
  async calcFreight(_req, body) {
    const { cep, subtotalCents } = z.object({ cep: z.string(), subtotalCents: z.number().int().min(0).max(100000000).optional().default(0) }).parse(body);
    const [s] = await db.select().from(storeSettings).where(eq(storeSettings.id, 1));
    try {
      const quote = await calcFreight(cep, {
        standardRateCentsPerKm: s?.standardRateCentsPerKm ?? s?.freightRateCentsPerKm ?? DEFAULT_STANDARD_RATE_CENTS_PER_KM,
        premiumRateCentsPerKm: s?.premiumRateCentsPerKm ?? DEFAULT_PREMIUM_RATE_CENTS_PER_KM,
        subtotalCents,
        freeShippingThresholdCents: s?.freeShippingThresholdCents ?? null,
      });
      return json(quote);
    } catch (e: any) {
      return bad(e?.message || "Não foi possível calcular o frete para esse CEP.", 400);
    }
  },
  async getOrderStatus(_req, body) {
    const { code: c } = z.object({ code: z.string() }).parse(body);
    const [o] = await db.select().from(orders).where(eq(orders.code, c));
    if (!o) return bad("Pedido não encontrado.", 404);
    // Reconciliação: pedido pendente com mpPaymentId (ex.: Pix pago
    // enquanto o Render dormia e o polling não rodou) — consulta o
    // Mercado Pago uma vez e atualiza o status, em vez de deixar o
    // cliente preso em "aguardando" com o pagamento já aprovado.
    if (o.mpPaymentId && (o.paymentStatus === "pending" || o.paymentStatus === "in_process" || o.paymentStatus === "processando")) {
      try {
        const mp = await getPayment(o.mpPaymentId);
        if (mp.status === "approved") {
          await db.update(orders).set({ paymentStatus: "approved", status: "pago", paymentDetail: "accredited" }).where(eq(orders.id, o.id));
          const [fresh] = await db.select().from(orders).where(eq(orders.id, o.id));
          if (fresh && !fresh.emailNotifiedAt) await notifyApproved(fresh);
        } else if (mp.status === "rejected" || mp.status === "cancelled") {
          await db.update(orders).set({ paymentStatus: mp.status, status: "pagamento_recusado", paymentDetail: mp.status_detail || mp.status }).where(eq(orders.id, o.id));
          await returnStock(o.id);
        }
      } catch (e) { console.error("getOrderStatus: reconciliação com Mercado Pago falhou:", e); }
    }
    const [fresh] = await db.select().from(orders).where(eq(orders.id, o.id));
    const cur = fresh ?? o;
    // SEM PII: esta rota é pública (só o código do pedido). Nunca
    // devolve CPF, e-mail, telefone, endereço nem mpPaymentId.
    const items = await db.select().from(orderItems).where(eq(orderItems.orderId, cur.id));
    const pending = cur.paymentStatus === "pending" || cur.paymentStatus === "in_process" || cur.paymentStatus === "processando";
    return json({
      code: cur.code, status: cur.status, paymentStatus: cur.paymentStatus,
      totalCents: cur.totalCents,
      freightCents: cur.freightCents ?? 0, distanceKm: cur.distanceKm ?? 0,
      deliveryOption: cur.deliveryOption ?? "padrao",
      items: items.map((i) => ({ name: i.name, size: i.size, qty: i.qty, unitPriceCents: i.unitPriceCents })),
      paymentExpiresAt: cur.paymentExpiresAt,
      // QR Code / copia e cola só enquanto o Pix aguarda pagamento.
      pixQrBase64: pending ? cur.pixQrBase64 : null,
      pixCopyPaste: pending ? cur.pixCopyPaste : null,
    });
  },
  async createOrder(_req, body) {
    const input = createOrderSchema.parse(body);
    // Modo manutenção: nenhum pedido novo enquanto a loja estiver fechada
    // (o frontend já bloqueia o checkout; isto é a trava do servidor).
    const [mm] = await db.select().from(storeSettings).where(eq(storeSettings.id, 1));
    if ((mm?.maintenanceMode ?? 0) === 1) return bad("A loja está em manutenção no momento. Tente novamente em breve.", 503);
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
    // FRETE — calculado AQUI no servidor, a partir do CEP do pedido
    // (RJ por km, fora do RJ fixo R$ 30,00 — ver freight.ts). O valor que
    // o frontend mostra é só uma prévia: o total cobrado é produtos +
    // frete recalculado com a opção escolhida, nunca o valor enviado
    // pelo cliente. Se o frete não puder ser calculado, o pedido nem
    // é criado — melhor recusar aqui do que cobrar errado.
    const [settings] = await db.select().from(storeSettings).where(eq(storeSettings.id, 1));
    const deliveryOption: DeliveryOptionId = input.delivery?.option ?? "padrao";
    let quote;
    try {
      quote = await calcFreight(input.address.cep, {
        standardRateCentsPerKm: settings?.standardRateCentsPerKm ?? settings?.freightRateCentsPerKm ?? DEFAULT_STANDARD_RATE_CENTS_PER_KM,
        premiumRateCentsPerKm: settings?.premiumRateCentsPerKm ?? DEFAULT_PREMIUM_RATE_CENTS_PER_KM,
        subtotalCents: total,
        freeShippingThresholdCents: settings?.freeShippingThresholdCents ?? null,
      });
    } catch (e: any) {
      return bad(e?.message || "Não foi possível calcular o frete para esse CEP.", 400);
    }
    const chosen = quote.options.find((o) => o.id === deliveryOption) ?? quote.options[0];
    const freightCents = chosen.freightCents;
    total += freightCents;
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
        paymentStatus: "processando", totalCents: total, freightCents, distanceKm: quote.distanceKm, deliveryOption,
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
      // Log da forma da resposta do Mercado Pago (sem PII): é o que
      // permite diagnosticar no log do Render um Pix sem QR Code.
      console.log(`Pix MP: order=${orderCode} mpId=${mp.id} status=${mp.status} qr=${qr ? qr.length : 0} copy=${copyPaste ? copyPaste.length : 0}`);
      // A contagem de 5 min só começa quando QR + copia-e-cola aparecem:
      // reinicia o prazo aqui, na hora que o Mercado Pago devolve o QR.
      const qrExpiresAt = Date.now() + PAYMENT_TIMEOUT_MS;
      // Pix sem QR Code nem copia e cola: o cliente não tem como pagar —
      // não deixa a tela girando para sempre. Tenta uma releitura do
      // pagamento (o MP às vezes preenche o QR na leitura); se continuar
      // sem QR, recusa o pedido com detalhe claro e devolve o estoque.
      let finalQr = qr, finalCopy = copyPaste, finalStatus = mp.status;
      if (input.payment.method === "pix" && !qr && !copyPaste && (mp.status === "pending" || mp.status === "in_process")) {
        try {
          const reread = await getPayment(mp.id);
          finalQr = reread.point_of_interaction?.transaction_data?.qr_code_base64 || null;
          finalCopy = reread.point_of_interaction?.transaction_data?.qr_code || null;
          finalStatus = reread.status;
          console.log(`Pix MP releitura: order=${orderCode} status=${finalStatus} qr=${finalQr ? finalQr.length : 0} copy=${finalCopy ? finalCopy.length : 0}`);
        } catch (e) { console.error(`Pix MP releitura falhou (order=${orderCode}):`, e); }
        if (!finalQr && !finalCopy) {
          try { await cancelPayment(mp.id); } catch (e) { console.error(`Pix MP cancelamento após QR ausente falhou (order=${orderCode}):`, e); }
          const detail = "Mercado Pago não devolveu o QR Code do Pix.";
          await db.update(orders).set({ mpPaymentId: String(mp.id), paymentStatus: "rejected", status: "pagamento_recusado", paymentDetail: detail }).where(eq(orders.id, order.id));
          await returnStock(order.id);
          return json({ code: orderCode, paymentStatus: "rejected", pixQrBase64: null, pixCopyPaste: null, expiresAt: qrExpiresAt, friendlyError: "O Pix não foi aprovado. Tente de novo no Pix, ou pague com cartão." });
        }
      }
      // A contagem de 5 min só começa quando QR + copia-e-cola aparecem:
      // reinicia o prazo aqui, na hora que o Mercado Pago devolve o QR.
      await db.update(orders).set({ mpPaymentId: String(mp.id), paymentStatus: finalStatus, paymentDetail: mp.status_detail || null, pixQrBase64: finalQr, pixCopyPaste: finalCopy, paymentExpiresAt: qrExpiresAt }).where(eq(orders.id, order.id));
      if (finalStatus === "approved") {
        await db.update(orders).set({ status: "pago" }).where(eq(orders.id, order.id));
        const [fresh] = await db.select().from(orders).where(eq(orders.id, order.id));
        if (fresh) await notifyApproved(fresh);
      } else {
        void pollPayment(order.id, mp.id, qrExpiresAt);
      }
      return json({ code: orderCode, paymentStatus: finalStatus, pixQrBase64: finalQr, pixCopyPaste: finalCopy, expiresAt: qrExpiresAt, friendlyError: finalStatus === "rejected" ? friendlyError(mp.status_detail || "rejected", input.payment.method) : null });
    } catch (e: any) {
      const detail = e?.body ? `${e.body.message || ""} ${JSON.stringify(e.body.cause || [])}`.trim() : String(e?.message || e);
      await db.update(orders).set({ paymentStatus: "rejected", status: "pagamento_recusado", paymentDetail: detail.slice(0, 4000) }).where(eq(orders.id, order.id));
      await returnStock(order.id);
      console.error("Mercado Pago error:", detail);
      return json({ code: orderCode, paymentStatus: "rejected", friendlyError: friendlyError(detail, input.payment.method) }, 200);
    }
  },
  async recordPaymentResult(req, body) {
    // Superfície morta (o frontend não chama): só o dono, com token.
    if (!isOwner(req)) return bad("Só o dono da loja pode registrar resultado de pagamento.", 403);
    const { code: c, paymentStatus, mpPaymentId, paymentDetail, pixQrBase64, pixCopyPaste } = z.object({
      code: z.string(), paymentStatus: z.enum(["approved", "pending", "in_process", "rejected", "cancelled", "refunded"]),
      mpPaymentId: z.string().optional(), paymentDetail: z.string().max(4000).optional(),
      pixQrBase64: z.string().max(20000).optional(), pixCopyPaste: z.string().max(2000).optional(),
    }).parse(body);
    const [o] = await db.select().from(orders).where(eq(orders.code, c));
    if (!o) return bad("Pedido não encontrado.", 404);
    // Pedido já aprovado não regride para outro status por aqui.
    if (o.paymentStatus === "approved" && paymentStatus !== "approved") return json({ ok: true });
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
  async cancelOrder(req, body) {
    const { code: c } = z.object({ code: z.string(), email: z.string().optional() }).parse(body);
    const [o] = await db.select().from(orders).where(eq(orders.code, c));
    if (!o) return bad("Pedido não encontrado.", 404);
    if (!canCancelOrder(req, body, o)) return bad("Para cancelar, informe o e-mail usado no pedido (ou o token do dono).", 403);
    if (o.paymentStatus === "approved") return bad("Pedido já pago, não pode ser cancelado.", 400);
    try { if (o.mpPaymentId) await cancelPayment(o.mpPaymentId); } catch (e) { console.error("cancelOrder: cancelPayment falhou:", e); }
    const moved = await transitionOrder(o.id, "cancelado", "cancelled", "Cancelado pelo cliente.");
    if (moved) await returnStock(o.id);
    return json({ ok: true });
  },
  async expireOrder(req, body) {
    const { code: c } = z.object({ code: z.string(), email: z.string().optional() }).parse(body);
    const [o] = await db.select().from(orders).where(eq(orders.code, c));
    if (!o) return bad("Pedido não encontrado.", 404);
    if (!canCancelOrder(req, body, o)) return bad("Para expirar o pedido, informe o e-mail usado no pedido (ou o token do dono).", 403);
    if (o.paymentStatus === "approved") return json({ ok: true });
    try { if (o.mpPaymentId) await cancelPayment(o.mpPaymentId); } catch (e) { console.error("expireOrder: cancelPayment falhou:", e); }
    const moved = await transitionOrder(o.id, "cancelado_expirado", "cancelled", "Pagamento não confirmado em 5 minutos: pedido cancelado e produto devolvido ao estoque.");
    if (moved) await returnStock(o.id);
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
  async markEmailNotified(req, body) {
    if (!isOwner(req)) return bad("Só o dono da loja pode marcar e-mail como enviado.", 403);
    const { code: c, sent, detail } = z.object({ code: z.string(), sent: z.boolean(), detail: z.string().optional() }).parse(body);
    const [o] = await db.select().from(orders).where(eq(orders.code, c));
    if (!o) return bad("Pedido não encontrado.", 404);
    // Só carimba quando o envio realmente aconteceu (sent===true).
    if (sent) await db.update(orders).set({ emailNotifiedAt: Date.now(), emailNoticeDetail: detail || null }).where(eq(orders.id, o.id));
    return json({ ok: true });
  },
  async markWhatsappNotified(req, body) {
    // Legado: a confirmação agora vai por e-mail; não dispara WhatsApp.
    if (!isOwner(req)) return bad("Só o dono da loja pode marcar WhatsApp como enviado.", 403);
    const { code: c, sent, detail } = z.object({ code: z.string(), sent: z.boolean(), detail: z.string().optional() }).parse(body);
    const [o] = await db.select().from(orders).where(eq(orders.code, c));
    if (!o) return bad("Pedido não encontrado.", 404);
    if (sent) await db.update(orders).set({ whatsappNotifiedAt: Date.now(), whatsappNoticeDetail: detail || null }).where(eq(orders.id, o.id));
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
// Tabelas principais (migração 0011 / garantia de boot): CREATE TABLE IF
// NOT EXISTS só cria quando falta — nunca apaga nem altera dados. Se o
// banco estiver vazio (fresh DB), o boot cria o essencial e o seed
// posterior completa o catálogo; se já existir, nada muda.
try {
  await db.run(sql`CREATE TABLE IF NOT EXISTS products (id INTEGER PRIMARY KEY AUTOINCREMENT, slug TEXT NOT NULL UNIQUE, name TEXT NOT NULL, category TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', price_cents INTEGER NOT NULL DEFAULT 0, stock INTEGER NOT NULL DEFAULT 0, image_key TEXT NOT NULL DEFAULT '', sort INTEGER NOT NULL DEFAULT 0)`);
  await db.run(sql`CREATE TABLE IF NOT EXISTS orders (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT NOT NULL UNIQUE, status TEXT NOT NULL DEFAULT 'aguardando_pagamento', payment_method TEXT, payment_status TEXT NOT NULL DEFAULT 'processando', payment_detail TEXT, mp_payment_id TEXT, pix_qr_base64 TEXT, pix_copy_paste TEXT, total_cents INTEGER NOT NULL, freight_cents INTEGER NOT NULL DEFAULT 0, distance_km REAL NOT NULL DEFAULT 0, delivery_option TEXT NOT NULL DEFAULT 'padrao', customer_name TEXT NOT NULL, customer_email TEXT NOT NULL, customer_phone TEXT NOT NULL, customer_cpf TEXT NOT NULL, cep TEXT NOT NULL, street TEXT NOT NULL, number TEXT NOT NULL, complement TEXT, district TEXT NOT NULL, city TEXT NOT NULL, state TEXT NOT NULL, created_at INTEGER NOT NULL, payment_expires_at INTEGER, whatsapp_notified_at INTEGER, whatsapp_notice_detail TEXT, email_notified_at INTEGER, email_notice_detail TEXT, stock_returned_at INTEGER)`);
  // Coluna da devolução idempotente (migração 0011): ADD COLUMN falha se
  // já existir, por isso o try/catch — é esperado no segundo boot.
  try { await db.run(sql`ALTER TABLE orders ADD COLUMN stock_returned_at INTEGER`); } catch {}
  // Frete (migrações 0012/0013): colunas novas no banco ao vivo, sem migração manual.
  try { await db.run(sql`ALTER TABLE orders ADD COLUMN freight_cents INTEGER NOT NULL DEFAULT 0`); } catch {}
  try { await db.run(sql`ALTER TABLE orders ADD COLUMN distance_km REAL NOT NULL DEFAULT 0`); } catch {}
  try { await db.run(sql`ALTER TABLE orders ADD COLUMN delivery_option TEXT NOT NULL DEFAULT 'padrao'`); } catch {}
  await db.run(sql`CREATE TABLE IF NOT EXISTS order_items (id INTEGER PRIMARY KEY AUTOINCREMENT, order_id INTEGER NOT NULL, product_id INTEGER NOT NULL, name TEXT NOT NULL, size TEXT NOT NULL, qty INTEGER NOT NULL, unit_price_cents INTEGER NOT NULL)`);
  // Coluna da devolução idempotente (migração 0011): ADD COLUMN falha se
  // já existir, por isso o try/catch — é esperado no segundo boot.
  try { await db.run(sql`ALTER TABLE orders ADD COLUMN stock_returned_at INTEGER`); } catch {}
} catch (e) {
  console.error("Falha ao garantir tabelas principais:", e);
}

try {
  await db.run(sql`CREATE TABLE IF NOT EXISTS store_settings (id INTEGER PRIMARY KEY, instagram_handle TEXT NOT NULL DEFAULT '@2kimports_reserva', shipping_note TEXT NOT NULL DEFAULT 'Frete calculado no checkout pelo seu CEP. Enviado do RJ: no Rio de Janeiro, Entrega Padrão R$ 1,30/km (até 15 dias) ou Entrega Premium R$ 1,70/km (até 9 dias). Fora do RJ, frete fixo de R$ 30,00 nas duas opções.', free_shipping_threshold_cents INTEGER, freight_rate_cents_per_km INTEGER NOT NULL DEFAULT 130, standard_rate_cents_per_km INTEGER NOT NULL DEFAULT 130, premium_rate_cents_per_km INTEGER NOT NULL DEFAULT 170, origin_cep TEXT NOT NULL DEFAULT '20770-240', maintenance_mode INTEGER NOT NULL DEFAULT 0)`);
  // ALTERs ANTES do insert: o drizzle insere TODAS as colunas do schema
  // — se a tabela antiga não tiver as colunas novas, o insert falha e
  // o catch externo pula os ALTERs para sempre (foi o que quebrou o
  // frete no ar: o select de getSettings/calcFreight não achava as
  // colunas novas). Primeiro cria as colunas, depois insere a linha.
  try { await db.run(sql`ALTER TABLE store_settings ADD COLUMN freight_rate_cents_per_km INTEGER NOT NULL DEFAULT 130`); } catch {}
  try { await db.run(sql`ALTER TABLE store_settings ADD COLUMN standard_rate_cents_per_km INTEGER NOT NULL DEFAULT 130`); } catch {}
  try { await db.run(sql`ALTER TABLE store_settings ADD COLUMN premium_rate_cents_per_km INTEGER NOT NULL DEFAULT 170`); } catch {}
  try { await db.run(sql`ALTER TABLE store_settings ADD COLUMN origin_cep TEXT NOT NULL DEFAULT '20770-240'`); } catch {}
  // Modo manutenção (migração 0014): coluna nova no banco ao vivo, sem
  // migração manual. Padrão 0 (desligado) — a loja abre normalmente.
  try { await db.run(sql`ALTER TABLE store_settings ADD COLUMN maintenance_mode INTEGER NOT NULL DEFAULT 0`); } catch {}
  await db.insert(storeSettings).values({ id: 1 }).onConflictDoNothing();
  // Aviso de frete: atualiza os textos antigos para o novo (duas zonas:
  // RJ por km, fora do RJ fixo R$ 30,00; enviado do RJ, sem endereço).
  await db.run(sql`UPDATE store_settings SET shipping_note = ${FREIGHT_NOTE} WHERE id = 1 AND shipping_note IN ('Frete calculado no checkout por CEP.', 'Entrega para todo o Brasil — o valor do frete é combinado após o pedido, sem cobrança no checkout.', 'Frete calculado no checkout por CEP: R$ 1,30 por km a partir de Cascadura, Rio de Janeiro.')`);
  // Corrige o CEP de origem salvo no banco (27700-240, Vassouras) para o
  // certo (20770-240, Todos os Santos, RJ) — migração 0013, idempotente.
  await db.run(sql`UPDATE store_settings SET origin_cep = '20770-240' WHERE id = 1 AND origin_cep = '27700-240'`);
  await db.run(sql`UPDATE store_settings SET shipping_note = ${FREIGHT_NOTE} WHERE id = 1 AND (shipping_note LIKE '%20770-240%' OR shipping_note LIKE '%27700-240%' OR shipping_note LIKE '%Cascadura%')`);
} catch (e) {
  console.error("Falha ao garantir store_settings:", e);
}

// Restaura o preço dos conjuntos (exceto o produto de teste id 1 /
// conjunto-azul-preto, R$ 1,00): o sync de preço único arrastou todos
// para R$ 1,00. Preço definido pelo dono: R$ 264,90 (26490 centavos).
// Idempotente e por slug — só toca quem está fora do preço certo.
try {
  await db.run(sql`UPDATE products SET price_cents = 26490 WHERE slug IN ('conjunto-cinza-preto', 'conjunto-rosa', 'conjunto-branco-azul', 'conjunto-preto-branco') AND price_cents <> 26490`);
} catch (e) {
  console.error("Falha ao restaurar preço dos conjuntos:", e);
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

// Contas de clientes (migração 0016): criadas na subida se não
// existirem, para os endpoints de cadastro/login funcionarem no banco
// ao vivo sem migração manual. Senhas só como hash; códigos só como
// SHA-256; sessões só como SHA-256 do token.
try {
  await db.run(sql`CREATE TABLE IF NOT EXISTS customers (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE, phone TEXT NOT NULL, password_hash TEXT NOT NULL, email_verified_at INTEGER, created_at INTEGER NOT NULL)`);
  await db.run(sql`CREATE TABLE IF NOT EXISTS email_verifications (id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT NOT NULL, code_hash TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, expires_at INTEGER NOT NULL, verified_at INTEGER, token_hash TEXT, created_at INTEGER NOT NULL)`);
  await db.run(sql`CREATE TABLE IF NOT EXISTS customer_sessions (id INTEGER PRIMARY KEY AUTOINCREMENT, customer_id INTEGER NOT NULL, token_hash TEXT NOT NULL UNIQUE, expires_at INTEGER NOT NULL, created_at INTEGER NOT NULL)`);
  await db.run(sql`CREATE INDEX IF NOT EXISTS email_verifications_email_idx ON email_verifications (email)`);
} catch (e) {
  console.error("Falha ao garantir tabelas de contas de clientes:", e);
}

// Tabela do "Avise-me quando voltar" (migração 0008): criada na subida
// se não existir, para o endpoint público notifyRestock funcionar.
try {
  await db.run(sql`CREATE TABLE IF NOT EXISTS restock_alerts (id INTEGER PRIMARY KEY AUTOINCREMENT, product_slug TEXT NOT NULL, email TEXT NOT NULL, phone TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL)`);
  // Índice único DEPOIS da tabela existir (antes ficava no bloco de
  // boot das tabelas principais, antes da tabela ser criada, e falhava
  // em banco novo — o dedupe do "Avise-me" nunca era aplicado).
  await db.run(sql`CREATE UNIQUE INDEX IF NOT EXISTS restock_alerts_slug_email ON restock_alerts (product_slug, email)`);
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
