-- 4 novos casacos (dez/2026, fotos enviadas pelo dono).
-- Idempotente: INSERT OR IGNORE, pela unicidade do slug.
-- Preço R$ 274,90 (mesmo preço dos casacos já à venda — placeholder,
-- o dono define o preço real no painel). Estoque 0 em todos: o dono
-- libera cada peça no painel quando quiser.
-- Fundo das fotos: cinza/rosa, puffer e azul foram compostos sobre o
-- gradiente escuro da loja (#0d1220 -> preto), igual aos casacos que
-- já estavam no site; o branco foi mantido com a foto original, pois
-- o moletom branco é indistinguível do fundo branco e recortar o
-- fundo apagaria a peça.
INSERT OR IGNORE INTO `products` (`slug`, `name`, `category`, `description`, `price_cents`, `stock`, `image_key`, `sort`) VALUES
('casaco-cinza-rosa', 'Casaco Syna World Cinza/Rosa', 'Casacos', 'Moletom com capuz cinza, logo Syna World rosa no capuz e cordão rosa.', 27490, 0, 'casaco-cinza-rosa', 17),
('casaco-branco', 'Casaco Syna World Branco', 'Casacos', 'Moletom com capuz branco, logo Syna World preto no peito.', 27490, 0, 'casaco-branco', 18),
('casaco-puffer-preto', 'Casaco Puffer Syna World Preto/Menta', 'Casacos', 'Jaqueta puffer preta com mangas menta e logo Syna World menta no capuz.', 27490, 0, 'casaco-puffer-preto', 19),
('casaco-azul', 'Casaco Syna World Azul', 'Casacos', 'Moletom com capuz azul royal, logo Syna World branco no peito.', 27490, 0, 'casaco-azul', 20);
