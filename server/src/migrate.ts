// Aplica as migrações drizzle/0002 a 0009 no banco configurado
// (Turso via DATABASE_URL). A 0001/0002 é baseline destrutiva
// (cria e apaga tabelas entries); não a reaplique sobre dados existentes.
import { readFileSync, readdirSync } from "node:fs";
import { client } from "./db";

const files = readdirSync("drizzle").filter((f) => /^00(0[2-9]|10)_.*\.sql$/.test(f)).sort();
for (const f of files) {
  // Remove comentários de linha (que podem conter ";") antes de executar.
  const sql = readFileSync(`drizzle/${f}`, "utf8")
    .split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
  // executeMultiple executa o arquivo inteiro (várias instruções).
  await (client as any).executeMultiple(sql);
  console.log("migrated:", f);
}
console.log("migrate ok");
process.exit(0);
