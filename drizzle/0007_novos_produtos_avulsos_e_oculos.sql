-- Novos produtos avulsos + Óculos / Lupas (dez/2026).
-- Idempotente: INSERT OR IGNORE, pela unicidade do slug.
-- Preços PLACEHOLDER, definidos pelo dono depois no painel:
--   Blusa avulsa R$ 129,90 (mesmo preço das blusas já à venda);
--   Short avulso R$ 129,90 (placeholder);
--   Óculos R$ 99,90 (placeholder).
-- Estoque 0 em todos: o dono libera cada peça no painel quando quiser.
INSERT OR IGNORE INTO `products` (`slug`, `name`, `category`, `description`, `price_cents`, `stock`, `image_key`, `sort`) VALUES
('blusa-avulsa', 'Blusa Syna World Avulsa', 'Blusas', 'Blusa Syna World avulsa, vendida separada do conjunto.', 12990, 0, 'blusa', 12),
('short-avulso', 'Short Syna World Avulso', 'Shorts', 'Short Syna World avulso, vendido separado do conjunto.', 12990, 0, 'conjunto', 13),
('oculos-prata', 'Óculos Syna World Prata', 'Óculos', 'Óculos Syna World com lentes prateadas e armação dourada. Tamanho único.', 9990, 0, 'oculos-prata', 14),
('oculos-dourado', 'Óculos Syna World Dourado', 'Óculos', 'Óculos Syna World com lentes douradas e armação dourada. Tamanho único.', 9990, 0, 'oculos-dourado', 15),
('oculos-preto', 'Óculos Syna World Preto', 'Óculos', 'Óculos Syna World com lentes pretas e armação dourada. Tamanho único.', 9990, 0, 'oculos-preto', 16);
