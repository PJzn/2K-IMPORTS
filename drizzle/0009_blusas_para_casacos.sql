-- Mover todas as Blusas para Casacos (dez/2026, pedido do dono).
-- Idempotente: o UPDATE só afeta linhas que ainda estão em 'Blusas'.
-- Nomes, preços, estoques e imagens não mudam — só a categoria.
UPDATE `products` SET `category` = 'Casacos' WHERE `category` = 'Blusas';
