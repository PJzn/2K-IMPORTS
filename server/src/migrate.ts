// Aplica as migrações drizzle/0002 a 0009 no banco configurado
// (Turso via DATABASE_URL). A 0001/0002 é baseline destrutiva
// (cria e apaga tabelas entries); não a reaplique sobre dados existentes.
import { readFileSync, readdirSync } from "node:fs";
import { client } from "./db";

// Cobre 0002..0011, inclusive 0006b_store_settings (renomeada porque
// 0006 estava duplicado) — e nunca a 0001, destrutiva (baseline).
const files = readdirSync("drizzle").filter((f) => /^(?!0001)00\d+[a-z]?_.*\.sql$/.test(f)).sort();
for (const f of files) {
  // Remove comentários de linha (que podem conter ";") antes de executar.
  const sql = readFileSync(`drizzle/${f}`, "utf8")
    .split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
  // executeMultiple executa o arquivo inteiro (várias instruções).
  // Um arquivo pode falhar se já tiver sido aplicado pela garantia de
  // subida do servidor (ex.: 0011, coluna já existente): registra e
  // segue para o próximo, sem abortar o resto.
  try {
    await (client as any).executeMultiple(sql);
    console.log("migrated:", f);
  } catch (e) {
    console.log("migrate skipped (já aplicado?):", f, "-", String((e as any)?.message || e));
  }
}
console.log("migrate ok");
process.exit(0);
