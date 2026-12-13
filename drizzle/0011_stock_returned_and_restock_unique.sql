-- Migração 0011: devolução de estoque idempotente + dedupe do Avise-me.
-- Idempotente na prática: a garantia de subida do servidor aplica a
-- mesma mudança com try/catch, e o migrate.ts registra e segue se a
-- coluna já existir ("duplicate column" = já aplicado, sem problema).
-- Coluna que carimba a (única) devolução de estoque de cada pedido:
ALTER TABLE orders ADD COLUMN stock_returned_at INTEGER;
-- Um e-mail só pede aviso uma vez por peça (dedupe do Avise-me):
CREATE UNIQUE INDEX IF NOT EXISTS restock_alerts_slug_email ON restock_alerts (product_slug, email);
-- Restaura o preço dos conjuntos definidos pelo dono (R$ 264,90), que o
-- sync de preço único arrastou para R$ 1,00. O produto de teste
-- conjunto-azul-preto (id 1, R$ 1,00) NÃO entra aqui:
UPDATE products SET price_cents = 26490 WHERE slug IN ('conjunto-cinza-preto', 'conjunto-rosa', 'conjunto-branco-azul', 'conjunto-preto-branco') AND price_cents <> 26490;
