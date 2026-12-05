import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { sql } from "./client";
import { backfillChecks } from "../ai/pipeline";

// The Vercel bundle inlines schema.sql at build time (esbuild `define`); locally it is read from disk.
declare const __SCHEMA_SQL__: string | undefined;

function schemaText() {
  if (typeof __SCHEMA_SQL__ === "string") return __SCHEMA_SQL__;
  return readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "schema.sql"), "utf8");
}

/** Idempotent: every statement uses `if not exists`; data backfills only touch rows that need them. */
export async function migrate() {
  await sql.unsafe(schemaText());
  await backfillChecks();
}

let ready: Promise<void> | undefined;
/** Run the migration once per process (e.g. per serverless instance). Retries after a failure. */
export function ensureSchema() {
  ready ??= migrate().catch((e) => {
    ready = undefined;
    throw e;
  });
  return ready;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  await migrate();
  console.log("schema up to date");
  await sql.end();
}
