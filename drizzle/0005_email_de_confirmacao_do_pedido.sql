-- Registro do e-mail de confirmação de pagamento aprovado.
ALTER TABLE `orders` ADD COLUMN `email_notified_at` integer;
ALTER TABLE `orders` ADD COLUMN `email_notice_detail` text;
