-- Baseline das tabelas da loja (adaptado da migração original 0002).
-- ATENÇÃO: a migração original criava e depois apagava tabelas
-- entries/entry_details; aqui só ficam as tabelas da loja.
CREATE TABLE IF NOT EXISTS `products` (
  `id` integer PRIMARY KEY AUTOINCREMENT,
  `slug` text NOT NULL UNIQUE,
  `name` text NOT NULL,
  `category` text NOT NULL,
  `description` text NOT NULL DEFAULT '',
  `price_cents` integer NOT NULL DEFAULT 0,
  `stock` integer NOT NULL DEFAULT 0,
  `image_key` text NOT NULL DEFAULT '',
  `sort` integer NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS `orders` (
  `id` integer PRIMARY KEY AUTOINCREMENT,
  `code` text NOT NULL UNIQUE,
  `status` text NOT NULL DEFAULT 'aguardando_pagamento',
  `payment_method` text,
  `payment_status` text NOT NULL DEFAULT 'processando',
  `payment_detail` text,
  `mp_payment_id` text,
  `pix_qr_base64` text,
  `pix_copy_paste` text,
  `total_cents` integer NOT NULL,
  `customer_name` text NOT NULL,
  `customer_email` text NOT NULL,
  `customer_phone` text NOT NULL,
  `customer_cpf` text NOT NULL,
  `cep` text NOT NULL,
  `street` text NOT NULL,
  `number` text NOT NULL,
  `complement` text,
  `district` text NOT NULL,
  `city` text NOT NULL,
  `state` text NOT NULL,
  `created_at` integer NOT NULL
);
-- As colunas payment_expires_at / whatsapp_* são adicionadas pela 0004
-- e email_* pela 0005 (não as crie aqui).
CREATE TABLE IF NOT EXISTS `order_items` (
  `id` integer PRIMARY KEY AUTOINCREMENT,
  `order_id` integer NOT NULL,
  `product_id` integer NOT NULL,
  `name` text NOT NULL,
  `size` text NOT NULL,
  `qty` integer NOT NULL,
  `unit_price_cents` integer NOT NULL
);
