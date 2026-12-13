-- Modo manutenção da 2K Imports: quando ligado, a vitrine mostra a
-- página "Site em manutenção" e o checkout fica bloqueado; o painel do
-- dono continua acessível para desligar. Padrão DESLIGADO (0).
-- Idempotente: ADD COLUMN falha se a coluna já existir (banco criado
-- pela garantia de boot), então o migrate registra e segue.
ALTER TABLE store_settings ADD COLUMN maintenance_mode INTEGER NOT NULL DEFAULT 0;
