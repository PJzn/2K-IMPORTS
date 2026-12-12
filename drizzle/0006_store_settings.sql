-- Migração 0006: configurações da loja (Instagram, aviso de frete, frete grátis).
-- Idempotente: CREATE TABLE IF NOT EXISTS + 1 linha padrão (id 1).
-- O servidor também garante essa tabela na subida (index.ts), então esta
-- migração é registro/documentação; não reaplicar sobre dados existentes
-- sem conferir.
CREATE TABLE IF NOT EXISTS store_settings (
  id INTEGER PRIMARY KEY,
  instagram_handle TEXT NOT NULL DEFAULT '@2kimports_reserva',
  shipping_note TEXT NOT NULL DEFAULT 'Frete calculado no checkout por CEP.',
  free_shipping_threshold_cents INTEGER
);
INSERT OR IGNORE INTO store_settings (id) VALUES (1);
