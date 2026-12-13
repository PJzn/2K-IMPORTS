-- Contas de clientes (pedido do dono, 2026-12-13): cadastro com nome,
-- e-mail, telefone e senha, com confirmação do e-mail por código de 6
-- dígitos enviado pelo Resend antes de a conta ser criada.
-- - customers: senha só como hash scrypt (nunca em texto claro).
-- - email_verifications: o código só como SHA-256, expira em 10 min,
--   no máximo 5 tentativas; depois de confirmado, gera um token de
--   verificação (uso único, 15 min) que autoriza o cadastro.
-- - customer_sessions: token de sessão só como SHA-256, válido 30 dias.
-- As tabelas também são criadas na subida do servidor (index.ts), então
-- esta migração é registro/documentação — rodar db:migrate é opcional.
CREATE TABLE IF NOT EXISTS customers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  phone TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  email_verified_at INTEGER,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS email_verifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL,
  code_hash TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  expires_at INTEGER NOT NULL,
  verified_at INTEGER,
  token_hash TEXT,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS customer_sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  customer_id INTEGER NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS email_verifications_email_idx ON email_verifications (email);
