-- Corrige o CEP de origem do frete: 27700-240 (Vassouras, RJ, usado por
-- erro de digitação no primeiro CEP informado) -> 20770-240 (Rua José
-- Bonifácio, Todos os Santos, Rio de Janeiro, RJ, corrigido pelo Lima
-- em 2026-12-13). Idempotente: só toca a linha que ainda tem o CEP antigo.
UPDATE store_settings SET origin_cep = '20770-240' WHERE id = 1 AND origin_cep = '27700-240';
UPDATE store_settings SET shipping_note = 'Frete calculado no checkout por CEP: Entrega Padrão R$ 1,30/km (até 15 dias) ou Entrega Premium R$ 1,70/km (até 9 dias), a partir do CEP 20770-240, nº 281.' WHERE id = 1 AND shipping_note LIKE '%27700-240%';
