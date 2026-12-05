import postgres from "postgres";
import { env } from "../env";

/** Single pooled client. `prepare: false` keeps it compatible with PgBouncer / Supabase pooler. */
export const sql = postgres(env.DATABASE_URL, {
  max: env.NODE_ENV === "production" ? 3 : 10,
  prepare: false,
  idle_timeout: 20,
  onnotice: () => {},
  types: { bigint: postgres.BigInt },
});

export type Sql = typeof sql;
