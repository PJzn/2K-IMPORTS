// Autenticação de clientes da 2K Imports (contas da loja).
//
// Fluxo pedido pelo dono (2026-12-13): cadastro com nome, e-mail,
// telefone e senha; o e-mail é confirmado com um código de 6 dígitos
// enviado por e-mail; só depois de confirmar o código a conta é criada
// e ativada; depois, login com e-mail + senha.
//
// Segurança:
// - Senha: scrypt (Node crypto), nunca em texto claro no banco nem em
//   logs. O hash guarda sal + parâmetros junto do valor.
// - Código de 6 dígitos: guardado só como SHA-256, expira em 10 min,
//   no máximo 5 tentativas por código e no máximo 5 códigos por e-mail
//   por hora (anti-spam / anti-força-bruta).
// - Código confirmado gera um token de verificação (15 min, uso único)
//   que autoriza o cadastro — sem ele, register é recusado.
// - Sessão: token aleatório de 32 bytes, guardado só como SHA-256,
//   válido por 30 dias, revogável (logout apaga a linha).
// - Login: no máximo 5 tentativas erradas por e-mail a cada 15 min
//   (limite em memória, por instância do servidor).
import { randomBytes, randomInt, scryptSync, timingSafeEqual, createHash } from "node:crypto";

export const CODE_TTL_MS = 10 * 60 * 1000; // código válido por 10 min
export const CODE_MAX_ATTEMPTS = 5;
export const CODE_MAX_PER_HOUR = 5;
export const VERIFICATION_TOKEN_TTL_MS = 15 * 60 * 1000; // token pós-código: 15 min
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // sessão: 30 dias
export const LOGIN_MAX_ATTEMPTS = 5;
export const LOGIN_WINDOW_MS = 15 * 60 * 1000;

export function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export function newCode(): string {
  return String(randomInt(100000, 1000000));
}

export function newToken(bytes = 32): string {
  return randomBytes(bytes).toString("hex");
}

/** Hash de senha com scrypt + sal aleatório. Formato: scrypt:<sal hex>:<hash hex>. */
export function hashPassword(password: string): string {
  const salt = randomBytes(16);
  const hash = scryptSync(password, salt, 64);
  return `scrypt:${salt.toString("hex")}:${hash.toString("hex")}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  try {
    const [, saltHex, hashHex] = stored.split(":");
    if (!saltHex || !hashHex) return false;
    const hash = scryptSync(password, Buffer.from(saltHex, "hex"), 64);
    const expected = Buffer.from(hashHex, "hex");
    return hash.length === expected.length && timingSafeEqual(hash, expected);
  } catch {
    return false;
  }
}

/** Comparação de código em tempo constante (evita vazamento por timing). */
export function verifyCode(code: string, codeHash: string): boolean {
  const given = sha256(code.trim());
  const a = Buffer.from(given, "hex");
  const b = Buffer.from(codeHash, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

// Limite de tentativas de login em memória (por e-mail, janela deslizante).
const loginAttempts = new Map<string, number[]>();
export function loginBlocked(email: string): boolean {
  const now = Date.now();
  const list = (loginAttempts.get(email) ?? []).filter((t) => now - t < LOGIN_WINDOW_MS);
  loginAttempts.set(email, list);
  return list.length >= LOGIN_MAX_ATTEMPTS;
}
export function recordFailedLogin(email: string): void {
  const list = loginAttempts.get(email) ?? [];
  list.push(Date.now());
  loginAttempts.set(email, list);
}
export function clearFailedLogins(email: string): void {
  loginAttempts.delete(email);
}
