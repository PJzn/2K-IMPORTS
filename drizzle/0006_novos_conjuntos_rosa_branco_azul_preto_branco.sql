-- Novos conjuntos Rosa, Branco/Azul e Preto/Branco (fotos já enviadas
-- pelo dono). Preço inicial: R$ 264,90 — o preço real já definido para
-- o conjunto cinza/preto (produto 2), preço único da categoria
-- Conjuntos. Estoque 0: o dono libera cada cor no painel quando quiser.
-- Idempotente: INSERT OR IGNORE, pela unicidade do slug.
INSERT OR IGNORE INTO `products` (`slug`, `name`, `category`, `description`, `price_cents`, `stock`, `image_key`, `sort`) VALUES
('conjunto-rosa', 'Conjunto Syna World Rosa', 'Conjuntos', 'Conjunto Syna World rosa e branco, camiseta + bermuda com logo grafite.', 26490, 0, 'conjunto-rosa', 9),
('conjunto-branco-azul', 'Conjunto Syna World Branco/Azul', 'Conjuntos', 'Conjunto Syna World branco e azul, camiseta + bermuda com logo grafite.', 26490, 0, 'conjunto-branco-azul', 10),
('conjunto-preto-branco', 'Conjunto Syna World Preto/Branco', 'Conjuntos', 'Conjunto Syna World preto e branco, camiseta + bermuda com logo grafite.', 26490, 0, 'conjunto-preto-branco', 11);
