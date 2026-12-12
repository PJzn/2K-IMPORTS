// Conexão Drizzle + Turso (libSQL). Sem DATABASE_URL, usa SQLite local
// (apenas para desenvolvimento; em produção use sempre o Turso).
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import * as schema from "./schema";

const url = process.env.DATABASE_URL || "file:./app.db";
const authToken = process.env.TURSO_AUTH_TOKEN;

export const client = createClient({ url, authToken });
export const db = drizzle(client, { schema });
