// Esquema Drizzle (SQLite/libSQL) da 2K Imports.
// Reaproveitado do artefato original (migrações drizzle/0002-0005).
// Tabelas: products (8), orders (8) e order_items (8) no artefato.
import { integer, real, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const products = sqliteTable("products", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  category: text("category").notNull(),
  description: text("description").notNull().default(""),
  priceCents: integer("price_cents").notNull().default(0),
  stock: integer("stock").notNull().default(0),
  imageKey: text("image_key").notNull().default(""),
  sort: integer("sort").notNull().default(0),
});

export const storeSettings = sqliteTable("store_settings", {
  id: integer("id").primaryKey(),
  instagramHandle: text("instagram_handle").notNull().default("@2kimports_reserva"),
  shippingNote: text("shipping_note").notNull().default("Frete calculado no checkout pelo seu CEP. Enviado do RJ: no Rio de Janeiro, Entrega Padrão R$ 1,30/km (até 15 dias) ou Entrega Premium R$ 1,70/km (até 9 dias). Fora do RJ, frete fixo de R$ 30,00 nas duas opções."),
  freeShippingThresholdCents: integer("free_shipping_threshold_cents"),
  // Frete: no RJ, R$ 1,30/km (Padrão) e R$ 1,70/km (Premium); fora do RJ,
  // frete fixo de R$ 30,00. Taxas editáveis no painel do dono. A origem
  // fica só no servidor (freight.ts) e nunca é exibida na loja.
  freightRateCentsPerKm: integer("freight_rate_cents_per_km").notNull().default(130),
  standardRateCentsPerKm: integer("standard_rate_cents_per_km").notNull().default(130),
  premiumRateCentsPerKm: integer("premium_rate_cents_per_km").notNull().default(170),
  originCep: text("origin_cep").notNull().default("20770-240"),
  // Modo manutenção: 1 = vitrine fechada (página "Site em manutenção",
  // checkout bloqueado), 0 = loja aberta. Padrão DESLIGADO.
  maintenanceMode: integer("maintenance_mode").notNull().default(0),
});

export const orders = sqliteTable("orders", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  code: text("code").notNull().unique(),
  status: text("status").notNull().default("aguardando_pagamento"),
  paymentMethod: text("payment_method"),
  paymentStatus: text("payment_status").notNull().default("processando"),
  paymentDetail: text("payment_detail"),
  mpPaymentId: text("mp_payment_id"),
  pixQrBase64: text("pix_qr_base64"),
  pixCopyPaste: text("pix_copy_paste"),
  totalCents: integer("total_cents").notNull(),
  // Frete cobrado no pedido (no RJ por km, fora do RJ fixo R$ 30,00):
  // calculado no servidor em createOrder a partir do CEP — o valor do
  // frontend nunca é confiado.
  // totalCents = produtos + freightCents.
  freightCents: integer("freight_cents").notNull().default(0),
  distanceKm: real("distance_km").notNull().default(0),
  deliveryOption: text("delivery_option").notNull().default("padrao"),
  customerName: text("customer_name").notNull(),
  customerEmail: text("customer_email").notNull(),
  customerPhone: text("customer_phone").notNull(),
  customerCpf: text("customer_cpf").notNull(),
  cep: text("cep").notNull(),
  street: text("street").notNull(),
  number: text("number").notNull(),
  complement: text("complement"),
  district: text("district").notNull(),
  city: text("city").notNull(),
  state: text("state").notNull(),
  createdAt: integer("created_at").notNull(),
  paymentExpiresAt: integer("payment_expires_at"),
  whatsappNotifiedAt: integer("whatsapp_notified_at"),
  whatsappNoticeDetail: text("whatsapp_notice_detail"),
  emailNotifiedAt: integer("email_notified_at"),
  emailNoticeDetail: text("email_notice_detail"),
  stockReturnedAt: integer("stock_returned_at"),
});

export const orderItems = sqliteTable("order_items", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  orderId: integer("order_id").notNull(),
  productId: integer("product_id").notNull(),
  name: text("name").notNull(),
  size: text("size").notNull(),
  qty: integer("qty").notNull(),
  unitPriceCents: integer("unit_price_cents").notNull(),
});

// Contas de clientes da loja (cadastro com confirmação por e-mail).
// - customers: senha só como hash scrypt (auth.ts), nunca em texto claro.
// - email_verifications: o código de 6 dígitos só como SHA-256, com
//   expiração (10 min) e limite de tentativas; depois de confirmado,
//   gera um token de verificação (uso único, 15 min) que autoriza o
//   cadastro — sem código confirmado, não há conta.
// - customer_sessions: token de sessão só como SHA-256, válido 30 dias.
export const customers = sqliteTable("customers", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  phone: text("phone").notNull(),
  passwordHash: text("password_hash").notNull(),
  emailVerifiedAt: integer("email_verified_at"),
  createdAt: integer("created_at").notNull(),
});

export const emailVerifications = sqliteTable("email_verifications", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  email: text("email").notNull(),
  codeHash: text("code_hash").notNull(),
  attempts: integer("attempts").notNull().default(0),
  expiresAt: integer("expires_at").notNull(),
  verifiedAt: integer("verified_at"),
  tokenHash: text("token_hash"),
  createdAt: integer("created_at").notNull(),
});

export const customerSessions = sqliteTable("customer_sessions", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  customerId: integer("customer_id").notNull(),
  tokenHash: text("token_hash").notNull().unique(),
  expiresAt: integer("expires_at").notNull(),
  createdAt: integer("created_at").notNull(),
});

// "Avise-me quando voltar": cliente deixa e-mail (obrigatório) e
// WhatsApp (opcional) numa peça esgotada; o dono vê a lista no painel.
export const restockAlerts = sqliteTable("restock_alerts", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  productSlug: text("product_slug").notNull(),
  email: text("email").notNull(),
  phone: text("phone").notNull().default(""),
  createdAt: integer("created_at").notNull(),
});
