-- Corrige a marca de "Sina World" para "Syna World" nos produtos.
UPDATE `products` SET `name` = REPLACE(`name`, 'Sina World', 'Syna World') WHERE `name` LIKE '%Sina World%';
UPDATE `products` SET `description` = REPLACE(`description`, 'Sina World', 'Syna World') WHERE `description` LIKE '%Sina World%';
