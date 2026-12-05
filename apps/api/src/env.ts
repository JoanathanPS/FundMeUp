import { z } from "zod";

const schema = z.object({
  DATABASE_URL: z.string().default("postgres://postgres@127.0.0.1:54329/fundmeup"),
  CHAIN_ID: z.coerce.number().default(31337),
  RPC_URL: z.string().default("http://127.0.0.1:8545"),
  SESSION_SECRET: z.string().min(16).default("dev-only-session-secret-change-me"),
  DEMO_MNEMONIC: z
    .string()
    .default("test test test test test test test test test test test junk"),
  ANTHROPIC_API_KEY: z.string().optional(),
  PINATA_JWT: z.string().optional(),
  CONFIRMATIONS: z.coerce.number().default(0),
  LOG_CHUNK: z.coerce.bigint().default(2000n),
  /** Read requests trigger an indexer pass at most this often (ms). */
  SYNC_INTERVAL_MS: z.coerce.number().default(4000),
  DEMO_ACTIONS_PER_HOUR: z.coerce.number().default(20),
  /** Enables POST /api/admin/seed when set. */
  ADMIN_TOKEN: z.string().min(24).optional(),
  /** `production` hides internal error messages. Vercel sets APP_ENV (NODE_ENV would change npm ci). */
  NODE_ENV: z.string().default(process.env.APP_ENV ?? "development"),
});

export type Env = z.infer<typeof schema>;
export const env: Env = schema.parse(
  Object.fromEntries(Object.entries(process.env).filter(([, v]) => v !== "")),
);
