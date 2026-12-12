-- Tabela do "Avise-me quando voltar": cliente deixa e-mail (obrigatório)
-- e WhatsApp (opcional) numa peça esgotada; o dono vê a lista no painel.
-- Idempotente: CREATE TABLE IF NOT EXISTS.
CREATE TABLE IF NOT EXISTS restock_alerts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  product_slug TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);
