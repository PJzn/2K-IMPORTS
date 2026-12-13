-- Migração 0012: frete R$ 1,30/km a partir de Cascadura, RJ.
-- Migração 0013 (neste mesmo arquivo, aplicada junto): duas opções de
-- entrega a partir do CEP 27700-240, nº 281 — Padrão R$ 1,30/km (até 15
-- dias) e Premium R$ 1,70/km (até 9 dias).
-- Idempotente na prática: a garantia de subida do servidor aplica as
-- mesmas mudanças com try/catch, e o migrate.ts registra e segue se a
-- coluna já existir ("duplicate column" = já aplicado, sem problema).
-- Frete cobrado no pedido (recalculado no servidor em createOrder):
ALTER TABLE orders ADD COLUMN freight_cents INTEGER NOT NULL DEFAULT 0;
ALTER TABLE orders ADD COLUMN distance_km REAL NOT NULL DEFAULT 0;
ALTER TABLE orders ADD COLUMN delivery_option TEXT NOT NULL DEFAULT 'padrao';
-- Taxas de frete editáveis no painel (centavos por km):
ALTER TABLE store_settings ADD COLUMN freight_rate_cents_per_km INTEGER NOT NULL DEFAULT 130;
ALTER TABLE store_settings ADD COLUMN standard_rate_cents_per_km INTEGER NOT NULL DEFAULT 130;
ALTER TABLE store_settings ADD COLUMN premium_rate_cents_per_km INTEGER NOT NULL DEFAULT 170;
ALTER TABLE store_settings ADD COLUMN origin_cep TEXT NOT NULL DEFAULT '27700-240';
-- Aviso de frete atualizado: duas opções de entrega a partir do CEP 27700-240, nº 281.
UPDATE store_settings SET shipping_note = 'Frete calculado no checkout por CEP: Entrega Padrão R$ 1,30/km (até 15 dias) ou Entrega Premium R$ 1,70/km (até 9 dias), a partir do CEP 27700-240, nº 281.' WHERE id = 1 AND shipping_note IN ('Frete calculado no checkout por CEP.', 'Entrega para todo o Brasil — o valor do frete é combinado após o pedido, sem cobrança no checkout.', 'Frete calculado no checkout por CEP: R$ 1,30 por km a partir de Cascadura, Rio de Janeiro.');
