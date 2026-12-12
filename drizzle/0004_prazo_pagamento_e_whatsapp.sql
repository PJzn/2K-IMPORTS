-- Prazo de pagamento e aviso de WhatsApp (legado) no pedido.
ALTER TABLE `orders` ADD COLUMN `payment_expires_at` integer;
ALTER TABLE `orders` ADD COLUMN `whatsapp_notified_at` integer;
ALTER TABLE `orders` ADD COLUMN `whatsapp_notice_detail` text;
