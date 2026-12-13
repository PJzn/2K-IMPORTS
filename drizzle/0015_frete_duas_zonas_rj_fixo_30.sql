-- Frete em duas zonas (pedido do dono, 2026-12-13): destino no RJ continua
-- por km (Padrão R$ 1,30/km até 15 dias / Premium R$ 1,70/km até 9 dias);
-- destino fora do RJ passa a frete fixo de R$ 30,00 nas duas opções.
-- A zona é decidida pela UF do CEP de destino, no servidor (freight.ts).
-- Privacidade: o aviso de frete não mostra mais o CEP, a rua nem o número
-- da casa do dono — só "Enviado do RJ". A origem continua só no servidor.
-- Idempotente: só toca a linha que ainda tem um aviso antigo.
UPDATE store_settings SET shipping_note = 'Frete calculado no checkout pelo seu CEP. Enviado do RJ: no Rio de Janeiro, Entrega Padrão R$ 1,30/km (até 15 dias) ou Entrega Premium R$ 1,70/km (até 9 dias). Fora do RJ, frete fixo de R$ 30,00 nas duas opções.' WHERE id = 1 AND (shipping_note LIKE '%20770-240%' OR shipping_note LIKE '%27700-240%' OR shipping_note LIKE '%Cascadura%' OR shipping_note LIKE '%a partir do CEP%');
