import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { sql } from "./client";

const here = path.dirname(fileURLToPath(import.meta.url));

/** Idempotent: every statement uses `if not exists`. */
export async function migrate() {
  await sql.unsafe(readFileSync(path.join(here, "schema.sql"), "utf8"));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  await migrate();
  console.log("schema up to date");
  await sql.end();
}
